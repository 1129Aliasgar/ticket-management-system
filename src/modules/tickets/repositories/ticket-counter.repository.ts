import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';

interface CounterDocument {
  _id: string;
  seq: number;
}

@Injectable()
export class TicketCounterRepository {
  constructor(
    @InjectConnection()
    private readonly connection: Connection,
  ) {}

  async nextTicketSequence(organizationId: string): Promise<number> {
    const collection =
      this.connection.collection<CounterDocument>('counters');

    const counter = await collection.findOneAndUpdate(
      { _id: `ticket:${organizationId}` },
      { $inc: { seq: 1 } },
      { upsert: true, returnDocument: 'after' },
    );

    if (!counter) {
      throw new Error('Failed to increment ticket counter');
    }

    return counter.seq;
  }
}
