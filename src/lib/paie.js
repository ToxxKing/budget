/**
 * Paie d'intérim calculée à partir des nuits travaillées.
 * Règles tirées du bulletin de novembre 2026 (14 nuits, 3 dimanches, 2 667,14 € brut, 2 096,60 € net) :
 *  - par nuit : 8,75 h × 13,50 € + 20 min de pause payée + majoration de nuit 27 % (≈ 7,94 h)
 *    + repos compensateur nuit + heures sup. moyennes = 157,15 € ; prime d'assiduité ≈ 8,04 €.
 *  - nuit de dimanche : +100 % sur 8,75 h = 118,13 € en plus.
 *  - net ≈ 78,6 % du brut.
 *  - fin de mission : IFM = 10 % du brut total de la mission, congés payés = 10 % de (brut + IFM),
 *    versés avec la dernière paie.
 */
import { addMonths, daysInMonth } from './dates';
import { round2 } from './format';

export const PAY_RULES = { perNight: 157.15, assiduite: 8.04, sundayExtra: 118.13, netRatio: 0.786, ifm: 0.1, iccp: 0.1 };

const pad = (n) => String(n).padStart(2, '0');
const dayKey = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

/** Mois de travail couverts par la mission, du mois de début au mois de fin. */
export function missionMonths(mission) {
  const out = [];
  const last = [mission.end, ...(mission.extra || [])].sort().at(-1).slice(0, 7);
  for (let k = mission.start.slice(0, 7); k <= last; k = addMonths(k, 1)) out.push(k);
  return out;
}

/** Une nuit est prévue si elle tombe dans la mission un jour de la semaine habituel (0 = dimanche). */
export const isPlannedNight = (mission, date, weekday) => date >= mission.start && date <= mission.end && (mission.days || []).includes(weekday);

/** Jours du mois avec leur état : prévu, travaillé (prévu non retiré, ou ajouté), dimanche. */
export function monthDays(mission, key) {
  const [y, m] = key.split('-').map(Number);
  const off = new Set(mission.off || []);
  const extra = new Set(mission.extra || []);
  return Array.from({ length: daysInMonth(key) }, (_, i) => {
    const d = i + 1;
    const date = dayKey(y, m, d);
    const weekday = new Date(y, m - 1, d).getDay();
    // Jusqu'à la fin de la « souplesse » du contrat, on peut ajouter des nuits au-delà du terme prévu.
    const inMission = date >= mission.start && date <= (mission.flexEnd || mission.end);
    const planned = isPlannedNight(mission, date, weekday);
    const worked = inMission && ((planned && !off.has(date)) || extra.has(date));
    return { date, day: d, weekday, inMission, planned, worked, sunday: weekday === 0 };
  });
}

/** Brut et net estimés d'un mois de travail (ou les vrais chiffres du bulletin s'ils sont connus). */
export function monthPay(mission, key, rules = PAY_RULES) {
  const real = mission.actual?.[key];
  const days = monthDays(mission, key).filter((d) => d.worked);
  const nights = days.length;
  const sundays = days.filter((d) => d.sunday).length;
  if (real) return { key, nights: real.nights ?? nights, sundays: real.sundays ?? sundays, brut: real.brut, net: real.net, real: true };
  const brut = round2(nights * (rules.perNight + rules.assiduite) + sundays * rules.sundayExtra);
  return { key, nights, sundays, brut, net: round2(brut * rules.netRatio), real: false };
}

/**
 * Toutes les paies de la mission : chaque mois est versé le mois suivant (vers le 10).
 * La dernière paie ajoute l'indemnité de fin de mission et les congés payés.
 */
export function missionPays(mission, rules = PAY_RULES) {
  const months = missionMonths(mission).map((k) => monthPay(mission, k, rules));
  const total = months.reduce((a, x) => a + x.brut, 0);
  const ifm = round2(total * rules.ifm);
  const iccp = round2((total + ifm) * rules.iccp);
  return months.map((m, i) => {
    const last = i === months.length - 1;
    const brut = last ? round2(m.brut + ifm + iccp) : m.brut;
    const net = m.real && !last ? m.net : round2(brut * rules.netRatio);
    return { ...m, payKey: addMonths(m.key, 1), brut, net, last, ifm: last ? ifm : 0, iccp: last ? iccp : 0, workBrut: m.brut };
  });
}

/** Paies prévues à mettre dans le budget : { from: mois de versement, amount: net arrondi }. */
export function salaryChangesFrom(mission, rules = PAY_RULES) {
  const pays = missionPays(mission, rules);
  const out = pays.map((p) => ({ from: p.payKey, amount: Math.round(p.net) }));
  // Après la dernière paie : plus de salaire prévu tant qu'aucune nouvelle mission n'est saisie.
  const after = addMonths(pays.at(-1).payKey, 1);
  out.push({ from: after, amount: 0 });
  return out;
}
