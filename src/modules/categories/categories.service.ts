import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { Role } from '../../common/authz/roles.js';
import type { ActorContext } from '../../common/interfaces/auth-context.interface.js';
import { assertMongoId } from '../../common/utils/mongo-id.util.js';
import { CacheService } from '../../core/cache/cache.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AuditAction } from '../audit/schemas/audit-log.schema.js';
import { CategoriesRepository } from './repositories/categories.repository.js';
import type {
  CreateCategoryDto,
  UpdateCategoryDto,
  UpdateCategoryStatusDto,
} from './dto/category.dto.js';
import { CategoryResponseDto } from './dto/category-response.dto.js';
import type { CategoryEntity } from './schemas/category.schema.js';

@Injectable()
export class CategoriesService {
  constructor(
    private readonly categoriesRepository: CategoriesRepository,
    private readonly cacheService: CacheService,
    private readonly auditService: AuditService,
  ) {}

  async list(
    actor: ActorContext,
    includeInactive: boolean,
  ): Promise<CategoryResponseDto[]> {
    if (includeInactive && actor.role === Role.CUSTOMER) {
      throw new ForbiddenException('Insufficient permissions');
    }

    return this.cacheService.getOrSet(
      actor.organizationId,
      ['categories', 'list', includeInactive ? 'all' : 'active'],
      async () => {
        const categories = await this.categoriesRepository.findByOrganization(
          actor.organizationId,
          includeInactive,
        );

        return categories.map((category) => CategoryResponseDto.from(category));
      },
    );
  }

  async get(
    actor: ActorContext,
    id: string,
  ): Promise<CategoryResponseDto> {
    assertMongoId(id, 'category ID');

    const cached = await this.cacheService.get<CategoryResponseDto>(
      actor.organizationId,
      'categories',
      'item',
      id,
    );

    if (cached) {
      if (!cached.isActive && actor.role === Role.CUSTOMER) {
        throw new NotFoundException('Category not found');
      }

      return cached;
    }

    const category = await this.categoriesRepository.findByIdInOrganization(
      id,
      actor.organizationId,
    );

    if (!category) {
      throw new NotFoundException('Category not found');
    }

    if (!category.isActive && actor.role === Role.CUSTOMER) {
      throw new NotFoundException('Category not found');
    }

    const dto = CategoryResponseDto.from(category);
    await this.cacheService.setWithTtl(
      actor.organizationId,
      ['categories', 'item', id],
      dto,
      120,
    );

    return dto;
  }

  async create(
    actor: ActorContext,
    dto: CreateCategoryDto,
  ): Promise<CategoryResponseDto> {
    try {
      const category = await this.categoriesRepository.create({
        organizationId: actor.organizationId,
        name: dto.name,
        description: dto.description?.trim() ?? '',
        createdBy: actor.userId,
      });

      await this.cacheService.invalidatePrefix(
        actor.organizationId,
        'categories:',
      );

      await this.auditService.record({
        organizationId: actor.organizationId,
        actorId: actor.userId,
        action: AuditAction.CATEGORY_CREATED,
        resourceType: 'category',
        resourceId: category._id.toString(),
        changes: { name: category.name, description: category.description },
      });

      return CategoryResponseDto.from(category);
    } catch (error) {
      if (isDuplicateKey(error)) {
        throw new ConflictException(
          'A category with this name already exists in the organization',
        );
      }

      throw error;
    }
  }

  async update(
    actor: ActorContext,
    id: string,
    dto: UpdateCategoryDto,
  ): Promise<CategoryResponseDto> {
    assertMongoId(id, 'category ID');

    const category = await this.categoriesRepository.findByIdInOrganization(
      id,
      actor.organizationId,
    );

    if (!category) {
      throw new NotFoundException('Category not found');
    }

    const set: Record<string, unknown> = {};
    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};

    if (dto.name !== undefined && dto.name !== category.name) {
      set.name = dto.name;
      before.name = category.name;
      after.name = dto.name;
    }

    if (dto.description !== undefined) {
      const description = dto.description.trim();

      if (description !== category.description) {
        set.description = description;
        before.description = category.description;
        after.description = description;
      }
    }

    if (Object.keys(set).length === 0) {
      return CategoryResponseDto.from(category);
    }

    let updated: CategoryEntity | null;

    try {
      updated = await this.categoriesRepository.updateByIdInOrganization(
        id,
        actor.organizationId,
        { $set: set },
      );
    } catch (error) {
      if (isDuplicateKey(error)) {
        throw new ConflictException(
          'A category with this name already exists in the organization',
        );
      }

      throw error;
    }

    if (!updated) {
      throw new NotFoundException('Category not found');
    }

    await this.cacheService.invalidatePrefix(
      actor.organizationId,
      'categories:',
    );

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: AuditAction.CATEGORY_UPDATED,
      resourceType: 'category',
      resourceId: id,
      changes: { before, after },
    });

    return CategoryResponseDto.from(updated);
  }

  async updateStatus(
    actor: ActorContext,
    id: string,
    dto: UpdateCategoryStatusDto,
  ): Promise<CategoryResponseDto> {
    assertMongoId(id, 'category ID');

    const category = await this.categoriesRepository.findByIdInOrganization(
      id,
      actor.organizationId,
    );

    if (!category) {
      throw new NotFoundException('Category not found');
    }

    if (category.isActive === dto.isActive) {
      return CategoryResponseDto.from(category);
    }

    const updated = await this.categoriesRepository.updateByIdInOrganization(
      id,
      actor.organizationId,
      { $set: { isActive: dto.isActive } },
    );

    if (!updated) {
      throw new NotFoundException('Category not found');
    }

    await this.cacheService.invalidatePrefix(
      actor.organizationId,
      'categories:',
    );

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: AuditAction.CATEGORY_STATUS_CHANGED,
      resourceType: 'category',
      resourceId: id,
      changes: {
        before: { isActive: category.isActive },
        after: { isActive: dto.isActive },
      },
    });

    return CategoryResponseDto.from(updated);
  }
}

function isDuplicateKey(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: number }).code === 11000
  );
}
