import { describe, it, expect } from 'vitest';
import { legacyState as defaultState } from './testFixture';
import { applyImport, importedIds, keywordOf, prettyLabel, parseDate, parseMoney, parseStatement, suggest } from './bankImport';

describe('lecture des montants et des dates', () => {
  it('montants au format français et anglais', () => {
    expect(parseMoney('-1 234,56 €')).toBe(-1234.56);
    expect(parseMoney('1.234,56')).toBe(1234.56);
    expect(parseMoney('-12.50')).toBe(-12.5);
    expect(parseMoney('(12,50)')).toBe(-12.5);
    expect(parseMoney('−8,90')).toBe(-8.9);
    expect(Number.isNaN(parseMoney('abc'))).toBe(true);
  });
  it('dates', () => {
    expect(parseDate('31/12/2026')).toBe('2026-12-31');
    expect(parseDate('05-01-27')).toBe('2027-01-05');
    expect(parseDate('2026-12-03')).toBe('2026-12-03');
    expect(parseDate('20261203120000')).toBe('2026-12-03');
    expect(parseDate('Libellé')).toBe(null);
  });
});

describe('lecture des relevés', () => {
  it('CSV avec colonne Montant (séparateur ;)', () => {
    const csv = 'Compte courant\nDate;Libellé;Montant\n03/12/2026;CB CARREFOUR CITY 02/12;-23,40\n04/12/2026;"PRLV SEPA CANAL+";-16,00\n05/12/2026;VIR SALAIRE;2000,00\n';
    const tx = parseStatement(csv);
    expect(tx).toHaveLength(3);
    expect(tx[0]).toMatchObject({ date: '2026-12-03', amount: 23.4, credit: false, label: 'CB CARREFOUR CITY 02/12' });
    expect(tx[2]).toMatchObject({ amount: 2000, credit: true });
  });
  it('CSV avec colonnes Débit / Crédit', () => {
    const csv = 'Date opération,Date valeur,Libellé,Débit,Crédit\n2026-12-10,2026-12-10,DELIVEROO PARIS,"18,90",\n2026-12-11,2026-12-11,REMBOURSEMENT,,"50,00"\n';
    const tx = parseStatement(csv);
    expect(tx.map((t) => [t.amount, t.credit])).toEqual([[18.9, false], [50, true]]);
  });
  it('OFX', () => {
    const ofx = '<OFX><BANKTRANLIST><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261208<TRNAMT>-25.00<FITID>ABC1<NAME>PRLV UGC ILLIMITE</STMTTRN><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261209<TRNAMT>-42.10<FITID>ABC2<NAME>ZARA FRANCE<MEMO>CB 08/12</STMTTRN></BANKTRANLIST></OFX>';
    const tx = parseStatement(ofx);
    expect(tx).toHaveLength(2);
    expect(tx[0]).toMatchObject({ id: 'ofx:ABC1', date: '2026-12-08', amount: 25 });
    expect(tx[1].label).toBe('ZARA FRANCE CB 08/12');
  });
  it('deux opérations identiques restent distinctes et gardent le même id à la réimportation', () => {
    const csv = 'Date;Libellé;Montant\n03/12/2026;CAFE;-2,00\n03/12/2026;CAFE;-2,00\n';
    const a = parseStatement(csv); const b = parseStatement(csv);
    expect(a[0].id).not.toBe(a[1].id);
    expect(a.map((t) => t.id)).toEqual(b.map((t) => t.id));
  });
});

describe('catégorisation', () => {
  const tx = (label, amount, credit = false, date = '2026-12-10') => ({ id: label, label, amount, credit, date });
  it('reconnaît les lignes du budget par leur nom', () => {
    const s = defaultState();
    expect(suggest(s, tx('PRLV SEPA CANAL+ 123', 16)).target).toBe('canal');
    expect(suggest(s, tx('PRLV UGC ILLIMITE', 25)).target).toBe('ugc');
    expect(suggest(s, tx('PRLV BOUYGUES TELECOM', 10)).target).toBe('bouygues');
  });
  it('reconnaît les enseignes connues', () => {
    const s = defaultState();
    expect(suggest(s, tx('CB CARREFOUR CITY', 23)).target).toBe('courses');
    expect(suggest(s, tx('CB DELIVEROO', 18)).target).toBe('sorties');
    expect(suggest(s, tx('CB H&M PARIS', 30)).target).toBe('shopping');
    expect(suggest(s, tx('CB INCONNU SARL', 30)).target).toBe('autre');
    expect(suggest(s, tx('VIR SALAIRE', 2000, true)).target).toBe('ignore');
  });
  it('les mois clôturés sont ignorés', () => {
    const s = defaultState();
    s.months['2026-12'] = { saved: 0 };
    expect(suggest(s, tx('CB CARREFOUR', 10)).target).toBe('ignore');
  });
  it('apprend une règle quand on corrige la proposition', () => {
    const s = defaultState();
    const t = tx('CB BOULANGERIE PAUL 12/12', 4.5);
    const first = suggest(s, t).target; // sorties (boulangerie)
    const { state: s2 } = applyImport(s, [{ tx: t, target: 'courses', suggested: first }]);
    expect(Object.values(s2.importRules)).toContain('courses');
    expect(suggest(s2, tx('CB BOULANGERIE PAUL 15/12', 6)).target).toBe('courses');
    expect(keywordOf('CB BOULANGERIE PAUL 12/12')).toBe('boulangerie paul');
  });
  it('applique : dépense dans une enveloppe, échéance cochée, rien en double', () => {
    const s = defaultState();
    const rows = [
      { tx: tx('CB CARREFOUR', 23.4), target: 'courses', suggested: 'courses' },
      { tx: tx('PRLV CANAL+', 16.99), target: 'canal', suggested: 'canal' },
      { tx: tx('VIR SALAIRE', 2000, true), target: 'ignore', suggested: 'ignore' },
    ];
    const { state: s2, count } = applyImport(s, rows);
    expect(count).toBe(2);
    expect(s2.expenses).toHaveLength(1);
    expect(s2.expenses[0]).toMatchObject({ itemId: 'courses', amount: 23.4, date: '2026-12-10', bankId: 'CB CARREFOUR', note: 'Carrefour' });
    expect(prettyLabel('CB CARREFOUR CITY 02/12')).toBe('Carrefour City');
    expect(prettyLabel('PRLV SEPA CANAL+ 123456')).toBe('Canal+');
    expect(s2.paid['2026-12:canal'].amount).toBe(16.99);
    const done = importedIds(s2);
    expect(['CB CARREFOUR', 'PRLV CANAL+', 'VIR SALAIRE'].every((id) => done.has(id))).toBe(true);
  });
});
