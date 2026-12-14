import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

const PHONE = /^\+?[0-9 ]{8,16}$/;

export class CheckoutDto {
  @ApiProperty({ description: 'Parish (ecclesiastical unit) to subscribe to', example: 1 })
  @IsInt()
  code_unite_ecclesiale: number;

  @ApiProperty({ description: 'Plan id (formules_abonnement.code)', example: 2 })
  @IsInt()
  code_formule: number;

  @ApiProperty({ enum: ['MTN', 'ORANGE'] })
  @IsIn(['MTN', 'ORANGE'])
  operateur: 'MTN' | 'ORANGE';

  @ApiProperty({ example: '+237 670 00 00 00' })
  @Matches(PHONE, { message: 'Numéro de téléphone invalide' })
  telephone: string;
}

export class PayIntentionDto {
  @ApiProperty({ example: 12 })
  @IsInt()
  code_intention: number;

  @ApiProperty({ example: 2000, description: 'Offering amount (XAF)' })
  @IsNumber()
  @Min(100)
  montant: number;

  @ApiProperty({ enum: ['MTN', 'ORANGE'] })
  @IsIn(['MTN', 'ORANGE'])
  operateur: 'MTN' | 'ORANGE';

  @ApiProperty({ example: '+237 690 00 00 00' })
  @Matches(PHONE, { message: 'Numéro de téléphone invalide' })
  telephone: string;
}

export class SimulatePaymentDto {
  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  success?: boolean;
}

export class CreatePlanDto {
  @ApiProperty({ example: 'TRIMESTRIEL' })
  @IsString()
  @IsNotEmpty()
  code_formule: string;

  @ApiProperty({ example: 'Trimestriel' })
  @IsString()
  @IsNotEmpty()
  libelle: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ example: 90 })
  @IsInt()
  @Min(1)
  duree_jours: number;

  @ApiProperty({ example: 4000 })
  @IsNumber()
  @Min(0)
  montant: number;

  @ApiPropertyOptional({ example: 'XAF' })
  @IsOptional()
  @IsString()
  devise?: string;

  @ApiPropertyOptional({ example: 4 })
  @IsOptional()
  @IsInt()
  ordre?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  actif?: boolean;
}

export class UpdatePlanDto extends PartialType(CreatePlanDto) {}

export class QuerySubscriptionsDto {
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt()
  code_unite_ecclesiale?: number;

  @ApiPropertyOptional({ enum: ['GRATUIT', 'ACTIF', 'EXPIRE', 'ANNULE'] })
  @IsOptional() @IsIn(['GRATUIT', 'ACTIF', 'EXPIRE', 'ANNULE'])
  statut?: string;

  @ApiPropertyOptional({ default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  limit?: number = 20;
}

export class QueryPaymentsDto {
  @ApiPropertyOptional({ enum: ['EN_ATTENTE', 'REUSSI', 'ECHOUE'] })
  @IsOptional() @IsIn(['EN_ATTENTE', 'REUSSI', 'ECHOUE'])
  statut?: string;

  @ApiPropertyOptional({ enum: ['ABONNEMENT', 'INTENTION'] })
  @IsOptional() @IsIn(['ABONNEMENT', 'INTENTION'])
  objet?: string;

  @ApiPropertyOptional({ enum: ['MTN', 'ORANGE'] })
  @IsOptional() @IsIn(['MTN', 'ORANGE'])
  operateur?: string;

  @ApiPropertyOptional({ default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  limit?: number = 20;
}
