import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import { AuditModule } from '../audit/audit.module.js';
import { TicketsModule } from '../tickets/tickets.module.js';
import {
  CommentsController,
  TicketCommentsController,
} from './comments.controller.js';
import { CommentsService } from './comments.service.js';
import { CommentsRepository } from './repositories/comments.repository.js';
import { Comment, CommentSchema } from './schemas/comment.schema.js';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Comment.name, schema: CommentSchema }]),
    TicketsModule,
    AuditModule,
  ],
  controllers: [TicketCommentsController, CommentsController],
  providers: [CommentsService, CommentsRepository],
})
export class CommentsModule {}
