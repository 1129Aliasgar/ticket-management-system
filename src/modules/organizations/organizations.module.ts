import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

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
  ],
  providers: [OrganizationsRepository, MembershipsRepository],
  exports: [OrganizationsRepository, MembershipsRepository],
})
export class OrganizationsModule {}
