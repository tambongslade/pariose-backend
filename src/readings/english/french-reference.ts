/**
 * Parses AELF (French liturgical) Bible references into simple verse ranges.
 *
 *   "Lc 19, 11-28"                       → Luke 19:11-28
 *   "Ap 14, 1-3.4b-5"                    → Rev 14:1-3, 14:4-5
 *   "Is 63, 16b-17.19b ; 64, 2b-7"       → Isa 63:16-17, 63:19, 64:2-7
 *   "Ap 20, 1-4.11 – 21, 2"              → Rev 20:1-4, 20:11-21:2
 *   "Ps 33 (34), 2-3, 6-7"               → Psalm 34 (Hebrew numbering), verses in French numbering
 *   "102 (103), 1-2, 3-4"                → same, without the "Ps" prefix
 *
 * Partial-verse letters (a, b, c, d) are dropped: the whole verse is used.
 */

export interface VerseRange {
  chapter: number;
  from: number;
  /** Inclusive end; may be in a later chapter (toChapter). */
  toChapter: number;
  to: number;
}

export interface ParsedReference {
  /** English book name understood by bible-api.com */
  book: string;
  /** Short English label, e.g. "Luke" / "Psalm" */
  label: string;
  ranges: VerseRange[];
}

/** AELF abbreviation → [bible-api book name, English display name] */
const BOOKS: Record<string, [string, string]> = {
  Gn: ['genesis', 'Genesis'], Ex: ['exodus', 'Exodus'], Lv: ['leviticus', 'Leviticus'],
  Nb: ['numbers', 'Numbers'], Dt: ['deuteronomy', 'Deuteronomy'], Jos: ['joshua', 'Joshua'],
  Jg: ['judges', 'Judges'], Rt: ['ruth', 'Ruth'], '1 S': ['1 samuel', '1 Samuel'],
  '2 S': ['2 samuel', '2 Samuel'], '1 R': ['1 kings', '1 Kings'], '2 R': ['2 kings', '2 Kings'],
  '1 Ch': ['1 chronicles', '1 Chronicles'], '2 Ch': ['2 chronicles', '2 Chronicles'],
  Esd: ['ezra', 'Ezra'], Ne: ['nehemiah', 'Nehemiah'], Tb: ['tobit', 'Tobit'],
  Jdt: ['judith', 'Judith'], Est: ['esther', 'Esther'], '1 M': ['1 maccabees', '1 Maccabees'],
  '2 M': ['2 maccabees', '2 Maccabees'], Jb: ['job', 'Job'], Ps: ['psalms', 'Psalm'],
  Pr: ['proverbs', 'Proverbs'], Qo: ['ecclesiastes', 'Ecclesiastes'],
  Ct: ['song of solomon', 'Song of Songs'], Sg: ['wisdom', 'Wisdom'], Si: ['sirach', 'Sirach'],
  Is: ['isaiah', 'Isaiah'], Jr: ['jeremiah', 'Jeremiah'], Lm: ['lamentations', 'Lamentations'],
  Ba: ['baruch', 'Baruch'], Ez: ['ezekiel', 'Ezekiel'], Dn: ['daniel', 'Daniel'],
  Os: ['hosea', 'Hosea'], Jl: ['joel', 'Joel'], Am: ['amos', 'Amos'], Ab: ['obadiah', 'Obadiah'],
  Jon: ['jonah', 'Jonah'], Mi: ['micah', 'Micah'], Na: ['nahum', 'Nahum'],
  Ha: ['habakkuk', 'Habakkuk'], So: ['zephaniah', 'Zephaniah'], Ag: ['haggai', 'Haggai'],
  Za: ['zechariah', 'Zechariah'], Ml: ['malachi', 'Malachi'], Mt: ['matthew', 'Matthew'],
  Mc: ['mark', 'Mark'], Lc: ['luke', 'Luke'], Jn: ['john', 'John'], Ac: ['acts', 'Acts'],
  Rm: ['romans', 'Romans'], '1 Co': ['1 corinthians', '1 Corinthians'],
  '2 Co': ['2 corinthians', '2 Corinthians'], Ga: ['galatians', 'Galatians'],
  Ep: ['ephesians', 'Ephesians'], Ph: ['philippians', 'Philippians'],
  Col: ['colossians', 'Colossians'], '1 Th': ['1 thessalonians', '1 Thessalonians'],
  '2 Th': ['2 thessalonians', '2 Thessalonians'], '1 Tm': ['1 timothy', '1 Timothy'],
  '2 Tm': ['2 timothy', '2 Timothy'], Tt: ['titus', 'Titus'], Phm: ['philemon', 'Philemon'],
  He: ['hebrews', 'Hebrews'], Jc: ['james', 'James'], '1 P': ['1 peter', '1 Peter'],
  '2 P': ['2 peter', '2 Peter'], '1 Jn': ['1 john', '1 John'], '2 Jn': ['2 john', '2 John'],
  '3 Jn': ['3 john', '3 John'], Jude: ['jude', 'Jude'], Ap: ['revelation', 'Revelation'],
};

const BOOK_KEYS = Object.keys(BOOKS).sort((a, b) => b.length - a.length);

const num = (s: string) => parseInt(s.replace(/[a-z]/gi, ''), 10);

/** Parse "1-3.4b-5" (within one chapter) or with a cross-chapter tail "11 – 21, 2". */
function parseVerses(chapter: number, verses: string, separators: RegExp): VerseRange[] {
  const ranges: VerseRange[] = [];
  // Cross-chapter range: "11 – 21, 2"  (en dash or spaced hyphen)
  const cross = verses.match(/^(.*?)(\d+[a-z]*)\s+[–—-]\s+(\d+)\s*,\s*(\d+[a-z]*)(.*)$/i);
  if (cross) {
    const [, head, start, toCh, toV, tail] = cross;
    if (head.replace(/[.,\s]/g, '')) ranges.push(...parseVerses(chapter, head.replace(/[.,\s]+$/, ''), separators));
    ranges.push({ chapter, from: num(start), toChapter: Number(toCh), to: num(toV) });
    const rest = tail.replace(/^[.,\s]+/, '');
    if (rest) ranges.push(...parseVerses(Number(toCh), rest, separators));
    return ranges;
  }
  for (const part of verses.split(separators).map((p) => p.trim()).filter(Boolean)) {
    const [a, b] = part.split('-').map((x) => x.trim());
    const from = num(a);
    if (Number.isNaN(from)) continue;
    const to = b !== undefined && !Number.isNaN(num(b)) ? num(b) : from;
    ranges.push({ chapter, from, toChapter: chapter, to });
  }
  return ranges;
}

export function parseFrenchReference(ref: string, isPsalmLike = false): ParsedReference | null {
  let r = ref.replace(/ /g, ' ').replace(/^cf\.\s*/i, '').trim();

  // Psalm written without "Ps": "102 (103), 1-2, 3-4"
  if (/^\d+\s*\(\d+[A-B]?\)/.test(r)) r = `Ps ${r}`;
  // Psalm written with neither "Ps" nor Hebrew number: "1, 1-2, 3, 4.6"
  else if (isPsalmLike && /^\d+\s*,/.test(r)) r = `Ps ${r}`;

  const key = BOOK_KEYS.find((k) => r.startsWith(k + ' '));
  if (!key) return null;
  const [book, label] = BOOKS[key];
  r = r.slice(key.length).trim();

  const ranges: VerseRange[] = [];
  if (key === 'Ps') {
    // "33 (34), 2-3, 6-7" — Greek number, Hebrew number in brackets (used by English Bibles)
    const m = r.match(/^(\d+)\s*(?:\((\d+)[A-B]?\))?\s*,?\s*(.*)$/);
    if (!m) return null;
    const chapter = Number(m[2] ?? m[1]);
    ranges.push(...parseVerses(chapter, m[3], /[.,]/));
    return { book, label, ranges };
  }

  // Segments separated by ";" may each start with a new chapter: "63, 16b-17.19b ; 64, 2b-7"
  let lastChapter = 0;
  for (const seg of r.split(';').map((s) => s.trim()).filter(Boolean)) {
    const m = seg.match(/^(\d+)\s*,\s*(.*)$/);
    if (m) {
      lastChapter = Number(m[1]);
      // In canticles (e.g. "Lc 1, 46b-48, 49-50") commas separate stanzas, like psalms.
      ranges.push(...parseVerses(lastChapter, m[2], isPsalmLike ? /[.,]/ : /\./));
    } else if (lastChapter) {
      ranges.push(...parseVerses(lastChapter, seg, /[.,]/));
    } else if (/^\d+$/.test(seg)) {
      // Single-chapter books referenced by chapter only
      ranges.push({ chapter: Number(seg), from: 1, toChapter: Number(seg), to: 999 });
    }
  }
  return ranges.length ? { book, label, ranges } : null;
}

/**
 * Psalms whose Hebrew/French numbering counts the title as verse 1 (or 1-2),
 * while English Bibles start at the first line of the psalm.
 */
const PSALM_TITLE_VERSES: Record<number, number> = Object.fromEntries([
  ...[3, 4, 5, 6, 7, 8, 9, 12, 13, 18, 19, 20, 21, 22, 30, 31, 34, 36, 38, 39, 40, 41, 42, 44, 45,
    46, 47, 48, 49, 53, 55, 56, 57, 58, 59, 61, 62, 63, 64, 65, 67, 68, 69, 70, 75, 76, 77, 80, 81,
    83, 84, 85, 88, 89, 92, 102, 108, 140, 142].map((n) => [n, 1]),
  ...[51, 52, 54, 60].map((n) => [n, 2]),
]);

/**
 * Convert French (Hebrew-based liturgical) versification to the English one used by
 * the World English Bible. Covers the differences that occur in the lectionary.
 */
export function toEnglishVerse(book: string, chapter: number, verse: number): [number, number] {
  if (book === 'psalms') {
    const off = PSALM_TITLE_VERSES[chapter] ?? 0;
    return [chapter, Math.max(1, verse - off)];
  }
  if (book === 'malachi' && chapter === 3 && verse >= 19) return [4, verse - 18];
  if (book === 'joel') {
    if (chapter === 3) return [2, verse + 27];
    if (chapter === 4) return [3, verse];
  }
  if (book === 'hosea' && chapter === 2) {
    if (verse <= 2) return [1, verse + 9];
    return [2, verse - 2];
  }
  if (book === 'jonah' && chapter === 2) {
    if (verse === 1) return [1, 17];
    return [2, verse - 1];
  }
  if (book === '1 kings' && chapter === 5 && verse <= 14) return [4, verse + 20];
  if (book === '1 kings' && chapter === 5) return [5, verse - 14];
  return [chapter, verse];
}

/** English reference text, e.g. "Luke 19:11-28" / "Isaiah 63:16-17, 19; 64:2-7". */
export function formatEnglishReference(p: ParsedReference): string {
  const parts: string[] = [];
  let lastCh = -1;
  let lastWasCross = false;
  for (const r of p.ranges) {
    const [c1, v1] = toEnglishVerse(p.book, r.chapter, r.from);
    const [c2, v2] = toEnglishVerse(p.book, r.toChapter, r.to);
    const span =
      c1 !== c2 ? `${c1}:${v1}–${c2}:${v2}` : v1 === v2 ? `${v1}` : `${v1}-${v2}`;
    if (c1 === lastCh && c1 === c2 && !lastWasCross) parts.push(`, ${span}`);
    else parts.push(`${parts.length ? '; ' : ''}${c1 === c2 ? `${c1}:` : ''}${span}`);
    lastCh = c2;
    lastWasCross = c1 !== c2;
  }
  return `${p.label} ${parts.join('')}`.replace(/; (\d+:)/g, '; $1');
}
