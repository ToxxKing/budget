import { describe, it, expect } from 'vitest';
import { monthDays, monthPay, missionPays, salaryChangesFrom, PAY_RULES } from './paie';

const mission = { start: '2026-11-09', end: '2027-01-02', days: [5, 6, 0, 1], off: ['2026-12-25'], extra: [], actual: { '2026-11': { brut: 2667.14, net: 2096.6 } } };

describe('paie d\'intérim', () => {
  it('les règles retrouvent le bulletin de novembre (14 nuits, 3 dimanches)', () => {
    const brut = 14 * (PAY_RULES.perNight + PAY_RULES.assiduite) + 3 * PAY_RULES.sundayExtra;
    expect(Math.abs(brut - 2667.14)).toBeLessThan(1);
    expect(Math.round(2667.14 * PAY_RULES.netRatio)).toBe(2096);
  });

  it('décembre : 15 nuits dont 4 dimanches (le 25 retiré)', () => {
    const p = monthPay(mission, '2026-12');
    expect(p.nights).toBe(15);
    expect(p.sundays).toBe(4);
    expect(p.brut).toBe(2950.37);
    expect(Math.round(p.net)).toBe(2319);
  });

  it('cocher le 25 ajoute une nuit', () => {
    const p = monthPay({ ...mission, off: [] }, '2026-12');
    expect(p.nights).toBe(16);
  });

  it('une nuit hors des jours habituels peut être ajoutée', () => {
    const d = monthDays({ ...mission, extra: ['2026-12-17'] }, '2026-12').find((x) => x.date === '2026-12-17');
    expect(d.worked).toBe(true);
  });

  it('janvier : 2 nuits, puis IFM et congés payés sur la paie de février', () => {
    const pays = missionPays(mission);
    expect(pays.map((p) => p.payKey)).toEqual(['2026-12', '2027-01', '2027-02']);
    expect(pays[0].net).toBe(2096.6); // bulletin réel
    const last = pays[2];
    expect(last.nights).toBe(2);
    const total = 2667.14 + 2950.37 + last.workBrut;
    expect(last.ifm).toBeCloseTo(total * 0.1, 1);
    expect(last.iccp).toBeCloseTo((total + last.ifm) * 0.1, 1);
  });

  it('donne les paies prévues pour le budget, puis zéro après la mission', () => {
    const ch = salaryChangesFrom(mission);
    expect(ch[0]).toEqual({ from: '2026-12', amount: 2097 });
    expect(ch[1]).toEqual({ from: '2027-01', amount: 2319 });
    expect(ch.at(-1)).toEqual({ from: '2027-03', amount: 0 });
  });
});
