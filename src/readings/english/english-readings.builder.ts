import { BibleClient } from './bible.client';
import {
  formatEnglishReference,
  parseFrenchReference,
  toEnglishVerse,
  ParsedReference,
} from './french-reference';

/**
 * Builds the English version of an AELF day:
 *  - same structure as AELF ({informations, messes[].lectures[]}) so clients render both alike;
 *  - texts from a public-domain Bible (World English Bible, British Edition — "the LORD",
 *    includes the deuterocanonical books), selected with the AELF references;
 *  - liturgical labels translated from AELF's structured fields.
 *
 * NB: this is not the wording of an approved English lectionary. Swap the BibleClient for a
 * licensed source (Universalis / Evangelizo / publisher) when available.
 */

const DAYS: Record<string, string> = {
  lundi: 'Monday', mardi: 'Tuesday', mercredi: 'Wednesday', jeudi: 'Thursday',
  vendredi: 'Friday', samedi: 'Saturday', dimanche: 'Sunday',
};

const SEASONS: Record<string, string> = {
  ordinaire: 'Ordinary Time', avent: 'Advent', noel: 'Christmas Time', careme: 'Lent',
  paques: 'Easter Time', 'semaine-sainte': 'Holy Week',
};

const COLORS: Record<string, string> = {
  vert: 'green', violet: 'violet', blanc: 'white', rouge: 'red', rose: 'rose', noir: 'black', or: 'gold',
};

/** Major celebrations (matched case-insensitively, accents ignored). */
const FEASTS: [RegExp, string][] = [
  [/roi de l.univers/, 'Our Lord Jesus Christ, King of the Universe'],
  [/immaculee conception/, 'The Immaculate Conception of the Blessed Virgin Mary'],
  [/nativite du seigneur/, 'The Nativity of the Lord (Christmas)'],
  [/sainte famille/, 'The Holy Family of Jesus, Mary and Joseph'],
  [/marie,? mere de dieu/, 'Mary, the Holy Mother of God'],
  [/epiphanie/, 'The Epiphany of the Lord'],
  [/bapteme du seigneur/, 'The Baptism of the Lord'],
  [/presentation du seigneur/, 'The Presentation of the Lord'],
  [/cendres/, 'Ash Wednesday'],
  [/annonciation/, 'The Annunciation of the Lord'],
  [/rameaux/, 'Palm Sunday of the Passion of the Lord'],
  [/jeudi saint/, 'Holy Thursday'],
  [/vendredi saint/, 'Good Friday'],
  [/veillee pascale/, 'The Easter Vigil'],
  [/dimanche de paques|resurrection du seigneur/, 'Easter Sunday of the Resurrection of the Lord'],
  [/divine misericorde/, 'Second Sunday of Easter (Divine Mercy)'],
  [/ascension/, 'The Ascension of the Lord'],
  [/pentecote/, 'Pentecost Sunday'],
  [/sainte trinite/, 'The Most Holy Trinity'],
  [/saint.sacrement|corps et du sang du christ/, 'The Most Holy Body and Blood of Christ'],
  [/sacre.c(oe|œ)ur/, 'The Most Sacred Heart of Jesus'],
  [/transfiguration/, 'The Transfiguration of the Lord'],
  [/assomption/, 'The Assumption of the Blessed Virgin Mary'],
  [/croix glorieuse/, 'The Exaltation of the Holy Cross'],
  [/tous les saints|toussaint/, 'All Saints'],
  [/fideles defunts/, 'The Commemoration of All the Faithful Departed (All Souls)'],
  [/pierre et (s\. )?paul, apotres/, 'Saints Peter and Paul, Apostles'],
  [/s\. joseph|saint joseph/, 'Saint Joseph'],
];

/** Common saints' first names (French → English). Longest first. */
const NAMES: [string, string][] = [
  ['Marie-Madeleine', 'Mary Magdalene'], ['Jean-Paul', 'John Paul'], ['Jean-Baptiste', 'John the Baptist'],
  ['Jean Damascène', 'John Damascene'], ['Jean Chrysostome', 'John Chrysostom'],
  ['Jean', 'John'], ['Pierre', 'Peter'], ['Jacques', 'James'], ['André', 'Andrew'],
  ['Matthieu', 'Matthew'], ['Marc', 'Mark'], ['Luc', 'Luke'], ['Étienne', 'Stephen'],
  ['François', 'Francis'], ['Léon', 'Leo'], ['Grégoire', 'Gregory'], ['Augustin', 'Augustine'],
  ['Ambroise', 'Ambrose'], ['Nicolas', 'Nicholas'], ['Lucie', 'Lucy'], ['Cécile', 'Cecilia'],
  ['Thérèse', 'Teresa'], ['Jérôme', 'Jerome'], ['Ignace', 'Ignatius'], ['Antoine', 'Anthony'],
  ['Benoît', 'Benedict'], ['Barnabé', 'Barnabas'], ['Philippe', 'Philip'],
  ['Barthélemy', 'Bartholomew'], ['Mathias', 'Matthias'], ['Élisabeth', 'Elizabeth'],
  ['Marie', 'Mary'], ['Dominique', 'Dominic'], ['Laurent', 'Lawrence'], ['Sébastien', 'Sebastian'],
  ['Agnès', 'Agnes'], ['Basile', 'Basil'], ['Cyrille', 'Cyril'], ['Clément', 'Clement'],
  ['Colomban', 'Columban'], ['Damase', 'Damasus'], ['Athanase', 'Athanasius'], ['Hilaire', 'Hilary'],
  ['Bonaventure', 'Bonaventure'], ['Boniface', 'Boniface'], ['Irénée', 'Irenaeus'],
  ['Polycarpe', 'Polycarp'], ['Josaphat', 'Josaphat'], ['Charles Lwanga', 'Charles Lwanga'],
  ['Gabriel', 'Gabriel'], ['Michel', 'Michael'], ['Raphaël', 'Raphael'], ['Anne', 'Anne'],
  ['Joachim', 'Joachim'], ['Thomas', 'Thomas'], ['Paul', 'Paul'], ['Joseph', 'Joseph'],
];

/** Word-level translation for saints' titles ("S. Jean de la Croix, prêtre, docteur de l'Église"). */
const WORDS: [RegExp, string][] = [
  [/\bSts?\.?\s|\bSS\.\s|\bSaints\s/g, 'Saints '],
  [/\bS\.\s|\bSte\s|\bSainte\s|\bSaint\s/g, 'Saint '],
  [/Bienheureuse?s?\s/g, 'Blessed '],
  [/Notre[- ]Dame/g, 'Our Lady'],
  [/la Vierge Marie/g, 'the Blessed Virgin Mary'],
  [/docteurs? de l.[ÉE]glise/gi, 'Doctor of the Church'],
  [/\bap[ôo]tres\b/gi, 'Apostles'], [/\bap[ôo]tre\b/gi, 'Apostle'],
  [/\b[ée]vang[ée]listes?\b/gi, 'Evangelist'],
  [/\bmartyrs\b/gi, 'Martyrs'], [/\bmartyr\b/gi, 'Martyr'],
  [/\b[ée]v[êe]ques\b/gi, 'Bishops'], [/\b[ée]v[êe]que\b/gi, 'Bishop'],
  [/\bpr[êe]tres\b/gi, 'Priests'], [/\bpr[êe]tre\b/gi, 'Priest'],
  [/\bdiacres?\b/gi, 'Deacon'],
  [/\bpapes?\b/gi, 'Pope'],
  [/\babb[ée]s?\b/gi, 'Abbot'],
  [/\babbesses?\b/gi, 'Abbess'],
  [/\bvierges\b/gi, 'Virgins'], [/\bvierge\b/gi, 'Virgin'],
  [/\breligieu(x|se)s?\b/gi, 'Religious'],
  [/\bfondat(eur|rice)s?\b/gi, 'Founder'],
  [/\bmissionnaires?\b/gi, 'Missionary'],
  [/\bet ses compagnons\b|\bet compagnons\b/gi, 'and Companions'],
  [/\bD[ée]dicace\b/g, 'Dedication'],
  [/\bbasiliques\b/gi, 'Basilicas'], [/\bbasilique\b/gi, 'Basilica'],
  [/\bCroix\b/g, 'Cross'],
  [/\bde la f[ée]rie\b/gi, 'Weekday'],
  [/\bdes\s/g, 'of the '], [/\bdu\s/g, 'of the '], [/\bde la\s/g, 'of the '],
  [/\bde l['’]/g, 'of the '], [/\bd['’]/g, 'of '], [/\bde\s/g, 'of '],
  [/\s+et\s+/g, ' and '],
  [/,(?=\S)/g, ', '],
];

const DEGREES: [RegExp, string][] = [
  [/m[ée]moire facultative/i, 'Optional Memorial'],
  [/m[ée]moire/i, 'Memorial'],
  [/f[êe]te/i, 'Feast'],
  [/solennit[ée]/i, 'Solemnity'],
];

const MASS_NAMES: [RegExp, string][] = [
  [/messe du jour/i, 'Mass of the Day'],
  [/veille au soir|vigile/i, 'Vigil Mass'],
  [/messe de la nuit/i, 'Mass during the Night'],
  [/aurore/i, 'Mass at Dawn'],
  [/veill[ée]e pascale/i, 'Easter Vigil'],
];

const READING_INTROS: Record<string, string> = {
  matthew: 'the holy Gospel according to Matthew', mark: 'the holy Gospel according to Mark',
  luke: 'the holy Gospel according to Luke', john: 'the holy Gospel according to John',
  acts: 'the Acts of the Apostles', revelation: 'the Book of Revelation',
  romans: 'the Letter of Saint Paul to the Romans',
  '1 corinthians': 'the first Letter of Saint Paul to the Corinthians',
  '2 corinthians': 'the second Letter of Saint Paul to the Corinthians',
  galatians: 'the Letter of Saint Paul to the Galatians',
  ephesians: 'the Letter of Saint Paul to the Ephesians',
  philippians: 'the Letter of Saint Paul to the Philippians',
  colossians: 'the Letter of Saint Paul to the Colossians',
  '1 thessalonians': 'the first Letter of Saint Paul to the Thessalonians',
  '2 thessalonians': 'the second Letter of Saint Paul to the Thessalonians',
  '1 timothy': 'the first Letter of Saint Paul to Timothy',
  '2 timothy': 'the second Letter of Saint Paul to Timothy',
  titus: 'the Letter of Saint Paul to Titus', philemon: 'the Letter of Saint Paul to Philemon',
  hebrews: 'the Letter to the Hebrews', james: 'the Letter of Saint James',
  '1 peter': 'the first Letter of Saint Peter', '2 peter': 'the second Letter of Saint Peter',
  '1 john': 'the first Letter of Saint John', '2 john': 'the second Letter of Saint John',
  '3 john': 'the third Letter of Saint John', jude: 'the Letter of Saint Jude',
};

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function translateWeek(semaine?: string | null) {
  if (!semaine) return null;
  const f = fold(semaine);
  const n = Number(f.match(/(\d+)/)?.[1]);
  if (!n) return null;
  if (f.includes('ordinaire')) return `${ordinal(n)} Week in Ordinary Time`;
  if (f.includes('avent')) return `${ordinal(n)} Week of Advent`;
  if (f.includes('careme')) return `${ordinal(n)} Week of Lent`;
  if (f.includes('paques') || f.includes('pascal')) return `${ordinal(n)} Week of Easter`;
  if (f.includes('noel')) return `${ordinal(n)} Week of Christmas`;
  return null;
}

const MONTHS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout',
  'septembre', 'octobre', 'novembre', 'decembre'];
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December'];
const SUNDAY_SEASONS: [RegExp, string][] = [
  [/avent/, 'of Advent'], [/temps ordinaire/, 'in Ordinary Time'], [/careme/, 'of Lent'],
  [/paques/, 'of Easter'], [/noel/, 'after Christmas'],
];

/** "(semaine I du Psautier)" → " (Psalter Week I)" */
function psalterWeek(text: string) {
  const m = text.match(/\(semaine\s+([IV]+)\s+du\s+psautier\)/i);
  return { rest: text.replace(/\s*\(semaine\s+[IV]+\s+du\s+psautier\)/i, ''), week: m ? ` (Psalter Week ${m[1]})` : '' };
}

/** "3ème Dimanche de l'Avent, de Gaudete" → "3rd Sunday of Advent (Gaudete Sunday)" */
function translateSunday(text: string) {
  const { rest, week } = psalterWeek(text);
  const f = fold(rest);
  const m = f.match(/^(\d+)\s*(?:er|e|eme|ème)?\s+dimanche\s+(?:de l.|du |de )([^,]+)(,.*)?$/);
  if (!m) return null;
  const season = SUNDAY_SEASONS.find(([re]) => re.test(m[2]));
  if (!season) return null;
  const extra = m[3] ? (/gaudete/.test(m[3]) ? ' (Gaudete Sunday)' : /laetare/.test(m[3]) ? ' (Laetare Sunday)' : '') : '';
  return `${ordinal(Number(m[1]))} Sunday ${season[1]}${extra}${week}`;
}

/** "17 décembre" → "December 17" */
function translateDate(text: string) {
  const m = fold(text).trim().match(/^(\d{1,2})(?:er)?\s+([a-z]+)$/);
  if (!m) return null;
  const i = MONTHS.indexOf(m[2]);
  return i >= 0 ? `${MONTHS_EN[i]} ${Number(m[1])}` : null;
}

function translateDegree(text: string) {
  for (const [re, en] of DEGREES) if (re.test(text) && text.trim().split(/\s+/).length <= 2) return en;
  return null;
}

export function translateTitle(text?: string | null) {
  if (!text) return null;
  const f = fold(text);
  for (const [re, en] of FEASTS) if (re.test(f)) return en;
  const special = translateSunday(text) ?? translateDate(text) ?? translateDegree(text);
  if (special) return special;
  let out = psalterWeek(text).rest + psalterWeek(text).week;
  for (const [re, en] of WORDS) out = out.replace(re, en);
  for (const [fr, en] of NAMES) {
    out = out.replace(new RegExp(`(Saints? |Blessed |, | and )${fr}(?![\\p{L}])`, 'gu'), `$1${en}`);
  }
  return out.replace(/\s{2,}/g, ' ').trim();
}

export function translateInformations(info: Record<string, any> | null) {
  if (!info) return null;
  const day = DAYS[fold(info.jour ?? '')] ?? null;
  const week = translateWeek(info.semaine);
  const l1 = fold(info.ligne1 ?? '');
  const startsWithDay = Object.keys(DAYS).some((d) => l1.startsWith(d));
  const ligne1 = startsWithDay
    ? [day, week].filter(Boolean).join(' of the ') || translateTitle(info.ligne1)
    : translateTitle(info.ligne1);
  let degree: string | null = null;
  for (const [re, en] of DEGREES) if (info.ligne3 && re.test(info.ligne3)) { degree = en; break; }

  return {
    date: info.date,
    jour: day,
    semaine: week,
    temps_liturgique: SEASONS[info.temps_liturgique] ?? info.temps_liturgique,
    couleur: COLORS[info.couleur] ?? info.couleur,
    couleur2: COLORS[info.couleur2] ?? info.couleur2 ?? null,
    fete: translateTitle(info.fete),
    ligne1,
    ligne2: startsWithDay ? translateTitle(info.ligne2) : translateTitle(info.ligne2) || null,
    ligne3: degree ?? (info.ligne3 ? translateTitle(info.ligne3) : null),
    source_fr: {
      ligne1: info.ligne1,
      ligne2: info.ligne2,
      ligne3: info.ligne3,
    },
  };
}

export class EnglishReadingsBuilder {
  constructor(private readonly bible: BibleClient) {}

  get translation() {
    return this.bible.translation;
  }

  private async passageHtml(p: ParsedReference, stanzas: boolean) {
    const blocks: string[] = [];
    for (const r of p.ranges) {
      const [c1, v1] = toEnglishVerse(p.book, r.chapter, r.from);
      const [c2, v2] = toEnglishVerse(p.book, r.toChapter, r.to);
      const verses = await this.bible.passage(p.book, c1, v1, c2, v2);
      if (!verses || !verses.length) return null;
      const lines = verses.map((v) => escapeHtml(v.text).replace(/\n+/g, '<br />'));
      blocks.push(`<p>${lines.join(stanzas ? '<br />' : ' ')}</p>`);
    }
    return blocks.join('\n');
  }

  private async plainText(ref: string) {
    const p = parseFrenchReference(ref);
    if (!p) return null;
    const html = await this.passageHtml(p, true);
    return html ? { ref: formatEnglishReference(p), html } : null;
  }

  async buildReading(l: any, season: string) {
    const type: string = l.type;
    const psalmLike = type === 'psaume' || type === 'cantique';
    const parsed = l.ref ? parseFrenchReference(l.ref, psalmLike) : null;

    const out: Record<string, any> = {
      type,
      titre: null,
      ref: parsed ? formatEnglishReference(parsed) : l.ref ?? null,
      ref_fr: l.ref ?? null,
      contenu: null,
      refrain_psalmique: null,
      intro_lue: null,
      verset_evangile: null,
      ref_verset: null,
      texte_indisponible: false,
    };

    if (parsed) {
      out.contenu = await this.passageHtml(parsed, psalmLike);
      if (!psalmLike) {
        const intro = READING_INTROS[parsed.book] ?? `the Book of ${parsed.label}`;
        out.intro_lue = `A reading from ${intro}`;
      }
    }
    if (!out.contenu) {
      out.texte_indisponible = true;
      out.contenu = `<p><em>The English text of this reading is not available yet${
        out.ref ? ` — please read ${escapeHtml(out.ref)} in your Bible` : ''
      }.</em></p>`;
    }

    if (type === 'evangile' && l.ref_verset) {
      const v = await this.plainText(l.ref_verset);
      const lent = season === 'careme';
      const open = lent ? 'Glory and praise to you, Lord Jesus Christ!' : 'Alleluia, alleluia!';
      if (v) {
        out.verset_evangile = `<p>${open}<br />${v.html.replace(/<\/?p>/g, '')}<br />${open}</p>`;
        out.ref_verset = v.ref;
      }
    }
    return out;
  }

  async build(fr: { informations: Record<string, any> | null; messes: any[] }) {
    const season = fr.informations?.temps_liturgique ?? '';
    const messes: { nom: string; lectures: Record<string, any>[] }[] = [];
    for (const m of fr.messes ?? []) {
      let nom = m.nom;
      for (const [re, en] of MASS_NAMES) if (re.test(m.nom ?? '')) { nom = en; break; }
      const lectures: Record<string, any>[] = [];
      for (const l of m.lectures ?? []) lectures.push(await this.buildReading(l, season));
      messes.push({ nom, lectures });
    }
    const missing = messes.flatMap((m) => m.lectures).filter((l) => l.texte_indisponible).length;
    const informations = translateInformations(fr.informations) as Record<string, any> | null;
    return { informations, messes, missing };
  }
}
