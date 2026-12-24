import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { UsersService } from '../users/users.service.js';
import { UsersRepository } from '../users/repositories/users-repository.service.js';
import { PasswordService } from './services/password.service.js';
import type { RegisterDto } from './dto/register.dto.js';
import type { ChangePasswordDto, LoginDto } from './dto/auth.dto.js';
import { UserResponseDto } from '../users/dto/user-response.dto.js';
import { SessionService } from '../../core/session/session.service.js';
import type { AuthContext } from '../../common/interfaces/auth-context.interface.js';

export interface LoginResult {
  sessionId: string;
  user: UserResponseDto;
  activeOrganizationId: string | null;
  csrfToken: string;
}

@Injectable()
export class AuthService {
  private readonly dummyHash: Promise<string>;

  constructor(
    private readonly usersService: UsersService,
    private readonly usersRepository: UsersRepository,
    private readonly passwordService: PasswordService,
    private readonly sessionService: SessionService,
  ) {
    this.dummyHash = this.passwordService.hash(
      'dummy-password-used-for-timing-equalization',
    );
  }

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

  async login(
    dto: LoginDto,
    existingSessionId?: string | null,
  ): Promise<LoginResult> {
    const user = await this.usersRepository.findByEmailWithPassword(dto.email);

    if (!user) {
      await this.passwordService
        .verify(await this.dummyHash, dto.password)
        .catch(() => false);

      throw new UnauthorizedException('Invalid email or password');
    }

    const passwordValid = await this.passwordService
      .verify(user.passwordHash, dto.password)
      .catch(() => false);

    if (!passwordValid || !user.isActive) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const userId = user._id.toString();

    if (this.passwordService.needsRehash(user.passwordHash)) {
      const newHash = await this.passwordService.hash(dto.password);
      await this.usersRepository.updatePassword(userId, newHash);
    }

    if (existingSessionId) {
      await this.sessionService.destroySession(existingSessionId);
    }

    await this.usersRepository.updateLastLogin(userId);

    const refreshed = await this.usersRepository.findById(userId);
    const session = await this.sessionService.createSession(userId, null);

    return {
      sessionId: session.sessionId,
      user: UserResponseDto.from(refreshed ?? user),
      activeOrganizationId: session.organizationId,
      csrfToken: session.csrfToken,
    };
  }

  async logout(sessionId: string, userId: string): Promise<void> {
    await this.sessionService.destroySession(sessionId, userId);
  }

  async getMe(auth: AuthContext) {
    const user = await this.usersRepository.findById(auth.userId);

    if (!user) {
      throw new UnauthorizedException('Session expired or invalid');
    }

    return {
      user: UserResponseDto.from(user),
      activeOrganizationId: auth.organizationId,
      csrfToken: auth.csrfToken,
    };
  }

  async changePassword(
    auth: AuthContext,
    dto: ChangePasswordDto,
  ): Promise<{ message: string; sessionId: string; csrfToken: string }> {
    const user = await this.usersRepository.findByIdWithPassword(auth.userId);

    if (!user) {
      throw new UnauthorizedException('Session expired or invalid');
    }

    const currentValid = await this.passwordService
      .verify(user.passwordHash, dto.currentPassword)
      .catch(() => false);

    if (!currentValid) {
      throw new BadRequestException('Current password is incorrect');
    }

    if (dto.newPassword === dto.currentPassword) {
      throw new BadRequestException(
        'New password must be different from the current password',
      );
    }

    const passwordHash = await this.passwordService.hash(dto.newPassword);
    await this.usersRepository.updatePassword(auth.userId, passwordHash);

    const session = await this.sessionService.getSession(auth.sessionId);

    if (!session) {
      throw new UnauthorizedException('Session expired or invalid');
    }

    const rotated = await this.sessionService.rotateSession(session);
    await this.sessionService.revokeAllSessions(
      auth.userId,
      rotated.sessionId,
    );

    return {
      message: 'Password changed successfully',
      sessionId: rotated.sessionId,
      csrfToken: rotated.csrfToken,
    };
  }
}
