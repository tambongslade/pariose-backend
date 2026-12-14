import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { IsArray, IsBoolean, IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { ReadingsService } from './readings.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { READING_LANGUAGES } from './entities/daily-reading.entity';
import type { ReadingLanguage } from './entities/daily-reading.entity';

class PrefetchMonthDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(2000) @Max(2100)
  year?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(12)
  month?: number;

  @IsOptional() @IsBoolean()
  force?: boolean;

  @IsOptional() @IsArray() @IsIn(READING_LANGUAGES as unknown as string[], { each: true })
  langs?: ReadingLanguage[];
}

/** `?lang=` wins; otherwise the Accept-Language header; default French. */
function pickLang(lang?: string, acceptLanguage?: string) {
  if (lang) return ReadingsService.parseLang(lang);
  return acceptLanguage?.toLowerCase().startsWith('en') ? 'en' : 'fr';
}

const LANG_QUERY = { name: 'lang', required: false, enum: ['fr', 'en'], description: 'fr = AELF (default), en = English' };

@ApiTags('Readings')
@Controller('readings')
@UseGuards(JwtAuthGuard)
export class ReadingsController {
  constructor(private readonly readings: ReadingsService) {}

  @Get('today')
  @Public()
  @ApiOperation({ summary: "Today's readings (cached)" })
  @ApiQuery(LANG_QUERY)
  @ApiHeader({ name: 'Accept-Language', required: false })
  today(@Query('lang') lang?: string, @Headers('accept-language') al?: string) {
    return this.readings.getToday(pickLang(lang, al));
  }

  @Get()
  @Public()
  @ApiOperation({ summary: 'Readings for a date range (max 62 days) — download a month at once' })
  @ApiQuery({ name: 'from', example: '2026-12-01' })
  @ApiQuery({ name: 'to', example: '2026-12-31' })
  @ApiQuery(LANG_QUERY)
  range(
    @Query('from') from: string,
    @Query('to') to: string,
    @Query('lang') lang?: string,
    @Headers('accept-language') al?: string,
  ) {
    return this.readings.getRange(from, to, pickLang(lang, al));
  }

  @Get('cache/status')
  @ApiBearerAuth('JWT-auth')
  @UseGuards(RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN', 'PRIEST', 'DEACON')
  @ApiOperation({ summary: 'Readings cache status (per language)' })
  status() {
    return this.readings.cacheStatus();
  }

  @Post('cache/prefetch')
  @ApiBearerAuth('JWT-auth')
  @UseGuards(RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @ApiOperation({
    summary: 'Prefetch one calendar month (both languages by default), or the rolling window if no year/month',
  })
  prefetch(@Body() dto: PrefetchMonthDto) {
    if (dto?.year && dto?.month) {
      return this.readings.prefetchMonth(dto.year, dto.month, !!dto.force, dto.langs ?? ['fr', 'en']);
    }
    return this.readings.prefetchWindow();
  }

  @Delete('cache/:date')
  @ApiBearerAuth('JWT-auth')
  @UseGuards(RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @ApiQuery({ ...LANG_QUERY, description: 'Only this language (default: both)' })
  @ApiOperation({ summary: 'Remove one cached day (it will be rebuilt on next request)' })
  remove(@Param('date') date: string, @Query('lang') lang?: string) {
    return this.readings.remove(date, lang ? ReadingsService.parseLang(lang) : undefined);
  }

  @Get(':date')
  @Public()
  @ApiOperation({ summary: 'Readings for a given day (YYYY-MM-DD)' })
  @ApiQuery(LANG_QUERY)
  byDate(
    @Param('date') date: string,
    @Query('lang') lang?: string,
    @Headers('accept-language') al?: string,
  ) {
    return this.readings.getDay(date, pickLang(lang, al));
  }
}
