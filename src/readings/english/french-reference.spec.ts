import { formatEnglishReference, parseFrenchReference, toEnglishVerse } from './french-reference';
import { translateInformations, translateTitle } from './english-readings.builder';

const fmt = (r: string, psalm = false) => {
  const p = parseFrenchReference(r, psalm);
  return p ? formatEnglishReference(p) : null;
};

describe('parseFrenchReference', () => {
  it.each([
    ['Lc 19, 11-28', false, 'Luke 19:11-28'],
    ['Ap 14, 1-3.4b-5', false, 'Revelation 14:1-3, 4-5'],
    ['Is 63, 16b-17.19b ; 64, 2b-7', false, 'Isaiah 63:16-17, 19; 64:2-7'],
    ['Ap 20, 1-4.11 – 21, 2', false, 'Revelation 20:1-4; 20:11–21:2'],
    ['Mt 9, 35 – 10, 1.5a.6-8', false, 'Matthew 9:35–10:1; 10:5, 6-8'],
    ['1 Co 15, 20-26.28', false, '1 Corinthians 15:20-26, 28'],
    ['Lc 1, 46b-48, 49-50, 53-54', true, 'Luke 1:46-48, 49-50, 53-54'],
  ])('%s → %s', (input, psalm, expected) => {
    expect(fmt(input, psalm as boolean)).toBe(expected);
  });

  it('psalms use the Hebrew number and English verse numbers (title not counted)', () => {
    // Ps 33 (34) has a title verse: French v2 = English v1
    expect(fmt('Ps 33 (34), 2-3, 6-7', true)).toBe('Psalm 34:1-2, 5-6');
    // Ps 26 (27) has no title verse
    expect(fmt('26 (27), 1, 4abcd, 13-14', true)).toBe('Psalm 27:1, 4, 13-14');
    expect(fmt('Ps 146 (147A), 1-2, 3-4', true)).toBe('Psalm 147:1-2, 3-4');
    expect(fmt('1, 1-2, 3, 4.6', true)).toBe('Psalm 1:1-2, 3, 4, 6');
  });

  it('maps French versification differences', () => {
    expect(toEnglishVerse('malachi', 3, 19)).toEqual([4, 1]);
    expect(toEnglishVerse('joel', 3, 1)).toEqual([2, 28]);
    expect(toEnglishVerse('jonah', 2, 1)).toEqual([1, 17]);
  });

  it('returns null on unknown books', () => {
    expect(parseFrenchReference('Xx 1, 1')).toBeNull();
  });
});

describe('liturgical labels', () => {
  it('translates weekday titles', () => {
    const info = translateInformations({
      jour: 'mercredi', semaine: '33ème semaine du Temps Ordinaire', temps_liturgique: 'ordinaire',
      couleur: 'vert', ligne1: 'mercredi, 33ème semaine du Temps Ordinaire',
      ligne2: 'Dédicace des basiliques de S. Pierre et de S. Paul, apôtres', ligne3: 'Mémoire facultative',
      fete: 'Dédicace des basiliques de S. Pierre et de S. Paul, apôtres',
    })!;
    expect(info.ligne1).toBe('Wednesday of the 33rd Week in Ordinary Time');
    expect(info.couleur).toBe('green');
    expect(info.ligne3).toBe('Optional Memorial');
  });

  it('translates Sundays, dates and degrees', () => {
    expect(translateTitle("1er Dimanche de l'Avent (semaine I du Psautier)")).toBe('1st Sunday of Advent (Psalter Week I)');
    expect(translateTitle("3ème Dimanche de l'Avent, de Gaudete (semaine III du Psautier)")).toBe(
      '3rd Sunday of Advent (Gaudete Sunday) (Psalter Week III)',
    );
    expect(translateTitle('17 décembre')).toBe('December 17');
    expect(translateTitle('Fête')).toBe('Feast');
    expect(translateTitle('S. André, Apôtre')).toBe('Saint Andrew, Apostle');
  });

  it('translates feasts and saints', () => {
    expect(translateTitle("Notre Seigneur Jésus Christ Roi de l'Univers")).toBe(
      'Our Lord Jesus Christ, King of the Universe',
    );
    expect(translateTitle("S. Jean de la Croix, prêtre,docteur de l'Église")).toBe(
      'Saint John of the Cross, Priest, Doctor of the Church',
    );
    expect(translateTitle('Dédicace des basiliques de S. Pierre et de S. Paul, apôtres')).toBe(
      'Dedication of the Basilicas of Saint Peter and of Saint Paul, Apostles',
    );
    expect(translateTitle('S. Charles Lwanga et ses compagnons, martyrs')).toBe(
      'Saint Charles Lwanga and Companions, Martyrs',
    );
  });
});
