import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Injectable,
  Module,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { Repository } from 'typeorm';
import { Favorite, FAVORITE_TYPES } from './entities/favorite.entity';
import type { FavoriteType } from './entities/favorite.entity';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { User } from '../users/entities/user.entity';

class FavoriteDto {
  @ApiProperty({ enum: FAVORITE_TYPES })
  @IsIn(FAVORITE_TYPES as unknown as string[])
  type_contenu: FavoriteType;

  @ApiProperty({ example: '2026-11-18' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  reference: string;

  @ApiPropertyOptional({ example: 'Lectures du mercredi 18 novembre' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  titre?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  donnees?: Record<string, any>;
}

class SyncItemDto extends FavoriteDto {
  @ApiPropertyOptional({ description: 'When the favorite was added on the device' })
  @IsOptional()
  @IsISO8601()
  date_creation?: string;
}

class SyncFavoritesDto {
  @ApiProperty({ type: [SyncItemDto], description: 'Favorites stored locally on the device' })
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => SyncItemDto)
  items: SyncItemDto[];

  @ApiPropertyOptional({
    type: [Object],
    description: 'Favorites removed on the device since the last sync: [{type_contenu, reference}]',
  })
  @IsOptional()
  @IsArray()
  removed?: { type_contenu: FavoriteType; reference: string }[];
}

@Injectable()
export class FavoritesService {
  constructor(@InjectRepository(Favorite) private readonly repo: Repository<Favorite>) {}

  list(userId: number) {
    return this.repo.find({ where: { code_utilisateur: userId }, order: { date_creation: 'DESC' } });
  }

  async add(userId: number, dto: FavoriteDto) {
    await this.repo.upsert(
      { code_utilisateur: userId, ...dto, donnees: dto.donnees ?? null },
      ['code_utilisateur', 'type_contenu', 'reference'],
    );
    return this.repo.findOneBy({
      code_utilisateur: userId,
      type_contenu: dto.type_contenu,
      reference: dto.reference,
    });
  }

  async remove(userId: number, type: FavoriteType, reference: string) {
    await this.repo.delete({ code_utilisateur: userId, type_contenu: type, reference });
    return { removed: true };
  }

  /** Merge device favorites with the server copy; returns the merged list. */
  async sync(userId: number, dto: SyncFavoritesDto) {
    for (const r of dto.removed ?? []) {
      await this.repo.delete({
        code_utilisateur: userId,
        type_contenu: r.type_contenu,
        reference: String(r.reference),
      });
    }
    if (dto.items.length) {
      await this.repo
        .createQueryBuilder()
        .insert()
        .into(Favorite)
        .values(
          dto.items.map((i) => ({
            code_utilisateur: userId,
            type_contenu: i.type_contenu,
            reference: i.reference,
            titre: i.titre,
            donnees: i.donnees ?? null,
            ...(i.date_creation ? { date_creation: new Date(i.date_creation) } : {}),
          })),
        )
        .orIgnore()
        .execute();
    }
    return this.list(userId);
  }
}

@ApiTags('Favorites')
@ApiBearerAuth('JWT-auth')
@Controller('favorites')
@UseGuards(JwtAuthGuard)
export class FavoritesController {
  constructor(private readonly favorites: FavoritesService) {}

  @Get()
  @ApiOperation({ summary: "Current user's synced favorites" })
  list(@GetUser() user: User) {
    return this.favorites.list(user.code);
  }

  @Post()
  @ApiOperation({ summary: 'Add (or update) a favorite' })
  add(@GetUser() user: User, @Body() dto: FavoriteDto) {
    return this.favorites.add(user.code, dto);
  }

  @Post('sync')
  @HttpCode(200)
  @ApiOperation({ summary: 'Merge local favorites with the server and get the merged list' })
  sync(@GetUser() user: User, @Body() dto: SyncFavoritesDto) {
    return this.favorites.sync(user.code, dto);
  }

  @Delete(':type/:reference')
  @ApiOperation({ summary: 'Remove a favorite' })
  remove(
    @GetUser() user: User,
    @Param('type') type: FavoriteType,
    @Param('reference') reference: string,
  ) {
    return this.favorites.remove(user.code, type, reference);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([Favorite])],
  controllers: [FavoritesController],
  providers: [FavoritesService],
})
export class FavoritesModule {}
