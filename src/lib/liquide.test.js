import { describe, expect, it } from 'vitest';
import { applyPlan, packProblem } from './plan';
import { addShot, cashFromStatement, importPack, proposeRows } from './bankImport';
import { bankNow, cashNow, livingMoney, setCash, spendable, walletNow } from './engine';
import { defaultState } from './defaults';

// Montants inventés.
const now = new Date(2027, 0, 3, 12);
const start = (cash) => { const s = defaultState(); s.settings.liveUntil = '2027-01-10'; return setCash(s, { at: '2027-01-03', ...cash }, now); };
const spend = (s, e) => ({ ...s, expenses: [...s.expenses, { itemId: null, note: '', date: '2027-01-03', ...e }] });
const money = (s) => [bankNow(s, now), walletNow(s), s.cash.aside];

describe('argent liquide à dépenser', () => {
  it('sans liquide donné, rien ne change', () => {
    const s = start({ bank: 80, aside: 300 });
    expect(money(s)).toEqual([80, 0, 300]);
    expect(livingMoney(s, now)).toBe(80);
  });

  it('un ancien état, sans liquide, garde ses montants', () => {
    const s = start({ bank: 80, aside: 300 });
    const { walletIn, ...cash } = s.cash;
    expect(money({ ...s, cash })).toEqual([80, 0, 300]);
  });

  it('compte pour vivre jusqu\'à la paie, pas dans ce qui reste en fin de mois', () => {
    const before = start({ bank: 80, aside: 300 });
    const after = start({ bank: 80, aside: 270, wallet: 30 });
    expect(cashNow(after, now)).toBe(cashNow(before, now));
    expect(livingMoney(after, now)).toBe(110);
    expect(spendable(after, now).amount).toBe(spendable(before, now).amount - 30);
  });

  it('une dépense en liquide baisse le liquide, une autre le compte ; la modifier ou la supprimer suit', () => {
    const s = start({ bank: 80, aside: 270, wallet: 30 });
    const a = spend(spend(s, { id: 'a', amount: 12, cash: true }), { id: 'b', amount: 5 });
    expect(money(a)).toEqual([75, 18, 270]);
    const card = { ...a, expenses: a.expenses.map((e) => (e.id === 'a' ? { ...e, cash: undefined } : e)) };
    expect(money(card)).toEqual([63, 30, 270]);
    expect(money({ ...a, expenses: a.expenses.filter((e) => e.id !== 'a') })).toEqual([75, 30, 270]);
    expect(money(setCash(a, { bank: 60, aside: 270, at: '2027-01-03' }, now))).toEqual([60, 18, 270]);
  });

  it('un relevé ne prend pas une dépense en liquide pour une opération de la banque', () => {
    const s = spend(start({ bank: 80, aside: 270, wallet: 30 }), { id: 'a', amount: 12, cash: true });
    expect(money(cashFromStatement(s, { amount: 64, date: '2027-01-04' }, 270, now))).toEqual([64, 18, 270]);
    const tx = { id: 't', date: '2027-01-04', amount: 12, credit: false, label: 'CARTE BOUTIQUE', name: 'Boutique' };
    expect(JSON.stringify(proposeRows(s, [tx]))).not.toContain('"expenseId":"a"');
  });

  it('un texte déplace le liquide hors de l\'argent de côté, une seule fois, avant ou après un texte du même jour', () => {
    const plan = { at: '2027-01-03', rev: '2027-01-03T12:00', cash: { bank: 65, aside: 250, wallet: 20 }, aside: 250, wallet: 20 };
    const pack = { format: 5, plan, balance: { bank: 65, at: '2027-01-03' }, expenses: [{ id: 'x1', date: '2027-01-03', amount: 15, note: 'Essence' }, { id: 'x2', date: '2027-01-03', amount: 9, note: 'Fleurs', cash: true }] };
    const morning = applyPlan(start({ bank: 80, aside: 279 }), { at: '2027-01-03', rev: '2027-01-03T08:00' }, now);
    const noon = importPack(morning, { plan: { at: '2027-01-03', rev: '2027-01-03T11:00', aside: 270 }, balance: pack.balance, expenses: pack.expenses.map(({ cash, ...e }) => e) }, now).state;
    expect(money(noon)).toEqual([65, 0, 270]);
    for (const s of [defaultState(), morning, noon]) {
      expect(packProblem(s, pack)).toBe(null);
      const r = importPack(s, pack, now).state;
      expect(money(r)).toEqual([65, 20, 250]);
      expect(r.expenses.find((e) => e.id === 'x2').cash).toBe(true);
      const later = spend(r, { id: 'z', amount: 4, cash: true });
      expect(money(importPack(later, pack, now).state)).toEqual([65, 16, 250]);
    }
  });

  it('une capture ne change pas le liquide', () => {
    const s = start({ bank: 80, aside: 270, wallet: 30 });
    const r = addShot(s, { expenses: [{ id: 'y', date: '2027-01-03', amount: 7, note: 'Café' }], balance: { bank: 73, at: '2027-01-03' } }, now).state;
    expect(money(r)).toEqual([73, 30, 270]);
  });
});
