import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { QueryFilter, Model } from 'mongoose';

import { Comment, type CommentEntity } from '../schemas/comment.schema.js';

@Injectable()
export class CommentsRepository {
  constructor(
    @InjectModel(Comment.name)
    private readonly commentModel: Model<Comment>,
  ) {}

  async create(data: {
    organizationId: string;
    ticketId: string;
    authorId: string;
    body: string;
    isInternal: boolean;
  }): Promise<CommentEntity> {
    const comment = await this.commentModel.create(data);
    return comment.toObject() as CommentEntity;
  }

  async findByIdInOrganization(
    id: string,
    organizationId: string,
  ): Promise<CommentEntity | null> {
    return this.commentModel
      .findOne({ _id: id, organizationId })
      .lean<CommentEntity>()
      .exec();
  }

  async count(filter: QueryFilter<Comment>): Promise<number> {
    return this.commentModel.countDocuments(filter).exec();
  }

  async findMany(
    filter: QueryFilter<Comment>,
    skip: number,
    limit: number,
  ): Promise<CommentEntity[]> {
    return this.commentModel
      .find(filter)
      .sort({ createdAt: 1, _id: 1 })
      .skip(skip)
      .limit(limit)
      .lean<CommentEntity[]>()
      .exec();
  }

  async updateBody(
    id: string,
    organizationId: string,
    body: string,
  ): Promise<CommentEntity | null> {
    return this.commentModel
      .findOneAndUpdate(
        { _id: id, organizationId, deletedAt: null },
        { $set: { body, editedAt: new Date() } },
        { returnDocument: 'after' },
      )
      .lean<CommentEntity>()
      .exec();
  }

  async softDelete(
    id: string,
    organizationId: string,
    deletedBy: string,
  ): Promise<CommentEntity | null> {
    return this.commentModel
      .findOneAndUpdate(
        { _id: id, organizationId, deletedAt: null },
        { $set: { deletedAt: new Date(), deletedBy } },
        { returnDocument: 'after' },
      )
      .lean<CommentEntity>()
      .exec();
  }
}
