import { Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';

@Injectable()
export class PasswordService {
  private readonly options = {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  } as const;

  async hash(password: string): Promise<string> {
    return argon2.hash(password, this.options);
  }

  async verify(passwordHash: string, password: string): Promise<boolean> {
    return argon2.verify(passwordHash, password);
  }

  needsRehash(passwordHash: string): boolean {
    return argon2.needsRehash(passwordHash, this.options);
  }
}
