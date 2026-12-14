import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsInt,
  IsNumber,
  IsDateString,
  Min,
  IsIn,
  ValidateIf,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateMassIntentionDto {
  @ApiProperty({
    description: 'The intention for which the mass is being celebrated',
    example: 'For the repose of the soul of John Doe',
  })
  @IsString()
  @IsNotEmpty()
  intention_messe: string;

  @ApiProperty({
    description: 'Code of the eucharistic celebration for this intention',
    example: 1,
  })
  @ValidateIf((o) => !o.code_unite_ecclesiale)
  @IsInt()
  code_celebration_eucharistique?: number;

  @ApiPropertyOptional({ description: 'Parish. Required when no specific celebration is chosen', example: 1 })
  @ValidateIf((o) => !o.code_celebration_eucharistique)
  @IsInt()
  code_unite_ecclesiale?: number;

  @ApiPropertyOptional({ enum: ['PROCHAINE', 'DOMINICALE', 'NEUVAINE'] })
  @IsOptional()
  @IsIn(['PROCHAINE', 'DOMINICALE', 'NEUVAINE'])
  type_celebration?: string;

  @ApiPropertyOptional({ description: 'Name of the person requesting the intention', example: 'Marie Ngo' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  nom_demandeur?: string;

  @ApiPropertyOptional({ description: 'Email or phone of the requester', example: 'marie@example.com' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  contact_demandeur?: string;

  @ApiPropertyOptional({
    description: 'Amount paid for the mass intention',
    example: 5000,
    minimum: 0,
  })
  @IsNumber()
  @IsOptional()
  @Min(0)
  montant_verse?: number;

  @ApiPropertyOptional({
    description: 'Date when the payment was made in ISO 8601 format',
    example: '2024-01-15',
  })
  @IsDateString()
  @IsOptional()
  date_versement?: string;
}
