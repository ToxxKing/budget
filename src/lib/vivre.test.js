import { describe, it, expect } from 'vitest';
import { defaultState, migrate } from './defaults';
import { cashNow, livingMoney, projectsView, setCash, spendDetail, spendable } from './engine';
import { weekView } from './plan';

const at = (m, d) => new Date(2027, m - 1, d, 12);
const dec30 = new Date(2026, 11, 30, 12);
const spend = (s, date, amount) => ({ ...s, expenses: [...s.expenses, { id: `${date}-${amount}`, itemId: 'perso', amount, note: '', date }] });

// Montants inventés : 100 € sur le compte pour vivre jusqu'à la paie, 700 € de côté.
const start = () => {
  const s = defaultState();
  const items = s.items.map((i) => (i.id === 'site-1' ? { ...i, amount: 0 } : i));
  return { ...setCash({ ...s, items }, { bank: 100, aside: 700, at: '2026-12-30' }, dec30), weekly: { from: '2026-12-21', amount: 60, until: '2027-02-28' } };
};
const live = () => { const s = start(); return { ...s, settings: { ...s.settings, liveUntil: '2027-01-10' } }; };

describe('argent du compte gardé pour vivre jusqu\'à la paie', () => {
  it('ne compte plus dans ce qui reste, et le détail tombe juste', () => {
    expect(livingMoney(start(), dec30)).toBe(null);
    expect(livingMoney(live(), dec30)).toBe(100);
    expect(spendable(live(), dec30).amount).toBeCloseTo(spendable(start(), dec30).amount - 100, 2);
    const d = spendDetail(live(), dec30);
    expect(d.living).toBe(100);
    expect(d.have + d.income - d.living - d.bills - d.projects).toBeCloseTo(d.amount, 2);
  });

  it('ce qui reste ne bouge pas quand on vit avec, en décembre puis en janvier', () => {
    const before = spendable(live(), dec30).amount;
    const a = spend(live(), '2026-12-31', 30);
    expect(livingMoney(a, at(1, 1))).toBe(70);
    const b = spend(a, '2027-01-05', 50);
    expect(livingMoney(b, at(1, 5))).toBe(20);
    expect(spendable(b, at(1, 5)).amount).toBeCloseTo(before, 2);
    const d = spendDetail(b, at(1, 5));
    expect(d.have + d.income - d.living - d.bills - d.projects).toBeCloseTo(d.amount, 2);
  });

  it('après la paie, seul ce qui n\'a pas été dépensé revient, et la semaine repart de zéro', () => {
    const before = spendable(live(), dec30).amount;
    const s = spend(spend(live(), '2026-12-31', 30), '2027-01-05', 50);
    expect(livingMoney(s, at(1, 10))).toBe(null);
    expect(spendable(s, at(1, 10)).amount).toBeCloseTo(before + 20, 2);
    expect(weekView(s, at(1, 5))).toBe(null);
    expect(weekView(s, at(1, 10))).toEqual({ amount: 60, spent: 0, left: 60 });
    expect(weekView(spend(s, '2027-01-12', 15), at(1, 12)).left).toBe(45);
  });

  it('compte dépassé : le manque est pris sur ce qui reste', () => {
    const s = spend(live(), '2027-01-05', 130);
    expect(livingMoney(s, at(1, 5))).toBe(-30);
    expect(spendable(s, at(1, 5)).amount).toBeCloseTo(spendable(live(), dec30).amount - 30, 2);
  });

  it('les projets ne comptent pas sur cet argent', () => {
    const funded = (s) => projectsView(s, dec30).find((p) => p.item.id === 'scooter').funded;
    expect(funded(live())).toBeCloseTo(funded(start()) - 100, 2);
  });

  it('s\'active tout seul sur l\'iPhone, sans toucher au reste', () => {
    const old = { ...start(), version: 6 };
    const s = migrate(old);
    expect(s.settings.liveUntil).toBe('2027-01-10');
    expect([s.items, s.expenses, s.cash, s.weekly]).toEqual([old.items, old.expenses, old.cash, old.weekly]);
    expect(cashNow(s, dec30)).toBe(800);
    expect(migrate(s)).toEqual(s);
  });
});
