import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import { AuditModule } from '../audit/audit.module.js';
import { UsersModule } from '../users/users.module.js';
import { OrganizationsController } from './organizations.controller.js';
import { MembersController } from './members.controller.js';
import { OrganizationsService } from './organizations.service.js';
import { MembershipsService } from './memberships.service.js';
import { OrganizationsRepository } from './repositories/organizations.repository.js';
import { MembershipsRepository } from './repositories/memberships.repository.js';
import {
  Organization,
  OrganizationSchema,
} from './schemas/organization.schema.js';
import {
  Membership,
  MembershipSchema,
} from './schemas/membership.schema.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Organization.name, schema: OrganizationSchema },
      { name: Membership.name, schema: MembershipSchema },
    ]),
    UsersModule,
    AuditModule,
  ],
  controllers: [OrganizationsController, MembersController],
  providers: [
    OrganizationsService,
    MembershipsService,
    OrganizationsRepository,
    MembershipsRepository,
  ],
  exports: [OrganizationsRepository, MembershipsRepository],
})
export class OrganizationsModule {}
