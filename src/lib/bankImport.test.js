import { describe, it, expect } from 'vitest';
import { legacyState as defaultState } from './testFixture';
import { defaultState as realState } from './defaults';
import { expenseTarget, forecastMonth } from './engine';
import { applyImport, importedIds, keywordOf, prettyLabel, parseDate, parseMoney, parseStatement, proposeRows, suggest } from './bankImport';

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
    // Commerçant inconnu : pris sur la vie courante du mois, comme une dépense saisie à la main ; hors budget sans cette ligne.
    expect(suggest(s, tx('CB INCONNU SARL', 30)).target).toBe(expenseTarget(s, '2026-12-10'));
    expect(suggest({ ...s, items: s.items.filter((i) => i.cat !== 'vie') }, tx('CB INCONNU SARL', 30)).target).toBe('autre');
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

describe('export BoursoBank (deux colonnes « Solde »)', () => {
  // Lignes inventées, au format exact de l'export.
  const HEAD = '\ufeff"Date Opération";"Date Valeur";Libellé;"Libellé Suggéré";Catégorie;"Catégorie Parente";Solde;Commentaire;"Numéro Compte";"Libellé Compte";Solde;Pointage\n';
  const row = (date, label, name, amount, balance = '512.34') => `${date};${date};"${label}";"${name}";Divers;"Vie quotidienne";${amount};;00000000000;BoursoBank;${balance};Non\n`;
  const read = (...rows) => parseStatement(HEAD + rows.join(''));

  it('prend le montant de l\'opération, jamais le solde du compte', () => {
    const tx = read(
      row('2026-12-28', 'VIR INST JEAN EXEMPLE', 'Virement de JEAN EXEMPLE', '1 278,00'),
      row('2026-12-27', 'CARTE 26/12/26 BOUTIQUE FR 123456 CB*0000', 'Boutique', '-3,20'),
      row('2026-12-27', 'CARTE 26/12/26 BOUTIQUE FR 123456 CB*0000', 'Boutique', '-3,20'),
    );
    expect(tx.map((t) => [t.amount, t.credit, t.name])).toEqual([[3.2, false, 'Boutique'], [3.2, false, 'Boutique'], [1278, true, 'Jean Exemple']]);
    expect(new Set(tx.map((t) => t.id)).size).toBe(3);
  });

  it('reste juste avec un compte à découvert ou seulement des rentrées', () => {
    expect(read(row('2026-12-27', 'CARTE 26/12/26 A CB*0000', 'A', '-3,20', '-45.10'))[0]).toMatchObject({ amount: 3.2, credit: false });
    expect(read(row('2026-12-27', 'VIR INST B', 'Vir Inst B', '20,00'))[0]).toMatchObject({ amount: 20, credit: true });
  });

  it('nettoie les noms', () => {
    expect(prettyLabel('Tdf Emis Via CB 14/12/26 Banque Cb*0000')).toBe('Banque');
    expect(prettyLabel('Carte 16/12/26 Trajet 12 Min Cb * 0000')).toBe('Trajet 12 Min');
  });

  it('ne recompte pas le relevé de départ ni une dépense déjà saisie', () => {
    const s = realState();
    s.expenses.push({ id: 'm1', itemId: null, amount: 12.5, note: '', date: '2026-12-20' });
    const txs = read(
      row('2026-12-15', 'CARTE 14/12/26 MAGASIN CB*0000', 'Magasin', '-9,99'),
      row('2026-12-24', 'CARTE 20/12/26 LIBRAIRIE CB*0000', 'Librairie', '-12,50'),
      row('2026-12-24', 'CARTE 20/12/26 LIBRAIRIE CB*0000', 'Librairie', '-12,50'),
    );
    const rows = proposeRows(s, txs);
    expect(rows.map((r) => [r.why, r.target])).toEqual([['known', 'ignore'], ['known', 'ignore'], ['default', 'autre']]);
    const { state: s2, count } = applyImport(s, rows);
    expect(count).toBe(1);
    expect(txs.every((t) => importedIds(s2).has(t.id))).toBe(true);
  });

  it('une ligne déjà cochée à la main au même montant n\'est pas recomptée', () => {
    const s = realState();
    s.paid['2027-01:canal'] = { at: 'x', amount: 16 };
    const txs = read(row('2027-01-12', 'CARTE 11/01/27 CANAL PLUS FR CB*0000', 'Canal+', '-16,00'));
    expect(proposeRows(s, txs)[0]).toMatchObject({ why: 'known', target: 'ignore' });
    delete s.paid['2027-01:canal'];
    expect(proposeRows(s, txs)[0]).toMatchObject({ why: 'name', target: 'canal' });
  });

  it('chaque dépense importée compte une seule fois dans le mois', () => {
    const s = realState();
    const after = (date) => {
      const rows = proposeRows(s, read(row(date, 'CARTE PATHE TEST CB*0000', 'Pathé', '-9,30')));
      const key = date.slice(0, 7);
      return { target: rows[0].target, extra: forecastMonth(applyImport(s, rows).state, key).committed - forecastMonth(s, key).committed };
    };
    // Décembre : « Dépenses perso » n'a pas commencé, la dépense s'ajoute. Janvier : elle est prise sur la ligne prévue.
    expect(after('2026-12-28').target).toBe('autre');
    expect(after('2026-12-28').extra).toBeCloseTo(9.3);
    expect(after('2027-01-15')).toEqual({ target: 'perso', extra: 0 });
  });
});
