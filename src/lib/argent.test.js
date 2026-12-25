import { gzipSync } from 'node:zlib';
import { describe, it, expect } from 'vitest';
import { defaultState } from './defaults';
import { buildClosing, cashNow, currentCapital, currentKey, reopenCurrentMonth, lateLines, leftoverBefore, projectsView, setCash, spendDetail, spendable } from './engine';
import { applyImport, addSubscriptions, cashFromStatement, findSubscriptions, importPack, importStatement, importedIds, proposeRows, readPack, statementBalance, suggest } from './bankImport';

const dec23 = new Date(2026, 11, 23, 12);
const jan5 = new Date(2027, 0, 5, 12);
const jan15 = new Date(2027, 0, 15, 12);
const feb15 = new Date(2027, 1, 15, 12);
const pay = (s, k, amount) => ({ ...s, paid: { ...s.paid, [k]: { at: 'x', amount } } });
const ids = (s, key) => lateLines(s, key).map((x) => x.it.id);
const closed = (s, key, o) => ({ ...s, months: { ...s.months, [key]: buildClosing(s, key, o) } });

describe('ce qui n\'est pas payé revient le mois suivant', () => {
  it('une dette de décembre revient en janvier, puis disparaît une fois payée', () => {
    const s = defaultState();
    expect(ids(s, '2026-12')).toEqual([]);
    expect(ids(s, '2027-01')).toContain('nordine');
    expect(ids(s, '2027-01')).not.toContain('hadrien');
    const p = pay(s, '2026-12:nordine', 100);
    expect(ids(p, '2027-01')).not.toContain('nordine');
    // Elle était déjà retirée de l'argent disponible : la payer ne le change pas, l'argent réel baisse.
    expect(spendable(p, jan5).amount).toBeCloseTo(spendable(s, jan5).amount);
    expect(cashNow(p, jan5)).toBeCloseTo(cashNow(s, jan5) - 100);
  });

  it('une charge mensuelle oubliée revient aussi', () => {
    const s = defaultState();
    delete s.paid['2026-12:canal'];
    expect(ids(s, '2027-01')).toContain('canal');
  });

  it('clôturer en reportant garde la dette, clôturer en comptant payé l\'efface', () => {
    const s = defaultState();
    const rep = closed(s, '2026-12', { assumeUnpaid: false });
    expect(ids(rep, '2027-01')).toEqual(expect.arrayContaining(['nordine', 'site-1']));
    expect(leftoverBefore(rep, '2027-01')).toBeCloseTo(leftoverBefore(s, '2027-01'));
    expect(ids(closed(s, '2026-12'), '2027-01')).not.toContain('nordine');
    const p = pay(rep, '2026-12:nordine', 100);
    expect(leftoverBefore(p, '2027-01')).toBeCloseTo(leftoverBefore(rep, '2027-01'));
    expect(currentCapital(p)).toBeCloseTo(currentCapital(rep) - 100);
  });

  it('un projet pas acheté reste visible et protégé', () => {
    const s = defaultState();
    s.items = s.items.filter((i) => i.id !== 'scooter-2');
    const v = projectsView(s, feb15);
    expect(v.map((p) => p.item.id)).toContain('scooter');
    expect(spendable(s, feb15).protects).toBe(true);
  });

  it('le relevé de janvier règle une dette de décembre', () => {
    const s = defaultState();
    const tx = { id: 't', label: 'VIR INST NORDINE', amount: 100, credit: false, date: '2027-01-12' };
    expect(suggest(s, tx).target).toBe('nordine');
    const { state } = applyImport(s, proposeRows(s, [tx]));
    expect(state.paid['2026-12:nordine'].amount).toBe(100);
    expect(state.paid['2027-01:nordine']).toBeUndefined();
  });
});

describe('l\'argent réel', () => {
  it('le calcul détaillé tombe toujours sur le montant affiché', () => {
    const base = defaultState();
    const real = setCash(base, { bank: 100, aside: 700, at: '2026-12-23' }, dec23);
    const cases = [base, real, closed(real, '2026-12', { assumeUnpaid: false }), pay(real, '2026-12:nordine', 90)];
    for (const s of cases) for (const d of [dec23, jan5, jan15, feb15]) {
      const x = spendDetail(s, d);
      expect(x.have + x.income - x.bills - x.projects).toBeCloseTo(x.amount);
      expect(x.amount).toBe(spendable(s, d).amount);
    }
  });

  it('après le recalage, l\'appli a exactement cet argent et les dépenses suivantes comptent', () => {
    const s = setCash(defaultState(), { bank: 100, aside: 700, at: '2026-12-23' }, dec23);
    expect(cashNow(s, dec23)).toBe(800);
    expect(cashNow(setCash(s, { bank: 50, aside: 700, at: '2026-12-23' }, dec23), dec23)).toBe(750);
    const s2 = { ...s, expenses: [...s.expenses, { id: 'n', itemId: null, amount: 30, note: '', date: '2026-12-24' }] };
    expect(cashNow(s2, dec23)).toBe(770);
    expect(spendable(s2, dec23).amount).toBeCloseTo(spendable(s, dec23).amount - 30);
    expect(spendable(s, new Date(2027, 0, 1, 12)).amount).toBeCloseTo(spendable(s, new Date(2026, 11, 31, 12)).amount);
  });

  it('le solde vient du relevé, moins les dépenses pas encore passées en banque', () => {
    const csv = 'Date;Libellé;Solde;Solde\n2026-12-20;CARTE 20/12/26 A CB*0000;-5,00;400.00\n2026-12-22;CARTE 21/12/26 B CB*0000;-10,00;390.00\n';
    expect(statementBalance(csv)).toEqual({ amount: 390, date: '2026-12-22' });
    expect(statementBalance('Date;Libellé;Montant\n2026-12-20;A;-5,00\n')).toBe(null);
    const s = defaultState();
    s.expenses.push({ id: 'm1', itemId: null, amount: 10, note: '', date: '2026-12-21' }, { id: 'm2', itemId: null, amount: 7, note: '', date: '2026-12-22' });
    const tx = { id: 't', label: 'CARTE 21/12/26 B CB*0000', amount: 10, credit: false, date: '2026-12-22' };
    const { state } = applyImport(s, proposeRows(s, [tx]));
    expect(state.expenses.find((e) => e.id === 'm1').bankId).toBe('t');
    expect(cashNow(cashFromStatement(state, statementBalance(csv), 200, dec23), dec23)).toBe(583);
  });

  it('propose les abonnements absents du budget, à partir du mois suivant', () => {
    const s = defaultState();
    const tx = (label, amount) => ({ id: label, label, amount, credit: false, date: '2026-12-10' });
    const subs = findSubscriptions(s, [tx('CARTE NETFLIX.COM', 13.5), tx('CARTE CANAL PLUS FR', 16), tx('CARTE CLAUDETTE COIFFURE', 9)]);
    expect(subs).toEqual([{ name: 'Netflix', amount: 13.5, date: '2026-12-10' }]);
    const s2 = addSubscriptions(s, subs);
    expect(s2.items.at(-1)).toMatchObject({ name: 'Netflix', from: '2027-01', rec: 'mensuel', cat: 'fixe', day: 10 });
    expect(findSubscriptions(s2, [tx('CARTE NETFLIX.COM', 13.5)])).toEqual([]);
  });
});

describe('le budget s\'adapte au relevé', () => {
  // Opérations inventées, du 5 au 14 janvier (10 jours) ; février a 28 jours.
  const tx = (date, name, amount) => ({ id: `${date}${name}${amount}`, label: `CARTE ${name}`, name, amount, credit: false, date: `2027-01-${date}` });
  const txs = [tx('05', 'Snack', 40), tx('08', 'Librairie', 60), tx('09', 'Netflix', 13.5), tx('10', 'Yego', 20), tx('11', 'Esso', 30), tx('12', 'Mohamed', 15), tx('13', 'Meuble', 250), tx('14', 'Snack', 5)];
  const run = (s, list = txs, extra = {}) => importStatement(s, { txs: list, rows: proposeRows(s, list.filter((t) => !importedIds(s).has(t.id))), subs: findSubscriptions(s, list), ...extra }, jan15);
  const perso = (s) => s.items.find((i) => i.id === 'perso').amount;

  it('le quotidien est ramené au mois : ni abonnement, ni gros achat, ni ce qui a déjà sa ligne', () => {
    const { state, daily } = run(defaultState());
    expect(daily).toMatchObject({ before: 150, amount: 300, spent: 105, days: 10, key: '2027-02' }); // 105 / 10 × 28 = 294
    expect(perso(state)).toBe(300);
    expect(state.items.some((i) => i.name === 'Netflix')).toBe(true);
  });

  it('marche aussi quand les opérations sont déjà importées, et ne se répète pas', () => {
    const s = defaultState();
    const before = applyImport(s, proposeRows(s, txs)).state;
    const once = run(before);
    expect(perso(once.state)).toBe(300);
    const twice = run(once.state);
    expect(twice.daily).toBe(null);
    expect(twice.state.items).toEqual(once.state.items);
  });

  it('un montant changé à la main ou un abonnement supprimé est respecté', () => {
    const { state } = run(defaultState());
    const s = { ...state, items: state.items.filter((i) => i.name !== 'Netflix').map((i) => (i.id === 'perso' ? { ...i, amount: 200 } : i)) };
    const again = run(s).state;
    expect(perso(again)).toBe(200);
    expect(again.items.some((i) => i.name === 'Netflix')).toBe(false);
  });

  it('un relevé trop court ne change rien', () => {
    expect(run(defaultState(), txs.slice(0, 2)).daily).toBe(null);
  });

  it('un ancien relevé ne remplace pas l\'argent saisi depuis', () => {
    const s = setCash(defaultState(), { bank: 500, aside: 100, at: '2027-01-15' }, jan15);
    expect(cashNow(run(s, txs, { balance: { amount: 50, date: '2027-01-14' }, aside: 100 }).state, jan15)).toBeCloseTo(600);
    expect(cashNow(run(defaultState(), txs, { balance: { amount: 50, date: '2027-01-14' }, aside: 100 }).state, jan15)).toBeCloseTo(150);
  });
});

describe('relevé préparé à coller', () => {
  const csv = 'Date;Libellé;Libellé Suggéré;Solde;Solde\n2027-01-04;CARTE 04/01/27 SNACK CB*0000;Snack;-40,00;\n2027-01-13;CARTE 13/01/27 LIBRAIRIE CB*0000;Librairie;-60,00;90.00\n';
  const code = (o) => `BUDGET1.${gzipSync(JSON.stringify(o)).toString('base64url')}.FIN`;

  it('fait tout l\'import, même copié avec du texte autour et des retours à la ligne', async () => {
    const pack = await readPack(`Voici ton texte :\n${code({ csv, aside: 700 }).replace(/(.{40})/g, '$1\n')}\nBonne journée`);
    expect(pack).toEqual({ csv, aside: 700 });
    const { state, daily, prepared } = importPack(defaultState(), pack, jan15);
    expect(prepared.rows).toHaveLength(2);
    expect(state.cash).toMatchObject({ bank: 90, aside: 700, at: '2027-01-13' });
    expect(cashNow(state, jan15)).toBe(790);
    expect(daily.amount).toBe(280); // 100 € en 10 jours, sur 28 jours
    expect(importPack(state, pack, jan15).state.expenses).toEqual(state.expenses);
  });

  it('refuse un autre texte ou un texte coupé', async () => {
    expect(await readPack('bonjour')).toBe(null);
    expect(await readPack(code({ csv }).slice(0, -20))).toBe(null);
    expect(await readPack(`${code({ csv }).slice(0, -30)}.FIN`)).toBe(null);
  });
});

describe('mois en cours clôturé trop tôt', () => {
  const dec24 = new Date(2026, 11, 24, 0, 19);
  const spend = (s, amount) => ({ ...s, expenses: [...s.expenses, { id: `z${amount}`, itemId: null, amount, note: '', date: '2026-12-24' }] });
  const real = setCash(defaultState(), { bank: 300, aside: 800, at: '2026-12-23' }, dec24);

  it('se rouvre : les dépenses comptent en décembre et le compte baisse', () => {
    for (const assumeUnpaid of [false, true]) {
      const s = reopenCurrentMonth(spend(closed(real, '2026-12', { assumeUnpaid }), 20), dec24);
      expect(s.months).toEqual({});
      expect(currentKey(s, dec24)).toBe('2026-12');
      const settled = assumeUnpaid ? 192 : 0; // ce que la clôture avait compté comme payé
      expect(cashNow(s, dec24)).toBeCloseTo(1100 - 20 - settled);
    }
    expect(reopenCurrentMonth(real, dec24)).toBe(real);
  });

  it('un relevé collé pendant ce temps peut être recollé, avec toutes ses dépenses', () => {
    const csv = 'Date;Libellé;Montant\n2026-12-22;CARTE 22/12/26 SNACK CB*0000;-8,00\n';
    const lost = importPack(closed(defaultState(), '2026-12'), { csv }, dec24).state;
    expect(lost.expenses.some((e) => e.bankId)).toBe(false);
    const again = importPack(reopenCurrentMonth(lost, dec24), { csv }, dec24).state;
    expect(again.expenses.filter((e) => e.bankId)).toHaveLength(1);
  });

  it('une dépense ajoutée après coup dans un mois terminé et clôturé compte aussi', () => {
    const s = closed(real, '2026-12', { assumeUnpaid: false });
    expect(cashNow(spend(s, 20), jan5)).toBeCloseTo(cashNow(s, jan5) - 20);
    expect(spendable(spend(s, 20), jan5).amount).toBeCloseTo(spendable(s, jan5).amount - 20);
  });

  it('modifier ou supprimer une dépense corrige le compte, et le relevé ne la compte pas deux fois', () => {
    const s = spend(real, 20);
    expect(cashNow(s, dec24)).toBe(1080);
    expect(cashNow({ ...s, expenses: s.expenses.map((e) => (e.id === 'z20' ? { ...e, amount: 25 } : e)) }, dec24)).toBe(1075);
    expect(cashNow({ ...s, expenses: s.expenses.filter((e) => e.id !== 'z20') }, dec24)).toBe(1100);
    const csv = 'Date;Libellé;Libellé Suggéré;Solde;Solde\n2026-12-26;CARTE 24/12/26 SNACK CB*0000;Snack;-20,00;280.00\n';
    const after = importPack(s, { csv, aside: 800 }, new Date(2026, 11, 27)).state;
    expect(after.expenses).toHaveLength(s.expenses.length);
    expect(cashNow(after, new Date(2026, 11, 27))).toBe(1080);
  });
});

describe('dépenses lues sur une capture de la banque', () => {
  // Montants et noms inventés.
  const dec25 = new Date(2026, 11, 25, 12);
  const shot = {
    expenses: [
      { id: 'cap-1', date: '2026-12-24', amount: 11.5, note: 'Boulangerie' },
      { id: 'cap-2', date: '2026-12-24', amount: 7, note: 'Librairie' },
    ],
    balance: { bank: 90, at: '2026-12-25' },
  };
  const start = () => setCash(defaultState(), { bank: 120, aside: 40, at: '2026-12-24' }, dec25);

  it('ajoute ce qui manque et met le solde à jour, sans compter deux fois', () => {
    const s = start();
    s.expenses = [...s.expenses, { id: 'main', itemId: null, amount: 7, note: '', date: '2026-12-24' }];
    const r = importPack(s, shot, dec25);
    expect(r.added).toBe(1);
    expect(r.state.expenses.length).toBe(s.expenses.length + 1);
    expect(cashNow(r.state, dec25)).toBe(130);
    // Collé une deuxième fois après une nouvelle dépense : rien n'est ajouté, l'argent réel ne revient pas en arrière.
    const later = { ...r.state, expenses: [...r.state.expenses, { id: 'n', itemId: null, amount: 5, note: '', date: '2026-12-25' }] };
    const again = importPack(later, shot, dec25);
    expect(again.added).toBe(0);
    expect(cashNow(again.state, dec25)).toBe(125);
  });

  it('le relevé suivant reconnaît ces dépenses', () => {
    const r = importPack(start(), shot, dec25).state;
    const csv = 'Date;Libellé;Montant\n2026-12-26;CARTE 24/12/26 BOULANGERIE;-11,50\n2026-12-26;CARTE 24/12/26 LIBRAIRIE;-7,00\n2026-12-26;CARTE 26/12/26 FLEURS;-3,00\n';
    expect(importPack(r, { csv }, new Date(2026, 11, 27, 12)).state.expenses.length).toBe(r.expenses.length + 1);
  });
});
