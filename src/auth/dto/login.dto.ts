import { IsString, IsNotEmpty, IsOptional, ValidateIf } from 'class-validator';
import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';

export class LoginDto {
  @ApiPropertyOptional({
    description: 'Email, username or phone number. Preferred field.',
    example: 'john.doe@example.com',
  })
  @ValidateIf((o) => !o.username)
  @IsString()
  @IsNotEmpty()
  identifier?: string;

  @ApiPropertyOptional({
    description: 'Username (kept for backward compatibility with the admin panel)',
    example: 'john.doe',
  })
  @IsOptional()
  @IsString()
  username?: string;

  @ApiProperty({ description: 'User password', example: 'MyPass123!' })
  @IsString()
  @IsNotEmpty()
  password: string;
}
