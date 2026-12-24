import {
  Body,
  Controller,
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
import { CategoriesService } from './categories.service.js';
import {
  CreateCategoryDto,
  ListCategoriesQueryDto,
  UpdateCategoryDto,
  UpdateCategoryStatusDto,
} from './dto/category.dto.js';
import { CategoryResponseDto } from './dto/category-response.dto.js';

@ApiTags('Categories')
@ApiCookieAuth('resolve_sid')
@Controller('categories')
@RequireOrganization()
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Get()
  @Permissions(Permission.CATEGORY_READ)
  @ApiOperation({ summary: 'List categories in the active organization' })
  @ApiOkResponse({ type: CategoryResponseDto, isArray: true })
  list(
    @CurrentActor() actor: ActorContext,
    @Query() query: ListCategoriesQueryDto,
  ) {
    return this.categoriesService.list(actor, query.includeInactive === true);
  }

  @Get(':id')
  @Permissions(Permission.CATEGORY_READ)
  @ApiOperation({ summary: 'Get a category' })
  @ApiOkResponse({ type: CategoryResponseDto })
  get(@CurrentActor() actor: ActorContext, @Param('id') id: string) {
    return this.categoriesService.get(actor, id);
  }

  @Post()
  @Permissions(Permission.CATEGORY_MANAGE)
  @ApiOperation({ summary: 'Create a category (OWNER/ADMIN)' })
  @ApiCreatedResponse({ type: CategoryResponseDto })
  create(
    @CurrentActor() actor: ActorContext,
    @Body() dto: CreateCategoryDto,
  ) {
    return this.categoriesService.create(actor, dto);
  }

  @Patch(':id')
  @Permissions(Permission.CATEGORY_MANAGE)
  @ApiOperation({ summary: 'Update a category (OWNER/ADMIN)' })
  @ApiOkResponse({ type: CategoryResponseDto })
  update(
    @CurrentActor() actor: ActorContext,
    @Param('id') id: string,
    @Body() dto: UpdateCategoryDto,
  ) {
    return this.categoriesService.update(actor, id, dto);
  }

  @Patch(':id/status')
  @Permissions(Permission.CATEGORY_MANAGE)
  @ApiOperation({
    summary: 'Activate or deactivate a category (OWNER/ADMIN)',
    description:
      'Inactive categories cannot be referenced by new or updated tickets.',
  })
  @ApiOkResponse({ type: CategoryResponseDto })
  updateStatus(
    @CurrentActor() actor: ActorContext,
    @Param('id') id: string,
    @Body() dto: UpdateCategoryStatusDto,
  ) {
    return this.categoriesService.updateStatus(actor, id, dto);
  }
}
