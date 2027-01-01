/**
 * Paie d'intérim calculée à partir des nuits travaillées.
 * Règles tirées du bulletin de novembre 2026 (14 nuits, 3 dimanches, 2 667,14 € brut, 2 096,60 € net) :
 *  - par nuit : 8,75 h × 13,50 € + 20 min de pause payée + majoration de nuit 27 % (≈ 7,94 h)
 *    + repos compensateur nuit + heures sup. moyennes = 157,15 € ; prime d'assiduité ≈ 8,04 €.
 *  - nuit de dimanche : +100 % sur 8,75 h = 118,13 € en plus si le samedi du même week-end est travaillé,
 *    sinon +50 % (59,07 €). Samedi : pas de majoration.
 *  - net ≈ 78,6 % du brut.
 *  - fin de mission : IFM = 10 % du brut total de la mission, congés payés = 10 % de (brut + IFM),
 *    versés avec la dernière paie.
 * Jours fériés (nuits du 25/12 et du 01/01) : 3h10 au taux de base sans majoration (20h50–minuit),
 * puis 6h15 avec nuit +27 % et repos compensateur +3 %, + assiduité ≈ 161,75 € brut.
 * Prime PEAK : 500 € brut, versée en janvier ou en février, comptée dans la base IFM/congés payés.
 * Taux de prélèvement à la source (PAS) : retiré du net s'il est renseigné.
 */
import { addMonths, daysInMonth } from './dates';
import { round2 } from './format';

export const PAY_RULES = {
  perNight: 157.15, assiduite: 8.04, sundayExtra: 118.13, sundayAloneRate: 0.5, netRatio: 0.786, ifm: 0.1, iccp: 0.1, pas: 0,
  holidays: ['2026-12-25', '2027-01-01'], holidayNight: 161.75,
};

/** Règles de la mission : celles du bulletin, avec les réglages modifiés dans l'appli. */
export const rulesOf = (mission) => ({ ...PAY_RULES, ...(mission?.rules || {}) });

/** Net versé à partir d'un brut : ratio du bulletin, puis prélèvement à la source. */
export const netOf = (brut, rules) => round2(brut * rules.netRatio * (1 - (rules.pas || 0) / 100));

const pad = (n) => String(n).padStart(2, '0');
const dayKey = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

/** Mois de travail couverts par la mission, du mois de début au mois de fin. */
export function missionMonths(mission) {
  const out = [];
  const last = [mission.end, ...(mission.extra || [])].sort().at(-1).slice(0, 7);
  for (let k = mission.start.slice(0, 7); k <= last; k = addMonths(k, 1)) out.push(k);
  return out;
}

/**
 * Une nuit est prévue si elle commence dans la mission un jour de la semaine habituel (0 = dimanche).
 * La mission finit le matin du dernier jour : la nuit qui commence ce jour-là n'en fait plus partie.
 */
export const isPlannedNight = (mission, date, weekday) => date >= mission.start && date < mission.end && (mission.days || []).includes(weekday);

/**
 * Prolonge la mission : lastNight est la date de sa dernière nuit, qui finit le lendemain matin.
 * flexEnd est la dernière date où une nuit peut être ajoutée à la main.
 * Les nuits retirées à partir de resumeFrom, parce que l'ancienne mission était finie, redeviennent prévues. Une nuit ajoutée à la main
 * qui est maintenant prévue n'est plus « en plus », sinon on ne pourrait plus la retirer. Le reste ne change pas.
 */
export function extendMission(mission, lastNight, resumeFrom = mission.end, flexEnd = lastNight) {
  const [y, m, d] = lastNight.split('-').map(Number);
  const next = new Date(y, m - 1, d + 1);
  const end = dayKey(next.getFullYear(), next.getMonth() + 1, next.getDate());
  if (!(mission.end < end)) return mission;
  const longer = { ...mission, end, flexEnd, off: (mission.off || []).filter((x) => x < resumeFrom) };
  const weekdayOf = (x) => { const [a, b, c] = x.split('-').map(Number); return new Date(a, b - 1, c).getDay(); };
  return { ...longer, extra: (mission.extra || []).filter((x) => !isPlannedNight(longer, x, weekdayOf(x))) };
}

/** Une nuit est travaillée si elle est prévue et pas retirée, ou ajoutée à la main, jusqu'à la fin de la « souplesse » du contrat. */
const isWorkedNight = (mission, date, weekday) => date >= mission.start && date <= (mission.flexEnd || mission.end)
  && ((isPlannedNight(mission, date, weekday) && !(mission.off || []).includes(date)) || (mission.extra || []).includes(date));

/** Le samedi juste avant ce dimanche est-il travaillé ? Il peut être dans le mois d'avant. */
const saturdayWorked = (mission, y, m, d) => {
  const sat = new Date(y, m - 1, d - 1);
  return isWorkedNight(mission, dayKey(sat.getFullYear(), sat.getMonth() + 1, sat.getDate()), 6);
};

/** Jours du mois avec leur état : prévu, travaillé, dimanche, dimanche sans le samedi (majoré à 50 % au lieu de 100 %). */
export function monthDays(mission, key, rules = rulesOf(mission)) {
  const [y, m] = key.split('-').map(Number);
  return Array.from({ length: daysInMonth(key) }, (_, i) => {
    const d = i + 1;
    const date = dayKey(y, m, d);
    const weekday = new Date(y, m - 1, d).getDay();
    const inMission = date >= mission.start && date <= (mission.flexEnd || mission.end);
    const planned = isPlannedNight(mission, date, weekday);
    const worked = isWorkedNight(mission, date, weekday);
    const holiday = (rules.holidays || []).includes(date);
    const sunday = weekday === 0 && !holiday;
    return { date, day: d, weekday, inMission, planned, worked, sunday, sundayAlone: sunday && !saturdayWorked(mission, y, m, d), holiday };
  });
}

/** Brut et net estimés d'un mois de travail (ou les vrais chiffres du bulletin s'ils sont connus). */
export function monthPay(mission, key, rules = rulesOf(mission)) {
  const real = mission.actual?.[key];
  const days = monthDays(mission, key, rules).filter((d) => d.worked);
  const nights = days.length;
  const sundays = days.filter((d) => d.sunday).length;
  const sundaysAlone = days.filter((d) => d.sundayAlone).length;
  const holidays = days.filter((d) => d.holiday).length;
  if (real) return { key, nights: real.nights ?? nights, sundays: real.sundays ?? sundays, sundaysAlone: 0, holidays, brut: real.brut, net: real.net, real: true };
  const brut = round2((nights - holidays) * (rules.perNight + rules.assiduite) + holidays * rules.holidayNight + (sundays - sundaysAlone + sundaysAlone * rules.sundayAloneRate) * rules.sundayExtra);
  return { key, nights, sundays, sundaysAlone, holidays, brut, net: netOf(brut, rules), real: false };
}

/** Prime PEAK : { brut, payKey (mois de versement), count (comptée dans le budget) }. */
export const peakOf = (mission) => (mission?.peak && mission.peak.brut > 0 ? mission.peak : null);

/**
 * Toutes les paies de la mission : chaque mois est versé le mois suivant (vers le 10).
 * La dernière paie ajoute l'indemnité de fin de mission et les congés payés.
 */
export function missionPays(mission, rules = rulesOf(mission)) {
  const months = missionMonths(mission).map((k) => monthPay(mission, k, rules));
  const peak = peakOf(mission);
  const peakCounted = peak && peak.count ? peak.brut : 0;
  // IFM et congés payés portent sur tout le brut de la mission, prime PEAK comprise si elle est comptée.
  const total = months.reduce((a, x) => a + x.brut, 0) + peakCounted;
  const ifm = round2(total * rules.ifm);
  const iccp = round2((total + ifm) * rules.iccp);
  return months.map((m, i) => {
    const last = i === months.length - 1;
    const payKey = addMonths(m.key, 1);
    const extra = last ? ifm + iccp : 0;
    const brut = round2(m.brut + extra);
    const base = m.real ? round2(m.net + netOf(extra, rules)) : netOf(brut, rules);
    const peakHere = peak && peak.payKey === payKey ? { brut: peak.brut, net: netOf(peak.brut, rules), count: !!peak.count } : null;
    const net = round2(base + (peakHere && peakHere.count ? peakHere.net : 0));
    return { ...m, payKey, brut, net, last, ifm: last ? ifm : 0, iccp: last ? iccp : 0, workBrut: m.brut, peak: peakHere };
  });
}

/** Paies prévues à mettre dans le budget : { from: mois de versement, amount: net arrondi }. */
export function salaryChangesFrom(mission, rules = rulesOf(mission)) {
  const pays = missionPays(mission, rules);
  const out = pays.map((p) => ({ from: p.payKey, amount: Math.round(p.net) }));
  // Après la dernière paie : plus de salaire prévu tant qu'aucune nouvelle mission n'est saisie.
  const after = addMonths(pays.at(-1).payKey, 1);
  out.push({ from: after, amount: 0 });
  return out;
}

/**
 * Paies du budget après un changement de mission : celles de la mission,
 * plus celles saisies à la main (manual) pour des mois que la mission ne paie pas.
 */
export function mergePays(current, mission) {
  const manual = (current || []).filter((c) => c.manual);
  const months = new Set(manual.map((c) => c.from));
  return [...salaryChangesFrom(mission).filter((c) => !months.has(c.from)), ...manual].sort((a, b) => a.from.localeCompare(b.from));
}

/** Paie saisie à la main : change la paie de base si aucune paie prévue ne la remplace, sinon vaut à partir de ce mois. */
export function setSalaryAt(settings, key, amount) {
  if (key === settings.startMonth && !(settings.salaryChanges || []).some((c) => c.from <= key)) return { ...settings, salary: amount };
  const others = (settings.salaryChanges || []).filter((c) => c.from !== key);
  return { ...settings, salaryChanges: [...others, { from: key, amount, manual: true }].sort((a, b) => a.from.localeCompare(b.from)) };
}
