import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Cron } from '@nestjs/schedule';
import { Between, Repository } from 'typeorm';
import { DailyReading, ReadingLanguage } from './entities/daily-reading.entity';
import { BibleClient } from './english/bible.client';
import { EnglishReadingsBuilder } from './english/english-readings.builder';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Format a Date as YYYY-MM-DD in the server's local time zone. */
function ymd(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function addDays(d: Date, n: number) {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Daily readings, cached in `lectures_du_jour`, in two languages:
 *  - fr: AELF (https://api.aelf.org), the official French liturgical texts;
 *  - en: built from the AELF references with a public-domain English Bible
 *        (World English Bible, British Edition) — see english/english-readings.builder.ts.
 *
 * A rolling window (default 31 days) is prefetched at startup and every night in both
 * languages; missing days are built on demand. Admins can prefetch a calendar month.
 */
@Injectable()
export class ReadingsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(ReadingsService.name);
  private readonly baseUrl: string;
  private readonly zone: string;
  private readonly windowDays: number;
  private readonly english: EnglishReadingsBuilder;
  private prefetching = false;
  /** De-duplicates concurrent builds of the same English day */
  private readonly building = new Map<string, Promise<DailyReading>>();

  constructor(
    @InjectRepository(DailyReading)
    private readonly repo: Repository<DailyReading>,
    config: ConfigService,
  ) {
    this.baseUrl = config.get('AELF_API_URL') ?? 'https://api.aelf.org/v1';
    this.zone = config.get('AELF_ZONE') ?? 'afrique';
    this.windowDays = Number(config.get('AELF_PREFETCH_DAYS') ?? 31);
    this.english = new EnglishReadingsBuilder(
      new BibleClient(
        config.get('BIBLE_API_URL') ?? 'https://bible-api.com',
        config.get('BIBLE_TRANSLATION') ?? 'webbe',
      ),
    );
  }

  onApplicationBootstrap() {
    // Don't block startup; fill the cache in the background.
    void this.prefetchWindow().catch((e) =>
      this.logger.error(`Initial readings prefetch failed: ${e.message}`),
    );
  }

  @Cron('0 30 2 * * *') // every night at 02:30
  async nightlyPrefetch() {
    await this.prefetchWindow();
  }

  static parseLang(lang?: string): ReadingLanguage {
    if (!lang) return 'fr';
    const l = lang.toLowerCase().slice(0, 2);
    if (l === 'en') return 'en';
    if (l === 'fr') return 'fr';
    throw new BadRequestException("lang must be 'fr' or 'en'");
  }

  // ------------------------------------------------------------- French (AELF)

  private async fetchFromAelf(date: string) {
    const url = `${this.baseUrl}/messes/${date}/${this.zone}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) {
      throw new Error(`AELF ${res.status} for ${date}`);
    }
    const json: any = await res.json();
    if (!Array.isArray(json?.messes)) {
      throw new Error(`AELF returned no "messes" for ${date}`);
    }
    return json as { informations: Record<string, any>; messes: any[] };
  }

  private async fetchAndStoreFrench(date: string) {
    const data = await this.fetchFromAelf(date);
    await this.repo.upsert(
      {
        date_lecture: date,
        zone: this.zone,
        langue: 'fr',
        informations: data.informations ?? null,
        messes: data.messes,
        source: 'AELF',
        textes_manquants: 0,
        date_recuperation: new Date(),
      },
      ['date_lecture', 'zone', 'langue'],
    );
    return this.repo.findOneByOrFail({ date_lecture: date, zone: this.zone, langue: 'fr' });
  }

  // --------------------------------------------------------------- English

  private buildAndStoreEnglish(date: string) {
    const existing = this.building.get(date);
    if (existing) return existing;
    const job = (async () => {
      const fr = await this.getDay(date, 'fr');
      const en = await this.english.build(fr);
      await this.repo.upsert(
        {
          date_lecture: date,
          zone: this.zone,
          langue: 'en',
          informations: en.informations as any,
          messes: en.messes as any,
          source: `AELF refs + ${this.english.translation.toUpperCase()}`,
          textes_manquants: en.missing,
          date_recuperation: new Date(),
        },
        ['date_lecture', 'zone', 'langue'],
      );
      if (en.missing) this.logger.warn(`English readings ${date}: ${en.missing} text(s) unavailable`);
      return this.repo.findOneByOrFail({ date_lecture: date, zone: this.zone, langue: 'en' });
    })();
    this.building.set(date, job);
    void job.finally(() => this.building.delete(date)).catch(() => undefined);
    return job;
  }

  private store(lang: ReadingLanguage, date: string) {
    return lang === 'fr' ? this.fetchAndStoreFrench(date) : this.buildAndStoreEnglish(date);
  }

  // -------------------------------------------------------------- prefetch

  /** Fetch/build every missing day in [from, to] for one language. */
  async prefetchRange(from: Date, to: Date, lang: ReadingLanguage = 'fr', force = false) {
    const existing = force
      ? new Set<string>()
      : new Set(
          (
            await this.repo.find({
              select: ['date_lecture', 'textes_manquants'],
              where: { zone: this.zone, langue: lang, date_lecture: Between(ymd(from), ymd(to)) },
            })
          )
            // Retry English days that had unresolved texts
            .filter((r) => r.textes_manquants === 0)
            .map((r) => r.date_lecture),
        );

    let fetched = 0;
    const failed: string[] = [];
    for (let d = new Date(from); d <= to; d = addDays(d, 1)) {
      const day = ymd(d);
      if (existing.has(day)) continue;
      try {
        await this.store(lang, day);
        fetched++;
        if (lang === 'fr') await sleep(250); // be gentle with AELF (bible-api is throttled in its client)
      } catch (e) {
        failed.push(day);
        this.logger.warn(`Readings (${lang}) failed for ${day}: ${(e as Error).message}`);
      }
    }
    return { lang, from: ymd(from), to: ymd(to), fetched, already_cached: existing.size, failed };
  }

  async prefetchWindow() {
    if (this.prefetching) return { skipped: true };
    this.prefetching = true;
    try {
      const today = new Date();
      const end = addDays(today, this.windowDays - 1);
      const fr = await this.prefetchRange(today, end, 'fr');
      this.logger.log(`Readings fr: fetched ${fr.fetched}, cached ${fr.already_cached}, failed ${fr.failed.length}`);
      const en = await this.prefetchRange(today, end, 'en');
      this.logger.log(`Readings en: built ${en.fetched}, cached ${en.already_cached}, failed ${en.failed.length}`);
      return { fr, en };
    } finally {
      this.prefetching = false;
    }
  }

  /** Prefetch one calendar month, e.g. (2026, 12), in one or both languages. */
  async prefetchMonth(year: number, month: number, force = false, langs: ReadingLanguage[] = ['fr', 'en']) {
    if (month < 1 || month > 12) throw new BadRequestException('month must be 1-12');
    const from = new Date(year, month - 1, 1);
    const to = new Date(year, month, 0);
    const results: Record<string, any> = {};
    for (const lang of langs) results[lang] = await this.prefetchRange(from, to, lang, force);
    return results;
  }

  // --------------------------------------------------------------- reading

  async getDay(date: string, lang: ReadingLanguage = 'fr'): Promise<DailyReading> {
    if (!DATE_RE.test(date)) throw new BadRequestException('Date must be YYYY-MM-DD');
    const cached = await this.repo.findOneBy({ date_lecture: date, zone: this.zone, langue: lang });
    if (cached) return cached;
    try {
      return await this.store(lang, date);
    } catch (e) {
      this.logger.warn(`On-demand readings (${lang}) failed for ${date}: ${(e as Error).message}`);
      throw new ServiceUnavailableException(
        lang === 'en'
          ? `Readings for ${date} are not available right now`
          : `Lectures du ${date} indisponibles pour le moment`,
      );
    }
  }

  getToday(lang: ReadingLanguage = 'fr') {
    return this.getDay(ymd(new Date()), lang);
  }

  /** Full readings for a range (max 62 days) — lets the app download a month at once. */
  async getRange(from: string, to: string, lang: ReadingLanguage = 'fr') {
    if (!DATE_RE.test(from) || !DATE_RE.test(to)) {
      throw new BadRequestException('from/to must be YYYY-MM-DD');
    }
    const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
    if (days < 0 || days > 62) throw new BadRequestException('Range must be 0-62 days');
    return this.repo.find({
      where: { zone: this.zone, langue: lang, date_lecture: Between(from, to) },
      order: { date_lecture: 'ASC' },
    });
  }

  private async langStatus(lang: ReadingLanguage, today: string, end: string) {
    const [total, inWindow, incomplete, bounds] = await Promise.all([
      this.repo.count({ where: { zone: this.zone, langue: lang } }),
      this.repo.count({ where: { zone: this.zone, langue: lang, date_lecture: Between(today, end) } }),
      this.repo
        .createQueryBuilder('r')
        .where('r.zone = :zone AND r.langue = :lang AND r.textes_manquants > 0', { zone: this.zone, lang })
        .getCount(),
      this.repo
        .createQueryBuilder('r')
        .select('MIN(r.date_lecture)', 'first')
        .addSelect('MAX(r.date_lecture)', 'last')
        .addSelect('MAX(r.date_recuperation)', 'last_fetch')
        .where('r.zone = :zone AND r.langue = :lang', { zone: this.zone, lang })
        .getRawOne(),
    ]);
    return {
      window: { from: today, to: end, cached: inWindow, missing: this.windowDays - inWindow },
      total_days_cached: total,
      incomplete_days: incomplete,
      first_date: bounds?.first ?? null,
      last_date: bounds?.last ?? null,
      last_fetch: bounds?.last_fetch ?? null,
    };
  }

  async cacheStatus() {
    const today = ymd(new Date());
    const end = ymd(addDays(new Date(), this.windowDays - 1));
    const [fr, en] = await Promise.all([
      this.langStatus('fr', today, end),
      this.langStatus('en', today, end),
    ]);
    return {
      zone: this.zone,
      window_days: this.windowDays,
      // Kept for backward compatibility: French figures at the top level
      ...fr,
      languages: {
        fr: { source: 'AELF', ...fr },
        en: { source: `World English Bible (${this.english.translation.toUpperCase()}), public domain`, ...en },
      },
      prefetching: this.prefetching,
    };
  }

  async remove(date: string, lang?: ReadingLanguage) {
    const res = await this.repo.delete({
      date_lecture: date,
      zone: this.zone,
      ...(lang ? { langue: lang } : {}),
    });
    if (!res.affected) throw new NotFoundException();
    return { deleted: date, lang: lang ?? 'all' };
  }
}
