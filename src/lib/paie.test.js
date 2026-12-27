import { describe, it, expect } from 'vitest';
import { monthDays, monthPay, missionPays, salaryChangesFrom, PAY_RULES } from './paie';
import { realMission } from './defaults';

const mission = realMission();
const withPeak = (payKey = '2027-01') => ({ ...mission, peak: { brut: 500, payKey, count: true } });

describe('paie d\'intérim', () => {
  it('les règles retrouvent le bulletin de novembre (14 nuits, 3 dimanches)', () => {
    const brut = 14 * (PAY_RULES.perNight + PAY_RULES.assiduite) + 3 * PAY_RULES.sundayExtra;
    expect(Math.abs(brut - 2667.14)).toBeLessThan(1);
    expect(Math.round(2667.14 * PAY_RULES.netRatio)).toBe(2096);
  });

  it('la nuit fériée : 3h10 au taux de base, 6h15 avec nuit et repos compensateur, + assiduité', () => {
    const calc = (19 / 6) * 13.5 + 6.25 * 13.5 * 1.3 + 9.3;
    expect(Math.abs(calc - PAY_RULES.holidayNight)).toBeLessThan(0.1);
  });

  it('décembre : 16 nuits du 4 au 28, dont le 25 (férié) et 4 dimanches', () => {
    const p = monthPay(mission, '2026-12');
    expect(p.nights).toBe(16);
    expect(p.sundays).toBe(4);
    expect(p.holidays).toBe(1);
    expect(p.brut).toBe(3112.12); // 15 × 165,19 + 161,75 + 4 × 118,13
    expect(Math.round(p.net)).toBe(2446); // dans la fourchette 2 380 – 2 480
  });

  it('janvier : seulement la nuit du 1er au 2 (fériée), la mission finit le 2 au matin', () => {
    const p = monthPay(mission, '2027-01');
    expect(p.nights).toBe(1);
    expect(p.brut).toBe(161.75);
  });

  it('dimanche : +100 % si le samedi du même week-end est travaillé, sinon +50 %', () => {
    const full = monthPay(mission, '2026-12');
    expect(full.sundaysAlone).toBe(0);
    const noSat = monthPay({ ...mission, off: ['2026-12-05'] }, '2026-12'); // samedi 5 retiré, dimanche 6 gardé
    expect([noSat.sundays, noSat.sundaysAlone]).toEqual([4, 1]);
    expect(full.brut - noSat.brut).toBeCloseTo(165.19 + 118.13 / 2, 1);
    // Samedi et dimanche retirés : pas de majoration du tout. Vendredi retiré : rien ne change pour le dimanche.
    expect(monthPay({ ...mission, off: ['2026-12-05', '2026-12-06'] }, '2026-12').sundaysAlone).toBe(0);
    expect(monthPay({ ...mission, off: ['2026-12-04'] }, '2026-12').sundaysAlone).toBe(0);
    // Un samedi ajouté à la main compte comme travaillé.
    const sun = { ...mission, days: [0] };
    expect(monthPay(sun, '2026-12').sundaysAlone).toBe(4);
    expect(monthPay({ ...sun, extra: ['2026-12-05'] }, '2026-12').sundaysAlone).toBe(3);
  });

  it('dimanche 1er du mois : le samedi est dans le mois d\'avant', () => {
    const m = { start: '2026-10-30', end: '2026-11-10', days: [6, 0], off: [], extra: [] };
    expect(monthPay(m, '2026-11').sundaysAlone).toBe(0);
    expect(monthPay({ ...m, off: ['2026-10-31'] }, '2026-11').sundaysAlone).toBe(1);
  });

  it('retirer une nuit ou en ajouter une hors des jours habituels', () => {
    expect(monthPay({ ...mission, off: ['2026-12-25'] }, '2026-12').nights).toBe(15);
    const d = monthDays({ ...mission, extra: ['2026-12-17'] }, '2026-12').find((x) => x.date === '2026-12-17');
    expect(d.worked).toBe(true);
  });

  it('février : IFM et congés payés sur tout le brut de la mission', () => {
    const last = missionPays(mission)[2];
    const total = 2667.14 + 3112.12 + 161.75;
    expect(last.ifm).toBeCloseTo(total * 0.1, 1);
    expect(last.iccp).toBeCloseTo((total + last.ifm) * 0.1, 1);
    expect(Math.round(last.net)).toBe(1108);
  });

  it('la prime PEAK comptée : +393 € net en janvier et elle entre dans l\'IFM et les congés payés', () => {
    const pays = missionPays(withPeak());
    expect(Math.round(pays[1].net)).toBe(2839);
    expect(Math.round(pays[2].net)).toBe(1190);
    const feb = missionPays(withPeak('2027-02'));
    expect(Math.round(feb[1].net)).toBe(2446);
    expect(Math.round(feb[2].net)).toBe(1583);
  });

  it('la prime PEAK non comptée est affichée mais pas dans le net', () => {
    const p = missionPays(mission)[1];
    expect(p.peak).toEqual({ brut: 500, net: 393, count: false });
    expect(Math.round(p.net)).toBe(2446);
  });

  it('le prélèvement à la source se retire du net prévu', () => {
    const p = monthPay({ ...mission, rules: { pas: 2 } }, '2026-12');
    expect(Math.round(p.net)).toBe(Math.round(3112.12 * 0.786 * 0.98));
  });

  it('le vrai bulletin de décembre remplace l\'estimation', () => {
    const m = { ...mission, actual: { ...mission.actual, '2026-12': { brut: 3080, net: 2421.5 } } };
    expect(missionPays(m)[1].net).toBe(2421.5);
  });

  it('donne les paies prévues pour le budget, puis zéro après la mission', () => {
    const ch = salaryChangesFrom(mission);
    expect(ch).toEqual([{ from: '2026-12', amount: 2097 }, { from: '2027-01', amount: 2446 }, { from: '2027-02', amount: 1108 }, { from: '2027-03', amount: 0 }]);
  });
});
