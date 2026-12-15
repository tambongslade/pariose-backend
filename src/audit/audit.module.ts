import { Controller, Get, Injectable, Module, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsISO8601, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { DataSource } from 'typeorm';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';

/**
 * Read-only access to the audit tables (migrations 006 and 007):
 *  - journal_operations: one row per HTTP request
 *  - journal_modifications: one row per INSERT/UPDATE/DELETE, with old/new values
 * Admins only.
 */

class PageQuery {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page = 1;

  @ApiPropertyOptional({ default: 50, maximum: 200 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200)
  limit = 50;

  @ApiPropertyOptional({ description: 'From (ISO date/time)' })
  @IsOptional() @IsISO8601()
  du?: string;

  @ApiPropertyOptional({ description: 'To (ISO date/time)' })
  @IsOptional() @IsISO8601()
  au?: string;

  @ApiPropertyOptional({ description: 'User code' })
  @IsOptional() @Type(() => Number) @IsInt()
  utilisateur?: number;

  @ApiPropertyOptional({ description: 'Request id shared by both journals' })
  @IsOptional() @IsUUID()
  id_requete?: string;
}

class OperationsQuery extends PageQuery {
  @ApiPropertyOptional({ enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] })
  @IsOptional() @IsIn(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'])
  methode?: string;

  @ApiPropertyOptional({ enum: ['2xx', '3xx', '4xx', '5xx'] })
  @IsOptional() @IsIn(['2xx', '3xx', '4xx', '5xx'])
  statut?: string;

  @ApiPropertyOptional({ description: 'Text searched in URL, identifier and IP' })
  @IsOptional() @IsString() @MaxLength(200)
  recherche?: string;

  @ApiPropertyOptional({ description: 'Only requests that changed data (POST/PUT/PATCH/DELETE)' })
  @IsOptional() @IsIn(['true', 'false'])
  ecritures?: string;
}

class ModificationsQuery extends PageQuery {
  @ApiPropertyOptional()
  @IsOptional() @IsString() @MaxLength(100)
  table?: string;

  @ApiPropertyOptional({ enum: ['INSERT', 'UPDATE', 'DELETE'] })
  @IsOptional() @IsIn(['INSERT', 'UPDATE', 'DELETE'])
  operation?: string;

  @ApiPropertyOptional({ description: 'Row code' })
  @IsOptional() @IsString() @MaxLength(100)
  code_ligne?: string;
}

/** Collects WHERE clauses with numbered parameters. */
class Where {
  readonly clauses: string[] = [];
  readonly params: unknown[] = [];
  add(sql: string, value: unknown) {
    this.params.push(value);
    // every "?" in the clause refers to this same value
    this.clauses.push(sql.replace(/\?/g, `$${this.params.length}`));
  }
  toString() {
    return this.clauses.length ? `WHERE ${this.clauses.join(' AND ')}` : '';
  }
}

@Injectable()
export class AuditService {
  constructor(private readonly db: DataSource) {}

  private async page(select: string, from: string, where: Where, order: string, q: PageQuery) {
    const offset = (q.page - 1) * q.limit;
    const [rows, count] = await Promise.all([
      this.db.query(
        `${select} ${from} ${where} ORDER BY ${order} LIMIT ${q.limit} OFFSET ${offset}`,
        where.params,
      ),
      this.db.query(`SELECT count(*)::int AS total ${from} ${where}`, where.params),
    ]);
    return { data: rows, total: count[0].total, page: q.page, limit: q.limit };
  }

  operations(q: OperationsQuery) {
    const w = new Where();
    if (q.du) w.add('o.date_operation >= ?', q.du);
    if (q.au) w.add('o.date_operation <= ?', q.au);
    if (q.utilisateur != null) w.add('o.code_utilisateur = ?', q.utilisateur);
    if (q.id_requete) w.add('o.id_requete = ?', q.id_requete);
    if (q.methode) w.add('o.methode = ?', q.methode);
    if (q.statut) w.add('o.statut / 100 = ?', Number(q.statut[0]));
    if (q.ecritures === 'true') w.add("o.methode = ANY(?)", ['POST', 'PUT', 'PATCH', 'DELETE']);
    if (q.recherche) {
      w.add('(o.url ILIKE ? OR o.identifiant ILIKE ? OR o.adresse_ip ILIKE ?)', `%${q.recherche}%`);
    }
    return this.page(
      `SELECT o.code, o.date_operation, o.adresse_ip, o.code_utilisateur, o.identifiant,
              o.methode, o.url, o.statut, o.duree_ms, o.taille_reponse, o.user_agent, o.id_requete,
              (SELECT count(*)::int FROM journal_modifications m WHERE m.id_requete = o.id_requete) AS nb_modifications`,
      'FROM journal_operations o',
      w,
      'o.code DESC',
      q,
    );
  }

  modifications(q: ModificationsQuery) {
    const w = new Where();
    if (q.du) w.add('m.date_modification >= ?', q.du);
    if (q.au) w.add('m.date_modification <= ?', q.au);
    if (q.utilisateur != null) w.add('m.code_utilisateur = ?', q.utilisateur);
    if (q.id_requete) w.add('m.id_requete = ?', q.id_requete);
    if (q.table) w.add('m.nom_table = ?', q.table);
    if (q.operation) w.add('m.operation = ?', q.operation);
    if (q.code_ligne) w.add('m.code_ligne = ?', q.code_ligne);
    return this.page(
      `SELECT m.code, m.date_modification, m.nom_table, m.operation, m.code_ligne,
              m.colonnes_modifiees, m.anciennes_valeurs, m.nouvelles_valeurs,
              m.code_utilisateur, u.username AS identifiant, m.adresse_ip, m.id_requete,
              o.methode, o.url`,
      `FROM journal_modifications m
       LEFT JOIN utilisateurs u ON u.code = m.code_utilisateur
       LEFT JOIN LATERAL (SELECT methode, url FROM journal_operations o
                          WHERE o.id_requete = m.id_requete LIMIT 1) o ON true`,
      w,
      'm.code DESC',
      q,
    );
  }

  async tables(): Promise<string[]> {
    const rows = await this.db.query(
      'SELECT DISTINCT nom_table FROM journal_modifications ORDER BY nom_table',
    );
    return rows.map((r: { nom_table: string }) => r.nom_table);
  }
}

@ApiTags('Audit')
@ApiBearerAuth('JWT-auth')
@Controller('audit')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN', 'SUPER_ADMIN')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get('operations')
  @ApiOperation({ summary: 'HTTP request journal (admins)' })
  operations(@Query() q: OperationsQuery) {
    return this.audit.operations(q);
  }

  @Get('modifications')
  @ApiOperation({ summary: 'Data change journal with old/new values (admins)' })
  modifications(@Query() q: ModificationsQuery) {
    return this.audit.modifications(q);
  }

  @Get('tables')
  @ApiOperation({ summary: 'Tables that appear in the change journal (admins)' })
  tables() {
    return this.audit.tables();
  }
}

@Module({
  controllers: [AuditController],
  providers: [AuditService],
})
export class AuditModule {}
