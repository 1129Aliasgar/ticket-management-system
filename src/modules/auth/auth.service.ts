import { Injectable, ConflictException } from '@nestjs/common';
import { UsersService } from '../users/users.service.js';
import { PasswordService } from './services/password.service.js';
import type { RegisterDto } from './dto/register.dto.js';
import type { UserResponseDto } from '../users/dto/user-response.dto.js';

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly passwordService: PasswordService,
  ) {}

  async register(dto: RegisterDto): Promise<UserResponseDto> {
    const emailExists = await this.usersService.existsByEmail(dto.email);

    if (emailExists) {
      throw new ConflictException('Email already registered');
    }

    const passwordHash = await this.passwordService.hash(dto.password);

    return this.usersService.create({
      name: dto.name,
      email: dto.email,
      passwordHash,
    });
  }
}
