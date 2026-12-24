import { ApiProperty } from '@nestjs/swagger';
import type { Types } from 'mongoose';
import type { CommentEntity } from '../schemas/comment.schema.js';

export class CommentResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  organizationId!: string;

  @ApiProperty()
  ticketId!: string;

  @ApiProperty()
  authorId!: string;

  @ApiProperty()
  body!: string;

  @ApiProperty()
  isInternal!: boolean;

  @ApiProperty()
  isEdited!: boolean;

  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  editedAt!: Date | null;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;

  static from(comment: CommentEntity): CommentResponseDto {
    return {
      id: comment._id.toString(),
      organizationId: (comment.organizationId as Types.ObjectId).toString(),
      ticketId: (comment.ticketId as Types.ObjectId).toString(),
      authorId: (comment.authorId as Types.ObjectId).toString(),
      body: comment.body,
      isInternal: comment.isInternal,
      isEdited: comment.editedAt !== null,
      editedAt: comment.editedAt ?? null,
      createdAt: comment.createdAt,
      updatedAt: comment.updatedAt,
    };
  }
}

export class CommentListResponseDto {
  @ApiProperty({ type: [CommentResponseDto] })
  items!: CommentResponseDto[];

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  limit!: number;

  @ApiProperty({ example: 0 })
  total!: number;

  @ApiProperty({ example: 0 })
  totalPages!: number;

  @ApiProperty({ example: false })
  hasNextPage!: boolean;

  @ApiProperty({ example: false })
  hasPreviousPage!: boolean;
}

export class CommentDeletedResponseDto {
  @ApiProperty()
  message!: string;

  @ApiProperty()
  id!: string;
}
