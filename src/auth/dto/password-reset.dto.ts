import { IsIn, IsNotEmpty, IsOptional, IsString, Length, Matches, MinLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export const PASSWORD_RULE = /((?=.*\d)|(?=.*\W+))(?![.\n])(?=.*[A-Z])(?=.*[a-z]).*$/;

export class ForgotPasswordDto {
  @ApiProperty({ description: 'Email or phone number of the account', example: 'john.doe@example.com' })
  @IsString()
  @IsNotEmpty()
  identifier: string;

  @ApiPropertyOptional({ enum: ['EMAIL', 'SMS'], description: 'Force a channel. Default: guessed from the identifier' })
  @IsOptional()
  @IsIn(['EMAIL', 'SMS'])
  channel?: 'EMAIL' | 'SMS';
}

export class VerifyResetCodeDto {
  @ApiProperty({ example: 'john.doe@example.com' })
  @IsString()
  @IsNotEmpty()
  identifier: string;

  @ApiProperty({ example: '123456' })
  @IsString()
  @Length(6, 6)
  code: string;
}

export class ResetPasswordDto extends VerifyResetCodeDto {
  @ApiProperty({ example: 'NewPass123!' })
  @IsString()
  @MinLength(6)
  @Matches(PASSWORD_RULE, {
    message: 'Password too weak. Must contain uppercase, lowercase, and number/special character',
  })
  new_password: string;
}
