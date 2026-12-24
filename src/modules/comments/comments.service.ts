import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { Role } from '../../common/authz/roles.js';
import type {
  ActorContext,
  PaginatedResult,
} from '../../common/interfaces/auth-context.interface.js';
import { assertMongoId } from '../../common/utils/mongo-id.util.js';
import { buildPaginatedResult } from '../../common/utils/pagination.util.js';
import { AuditService } from '../audit/audit.service.js';
import { AuditAction } from '../audit/schemas/audit-log.schema.js';
import { TicketsRepository } from '../tickets/repositories/tickets.repository.js';
import type { TicketEntity } from '../tickets/schemas/ticket.schema.js';
import { CommentsRepository } from './repositories/comments.repository.js';
import type { CommentEntity } from './schemas/comment.schema.js';
import type {
  CreateCommentDto,
  ListCommentsQueryDto,
  UpdateCommentDto,
} from './dto/comment.dto.js';
import { CommentResponseDto } from './dto/comment-response.dto.js';

@Injectable()
export class CommentsService {
  constructor(
    private readonly commentsRepository: CommentsRepository,
    private readonly ticketsRepository: TicketsRepository,
    private readonly auditService: AuditService,
  ) {}

  async create(
    actor: ActorContext,
    ticketId: string,
    dto: CreateCommentDto,
  ): Promise<CommentResponseDto> {
    const ticket = await this.getAccessibleTicket(actor, ticketId);

    if (actor.role === Role.CUSTOMER && dto.isInternal === true) {
      throw new ForbiddenException('Customers cannot create internal notes');
    }

    const isInternal = actor.role === Role.CUSTOMER ? false : dto.isInternal === true;

    const comment = await this.commentsRepository.create({
      organizationId: actor.organizationId,
      ticketId: ticket._id.toString(),
      authorId: actor.userId,
      body: dto.body,
      isInternal,
    });

    return CommentResponseDto.from(comment);
  }

  async list(
    actor: ActorContext,
    ticketId: string,
    query: ListCommentsQueryDto,
  ): Promise<PaginatedResult<CommentResponseDto>> {
    const ticket = await this.getAccessibleTicket(actor, ticketId);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const filter = {
      organizationId: actor.organizationId,
      ticketId: ticket._id.toString(),
      deletedAt: null,
      ...(actor.role === Role.CUSTOMER ? { isInternal: false } : {}),
    };

    const [total, comments] = await Promise.all([
      this.commentsRepository.count(filter),
      this.commentsRepository.findMany(
        filter,
        (page - 1) * limit,
        limit,
      ),
    ]);

    return buildPaginatedResult(
      comments.map((comment) => CommentResponseDto.from(comment)),
      page,
      limit,
      total,
    );
  }

  async update(
    actor: ActorContext,
    commentId: string,
    dto: UpdateCommentDto,
  ): Promise<CommentResponseDto> {
    const comment = await this.getVisibleComment(actor, commentId);

    await this.getAccessibleTicket(actor, comment.ticketId.toString());

    if (comment.authorId.toString() !== actor.userId) {
      throw new ForbiddenException('You can only edit your own comments');
    }

    if (comment.deletedAt) {
      throw new NotFoundException('Comment not found');
    }

    const updated = await this.commentsRepository.updateBody(
      commentId,
      actor.organizationId,
      dto.body,
    );

    if (!updated) {
      throw new NotFoundException('Comment not found');
    }

    return CommentResponseDto.from(updated);
  }

  async remove(
    actor: ActorContext,
    commentId: string,
  ): Promise<{ message: string; id: string }> {
    const comment = await this.getVisibleComment(actor, commentId);

    await this.getAccessibleTicket(actor, comment.ticketId.toString());

    if (comment.deletedAt) {
      throw new NotFoundException('Comment not found');
    }

    const isAuthor = comment.authorId.toString() === actor.userId;
    const isModerator = actor.role === Role.OWNER || actor.role === Role.ADMIN;

    if (!isAuthor && !isModerator) {
      throw new ForbiddenException(
        'You can only delete your own comments',
      );
    }

    const deleted = await this.commentsRepository.softDelete(
      commentId,
      actor.organizationId,
      actor.userId,
    );

    if (!deleted) {
      throw new NotFoundException('Comment not found');
    }

    if (!isAuthor) {
      await this.auditService.record({
        organizationId: actor.organizationId,
        actorId: actor.userId,
        action: AuditAction.COMMENT_MODERATED_DELETE,
        resourceType: 'comment',
        resourceId: commentId,
        changes: {
          ticketId: comment.ticketId.toString(),
          authorId: comment.authorId.toString(),
          isInternal: comment.isInternal,
        },
      });
    }

    return { message: 'Comment deleted successfully', id: commentId };
  }

  private async getVisibleComment(
    actor: ActorContext,
    commentId: string,
  ): Promise<CommentEntity> {
    assertMongoId(commentId, 'comment ID');

    const comment = await this.commentsRepository.findByIdInOrganization(
      commentId,
      actor.organizationId,
    );

    if (!comment) {
      throw new NotFoundException('Comment not found');
    }

    // Customers must never learn about internal notes, even by direct ID.
    if (actor.role === Role.CUSTOMER && comment.isInternal) {
      throw new NotFoundException('Comment not found');
    }

    return comment;
  }

  private async getAccessibleTicket(
    actor: ActorContext,
    ticketId: string,
  ): Promise<TicketEntity> {
    assertMongoId(ticketId, 'ticket ID');

    const ticket = await this.ticketsRepository.findByIdInOrganization(
      ticketId,
      actor.organizationId,
    );

    if (!ticket) {
      throw new NotFoundException('Ticket not found');
    }

    if (
      actor.role === Role.CUSTOMER &&
      ticket.customerId.toString() !== actor.userId
    ) {
      throw new NotFoundException('Ticket not found');
    }

    return ticket;
  }
}
