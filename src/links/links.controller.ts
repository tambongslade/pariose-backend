import {
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  ParseIntPipe,
  Query,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LinksService } from './links.service';
import type { LinkKind } from './links.service';
import { EcclesiasticalUnit } from '../ecclesiastical-units/entities/ecclesiastical-unit.entity';
import { Activity } from '../activities/entities/activity.entity';
import { Celebration } from '../celebrations/entities/celebration.entity';

const KINDS: LinkKind[] = ['abonnement', 'evenement', 'intention', 'paroisse', 'lecture', 'communique', 'celebration'];

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** QR code generation (under /api/v1/qr). */
@ApiTags('QR codes & links')
@Controller('qr')
export class QrController {
  constructor(
    private readonly links: LinksService,
    @InjectRepository(EcclesiasticalUnit) private readonly units: Repository<EcclesiasticalUnit>,
    @InjectRepository(Activity) private readonly activities: Repository<Activity>,
    @InjectRepository(Celebration) private readonly celebrations: Repository<Celebration>,
  ) {}

  private async respond(
    res: Response,
    url: string,
    label: string,
    format?: string,
    size?: string,
  ): Promise<void> {
    const px = Math.min(Math.max(Number(size) || 512, 128), 2048);
    if (format === 'png' || format === 'svg') {
      const out = await this.links.qr(url, format, px);
      res.setHeader('Content-Type', format === 'png' ? 'image/png' : 'image/svg+xml');
      res.setHeader('Content-Disposition', `inline; filename="qr-${label.replace(/\W+/g, '-')}.${format}"`);
      res.send(out);
      return;
    }
    res.json({ url, label, qr_data_url: await this.links.qrDataUrl(url, px) });
  }

  @Get('abonnement/:unitId')
  @ApiOperation({ summary: 'QR code: subscribe to a parish' })
  @ApiQuery({ name: 'format', required: false, enum: ['json', 'png', 'svg'] })
  async subscription(
    @Param('unitId', ParseIntPipe) unitId: number,
    @Res() res: Response,
    @Query('format') format?: string,
    @Query('size') size?: string,
  ) {
    const unit = await this.units.findOneBy({ code: unitId });
    if (!unit) throw new NotFoundException('Paroisse introuvable');
    await this.respond(res, this.links.build('abonnement', unitId), `abonnement-${unitId}`, format, size);
  }

  @Get('evenement/:activityId')
  @ApiOperation({ summary: 'QR code: open an event / activity' })
  @ApiQuery({ name: 'format', required: false, enum: ['json', 'png', 'svg'] })
  async event(
    @Param('activityId', ParseIntPipe) activityId: number,
    @Res() res: Response,
    @Query('format') format?: string,
    @Query('size') size?: string,
  ) {
    const activity = await this.activities.findOneBy({ code: activityId } as any);
    if (!activity) throw new NotFoundException('Événement introuvable');
    await this.respond(res, this.links.build('evenement', activityId), `evenement-${activityId}`, format, size);
  }

  @Get('intention/:unitId')
  @ApiOperation({ summary: 'QR code: open the mass intention form for a parish (optionally a celebration)' })
  @ApiQuery({ name: 'celebration', required: false })
  @ApiQuery({ name: 'format', required: false, enum: ['json', 'png', 'svg'] })
  async intention(
    @Param('unitId', ParseIntPipe) unitId: number,
    @Res() res: Response,
    @Query('celebration') celebration?: string,
    @Query('format') format?: string,
    @Query('size') size?: string,
  ) {
    const unit = await this.units.findOneBy({ code: unitId });
    if (!unit) throw new NotFoundException('Paroisse introuvable');
    if (celebration) {
      const c = await this.celebrations.findOneBy({ code: Number(celebration) });
      if (!c) throw new NotFoundException('Célébration introuvable');
    }
    await this.respond(
      res,
      this.links.build('intention', unitId, { celebration }),
      `intention-${unitId}`,
      format,
      size,
    );
  }

  @Get('link/:kind/:id')
  @ApiOperation({ summary: 'Build a share link (no QR) for any content kind' })
  link(@Param('kind') kind: LinkKind, @Param('id') id: string) {
    if (!KINDS.includes(kind)) throw new NotFoundException();
    return { url: this.links.build(kind, id) };
  }
}

/**
 * Served at the domain root (excluded from the api/v1 prefix):
 *  - /.well-known/assetlinks.json and apple-app-site-association for app links
 *  - /l/* fallback page when the app is not installed
 */
@ApiTags('QR codes & links')
@Controller()
export class LinksRootController {
  constructor(private readonly links: LinksService) {}

  @Get('.well-known/assetlinks.json')
  assetLinks() {
    return this.links.assetLinks();
  }

  @Get('.well-known/apple-app-site-association')
  @Header('Content-Type', 'application/json')
  aasa() {
    return this.links.appleAppSiteAssociation();
  }

  @Get('l/:kind/:id')
  @Header('Content-Type', 'text/html; charset=utf-8')
  landing(@Param('kind') kind: string, @Param('id') id: string, @Query() query: Record<string, string>) {
    const qs = new URLSearchParams(query).toString();
    const scheme = `paroisseconnect://l/${encodeURIComponent(kind)}/${encodeURIComponent(id)}${qs ? `?${qs}` : ''}`;
    const titles: Record<string, string> = {
      abonnement: "S'abonner à la paroisse",
      evenement: 'Voir l’événement',
      intention: 'Offrir une intention de messe',
      paroisse: 'Voir la paroisse',
      lecture: 'Lire les lectures du jour',
      communique: 'Lire le communiqué',
      celebration: 'Voir la célébration',
    };
    const title = escapeHtml(titles[kind] ?? 'Paroisse Connect');
    const href = escapeHtml(scheme);
    return `<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} — Paroisse Connect</title>
<style>body{font-family:system-ui,sans-serif;background:#f7f4ee;color:#2b2b2b;text-align:center;padding:56px 16px}
a.btn{display:inline-block;background:#1f3b63;color:#fff;padding:14px 22px;border-radius:12px;text-decoration:none;margin-top:16px}</style>
</head><body><h1>Paroisse Connect</h1><p>${title}</p>
<a class="btn" href="${href}">Ouvrir dans l’application</a>
<p style="margin-top:32px;font-size:14px;color:#777">L’application n’est pas installée ? Téléchargez Paroisse Connect sur le Play Store ou l’App Store.</p>
<script>setTimeout(function(){location.href=${JSON.stringify(scheme)}},300)</script>
</body></html>`;
  }
}
