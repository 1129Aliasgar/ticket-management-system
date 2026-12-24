import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import { AuditModule } from '../audit/audit.module.js';
import { CategoriesModule } from '../categories/categories.module.js';
import { DepartmentsModule } from '../departments/departments.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { TicketsController } from './tickets.controller.js';
import { TicketsService } from './tickets.service.js';
import { TicketCounterRepository } from './repositories/ticket-counter.repository.js';
import { TicketsRepository } from './repositories/tickets.repository.js';
import { Ticket, TicketSchema } from './schemas/ticket.schema.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Ticket.name, schema: TicketSchema },
    ]),
    OrganizationsModule,
    DepartmentsModule,
    CategoriesModule,
    AuditModule,
  ],
  controllers: [TicketsController],
  providers: [TicketsService, TicketsRepository, TicketCounterRepository],
  exports: [TicketsRepository],
})
export class TicketsModule {}
