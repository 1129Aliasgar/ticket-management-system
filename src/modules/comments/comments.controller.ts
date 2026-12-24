import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import {
  CurrentActor,
  Permissions,
  RequireOrganization,
} from '../../common/decorators/auth.decorators.js';
import { Permission } from '../../common/authz/roles.js';
import type { ActorContext } from '../../common/interfaces/auth-context.interface.js';
import { CommentsService } from './comments.service.js';
import {
  CreateCommentDto,
  ListCommentsQueryDto,
  UpdateCommentDto,
} from './dto/comment.dto.js';
import {
  CommentDeletedResponseDto,
  CommentListResponseDto,
  CommentResponseDto,
} from './dto/comment-response.dto.js';

@ApiTags('Comments')
@ApiCookieAuth('resolve_sid')
@Controller('tickets')
@RequireOrganization()
export class TicketCommentsController {
  constructor(private readonly commentsService: CommentsService) {}

  @Post(':id/comments')
  @Permissions(Permission.COMMENT_CREATE)
  @ApiOperation({
    summary: 'Add a public comment or internal note to a ticket',
    description:
      'Customers can comment only on their own tickets and cannot create internal notes (isInternal=true is rejected with 403). Internal notes are visible only to OWNER/ADMIN/AGENT.',
  })
  @ApiCreatedResponse({ type: CommentResponseDto })
  create(
    @CurrentActor() actor: ActorContext,
    @Param('id') ticketId: string,
    @Body() dto: CreateCommentDto,
  ) {
    return this.commentsService.create(actor, ticketId, dto);
  }

  @Get(':id/comments')
  @Permissions(Permission.COMMENT_READ)
  @ApiOperation({
    summary: 'List ticket comments in chronological order (paginated)',
    description:
      'Customer responses always exclude internal notes. Response data shape: { items, page, limit, total, totalPages, hasNextPage, hasPreviousPage }.',
  })
  @ApiOkResponse({
    description: 'Paginated comment list',
    type: CommentListResponseDto,
  })
  list(
    @CurrentActor() actor: ActorContext,
    @Param('id') ticketId: string,
    @Query() query: ListCommentsQueryDto,
  ) {
    return this.commentsService.list(actor, ticketId, query);
  }
}

@ApiTags('Comments')
@ApiCookieAuth('resolve_sid')
@Controller('comments')
@RequireOrganization()
export class CommentsController {
  constructor(private readonly commentsService: CommentsService) {}

  @Patch(':id')
  @Permissions(Permission.COMMENT_CREATE)
  @ApiOperation({
    summary: 'Edit your own comment',
    description:
      'Customers receive 404 for internal notes. Only the original author may edit.',
  })
  @ApiOkResponse({ type: CommentResponseDto })
  update(
    @CurrentActor() actor: ActorContext,
    @Param('id') id: string,
    @Body() dto: UpdateCommentDto,
  ) {
    return this.commentsService.update(actor, id, dto);
  }

  @Delete(':id')
  @Permissions(Permission.COMMENT_CREATE)
  @ApiOperation({
    summary: 'Delete a comment (author, or OWNER/ADMIN moderator)',
    description:
      'Soft delete. Customers can delete only their own public comments on their own tickets. Admin/owner deletion of another user\u2019s comment is recorded in the audit log.',
  })
  @ApiOkResponse({ type: CommentDeletedResponseDto })
  remove(@CurrentActor() actor: ActorContext, @Param('id') id: string) {
    return this.commentsService.remove(actor, id);
  }
}
