import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { isMongoId } from 'class-validator';
import { UsersRepository } from './repositories/users-repository.service.js';
import { UserResponseDto } from './dto/user-response.dto.js';
import type { CreateUser } from './interfaces/create-user.interface.js';

@Injectable()
export class UsersService {
  constructor(private readonly usersRepository: UsersRepository) {}

  async create(data: CreateUser): Promise<UserResponseDto> {
    try {
      const user = await this.usersRepository.create({
        ...data,
        email: data.email.trim().toLowerCase(),
      });

      return UserResponseDto.from(user);
    } catch (error: unknown) {
      if (error instanceof Error && 'code' in error && error.code === 11000) {
        throw new ConflictException('Email already registered');
      }
      throw error;
    }
  }

  async findById(id: string): Promise<UserResponseDto> {
    if (!isMongoId(id)) {
      throw new BadRequestException('Invalid user ID');
    }

    const user = await this.usersRepository.findById(id);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return UserResponseDto.from(user);
  }

  async findByEmail(email: string) {
    const user = await this.usersRepository.findByEmail(email);
    return user ? UserResponseDto.from(user) : null;
  }

  async findForAuthentication(email: string) {
    return this.usersRepository.findByEmailWithPassword(email);
  }

  async existsByEmail(email: string): Promise<boolean> {
    return this.usersRepository.existsByEmail(email);
  }

  async updateLastLogin(id: string): Promise<void> {
    await this.usersRepository.updateLastLogin(id);
  }
}
