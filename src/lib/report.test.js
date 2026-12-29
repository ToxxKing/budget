import { describe, it, expect } from 'vitest';
import { defaultState } from './defaults';
import { buildClosing, leftoverBefore, planMonth, projectsView, spendable, whenCanBuy } from './engine';

const dec31 = new Date(2026, 11, 31, 12);
const jan1 = new Date(2027, 0, 1, 12);
const closed = (s, key) => ({ ...s, months: { ...s.months, [key]: buildClosing(s, key) } });

describe('passage au mois suivant', () => {
  it('le montant disponible ne saute pas le 1er janvier', () => {
    const s = defaultState();
    expect(spendable(s, jan1).amount).toBe(spendable(s, dec31).amount);
    expect(spendable(s, jan1).amount).toBeGreaterThan(0);
  });

  it('clôturer décembre donne le reste réel, sans compter décembre deux fois', () => {
    // Tout est coché : le réel et le prévu de décembre sont les mêmes.
    const s = defaultState();
    for (const it of s.items) if (it.month === '2026-12' && it.cat !== 'shopping') s.paid[`2026-12:${it.id}`] = { at: 'x', amount: it.amount };
    const c = closed(s, '2026-12');
    expect(leftoverBefore(c, '2027-01')).toBe(c.months['2026-12'].saved);
    expect(spendable(c, dec31).amount).toBeCloseTo(spendable(s, dec31).amount);
    expect(spendable(c, jan1).amount).toBeCloseTo(spendable(s, jan1).amount);
  });

  it('les projets et « je peux me l\'acheter ? » comptent aussi ce reste', () => {
    const s = defaultState();
    expect(projectsView(s, jan1).filter((p) => !p.item.maybe).every((p) => p.ok)).toBe(true);
    expect(whenCanBuy(s, 100, jan1).now).toBe(true);
  });

  it('un mois déjà fini reste compté deux mois plus tard', () => {
    const s = defaultState();
    // Une paie de février trop petite pour ses charges : c'est fin février qu'il reste le moins, vu de décembre comme de février.
    s.settings.salaryChanges = [{ from: '2027-01', amount: 2446 }, { from: '2027-02', amount: 1108 }, { from: '2027-03', amount: 0 }];
    // Les 150 € de dépenses perso de janvier n'ont pas été dépensés : ils sont toujours là.
    expect(spendable(s, new Date(2027, 1, 1, 12)).amount).toBeCloseTo(spendable(s, dec31).amount + 150);
  });

  it('sans projet à venir, le calcul ne change pas : seul le reste libre du mois compte', () => {
    const s = defaultState();
    s.items = s.items.filter((i) => i.cat !== 'projet');
    expect(spendable(s, jan1).amount).toBe(planMonth(s, '2027-01').free);
  });

  it('au premier mois suivi, rien n\'est ajouté', () => {
    expect(leftoverBefore(defaultState(), '2026-12')).toBe(0);
  });
});
