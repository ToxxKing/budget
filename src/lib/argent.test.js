import { describe, it, expect } from 'vitest';
import { defaultState } from './defaults';
import { buildClosing, cashNow, currentCapital, lateLines, leftoverBefore, projectsView, setCash, spendDetail, spendable } from './engine';
import { applyImport, addSubscriptions, cashFromStatement, findSubscriptions, proposeRows, statementBalance, suggest } from './bankImport';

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
