import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsNotEmpty,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { UserResponseDto } from '../../users/dto/user-response.dto.js';

export class LoginDto {
  @ApiProperty({ example: 'jane@example.com' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: 'correct-horse-battery-staple' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password!: string;
}

export class ChangePasswordDto {
  @ApiProperty({ example: 'correct-horse-battery-staple' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  currentPassword!: string;

  @ApiProperty({
    example: 'a-brand-new-long-password',
    minLength: 15,
    maxLength: 128,
  })
  @IsString()
  @MinLength(15)
  @MaxLength(128)
  newPassword!: string;
}

export class AuthSessionResponseDto {
  @ApiProperty({ type: UserResponseDto })
  user!: UserResponseDto;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Active organization ID stored in the Redis session',
  })
  activeOrganizationId!: string | null;

  @ApiProperty({
    description:
      'Session-bound CSRF token. Send as X-CSRF-Token header on every unsafe (POST/PATCH/PUT/DELETE) request that carries the session cookie.',
  })
  csrfToken!: string;
}

export class ChangePasswordResponseDto {
  @ApiProperty()
  message!: string;

  @ApiProperty({
    description:
      'New CSRF token after session ID rotation. The session cookie is also rotated by the response.',
  })
  csrfToken!: string;
}

export class MessageResponseDto {
  @ApiProperty()
  message!: string;
}

export class SessionResponseDto {
  @ApiProperty({ description: 'Session ID used by DELETE /sessions/:id' })
  id!: string;

  @ApiProperty({ description: 'Whether this is the current session' })
  current!: boolean;

  @ApiProperty({ nullable: true, type: String })
  activeOrganizationId!: string | null;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  lastUsedAt!: Date;

  @ApiProperty()
  expiresAt!: Date;
}

export class RevokeSessionResponseDto {
  @ApiProperty()
  message!: string;

  @ApiProperty()
  sessionId!: string;

  @ApiProperty()
  currentSessionRevoked!: boolean;
}

export class RevokeAllSessionsResponseDto {
  @ApiProperty()
  message!: string;

  @ApiProperty()
  revokedCount!: number;
}

export class RegisterQueryDocDto {
  @ApiPropertyOptional({ description: 'Unused' })
  unused?: string;
}
