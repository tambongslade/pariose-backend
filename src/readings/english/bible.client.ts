import { Logger } from '@nestjs/common';

type Chapter = Map<number, string>;

/**
 * Minimal client for https://bible-api.com (public-domain translations).
 * Whole chapters are fetched and cached in memory, then sliced locally —
 * more reliable than the API's own multi-range parsing and far fewer requests.
 * The public API allows ~15 requests / 30 s, so calls are spaced out.
 */
export class BibleClient {
  private readonly logger = new Logger(BibleClient.name);
  private readonly chapters = new Map<string, Promise<Chapter | null>>();
  private lastCall = 0;

  constructor(
    private readonly baseUrl = 'https://bible-api.com',
    readonly translation = 'webbe',
    private readonly minIntervalMs = 2100,
  ) {}

  private async throttle() {
    const wait = this.lastCall + this.minIntervalMs - Date.now();
    this.lastCall = Math.max(Date.now(), this.lastCall + this.minIntervalMs);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  }

  private async fetchChapter(book: string, chapter: number): Promise<Chapter | null> {
    for (let attempt = 0; attempt < 3; attempt++) {
      await this.throttle();
      const url = `${this.baseUrl}/${encodeURIComponent(`${book} ${chapter}`)}?translation=${this.translation}`;
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
        if (res.status === 429) {
          await new Promise((r) => setTimeout(r, 15_000));
          continue;
        }
        if (res.status === 404) return null;
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json: any = await res.json();
        const map: Chapter = new Map();
        for (const v of json.verses ?? []) {
          if (v.chapter === chapter) map.set(v.verse, String(v.text).replace(/[⌃]/g, '').trim());
        }
        return map.size ? map : null;
      } catch (e) {
        this.logger.warn(`bible-api ${book} ${chapter} failed: ${(e as Error).message}`);
      }
    }
    return null;
  }

  chapter(book: string, chapter: number) {
    const key = `${book}|${chapter}`;
    if (!this.chapters.has(key)) {
      const p = this.fetchChapter(book, chapter);
      this.chapters.set(key, p);
      // Don't keep failures cached forever
      void p.then((c) => !c && this.chapters.delete(key));
    }
    return this.chapters.get(key)!;
  }

  /** Verses [from..to] spanning chapters c1..c2 (inclusive). Missing verses are skipped. */
  async passage(book: string, c1: number, v1: number, c2: number, v2: number) {
    const out: { chapter: number; verse: number; text: string }[] = [];
    for (let c = c1; c <= c2; c++) {
      const ch = await this.chapter(book, c);
      if (!ch) return null;
      const start = c === c1 ? v1 : 1;
      const end = c === c2 ? v2 : Math.max(...ch.keys());
      for (let v = start; v <= end; v++) {
        const t = ch.get(v);
        if (t) out.push({ chapter: c, verse: v, text: t });
      }
    }
    return out;
  }
}
