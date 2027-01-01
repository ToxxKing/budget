/**
 * Import d'un relevé bancaire téléchargé depuis l'espace client de la banque (CSV ou OFX).
 * Tout se passe sur l'appareil : le fichier n'est envoyé nulle part.
 *
 *  - parseStatement(text)        → opérations { id, date 'YYYY-MM-DD', amount (> 0), credit, label }
 *  - suggest(state, tx, now)     → cible proposée : { target, why }
 *  - proposeRows(state, txs)     → une proposition par opération, avec celles déjà comptées dans l'appli mises de côté
 *  - statementBalance(text)      → solde du compte à la fin du relevé, s'il est donné
 *  - findSubscriptions(state, txs) → abonnements vus dans le relevé et absents du budget
 *  - applyImport(state, rows)    → nouvel état (dépenses, échéances cochées, règles apprises)
 *
 * Cibles possibles : 'ignore', 'autre' (hors budget), ou l'id d'une ligne du budget.
 *  - enveloppe (vie, shopping)              → une dépense dans l'enveloppe
 *  - charge fixe, dette, épargne, revenu    → la ligne est cochée « payée » / « reçue » au montant réel
 */
import { REAL_STATEMENT } from './defaults';
import { applyPlan } from './plan';
import { asideGuess, bankNow, expenseTarget, isEnvelope, itemApplies, lateLines, paidKey, setCash, walletNow, withWallet } from './engine';
import { addMonths, daysInMonth } from './dates';
import { uid } from './format';

/* ---------- Lecture du fichier ---------- */

/** Les banques françaises exportent souvent en Windows-1252 : on essaie l'UTF-8 strict, sinon on retombe dessus. */
export function decodeBytes(buf) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch (e) {
    return new TextDecoder('windows-1252').decode(buf);
  }
}

/** "−1 234,56 €", "1.234,56", "-12.50", "(12,50)" → nombre signé. NaN si illisible. */
export function parseMoney(raw) {
  let s = String(raw ?? '').trim();
  if (!s) return NaN;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  s = s.replace(/[€\s\u00a0\u202f]|EUR/gi, '').replace(/[\u2212\u2013]/g, '-');
  if (s.endsWith('-')) { neg = true; s = s.slice(0, -1); }
  if (s.startsWith('+')) s = s.slice(1);
  if (s.startsWith('-')) { neg = !neg; s = s.slice(1); }
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.');
  else if (lastDot > lastComma && lastComma >= 0) s = s.replace(/,/g, '');
  if (!/^\d+(\.\d+)?$/.test(s)) return NaN;
  const v = Math.round(parseFloat(s) * 100) / 100;
  return neg ? -v : v;
}

const pad = (n) => String(n).padStart(2, '0');

/** "31/12/2026", "31-12-26", "2026-12-31", "20261231" → "2026-12-31". null si ce n'est pas une date. */
export function parseDate(raw) {
  const s = String(raw ?? '').trim();
  let m = s.match(/^(\d{4})-?(\d{2})-?(\d{2})/);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) {
    let y = +m[3];
    if (y < 100) y += 2000;
    return valid(y, +m[2], +m[1]);
  }
  return null;
}
function valid(y, mo, d) {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1990 || y > 2100) return null;
  return `${y}-${pad(mo)}-${pad(d)}`;
}

/** Découpe une ligne CSV en respectant les guillemets. */
function splitCSVLine(line, sep) {
  const out = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === sep) { out.push(cur.trim()); cur = ''; }
    else cur += c;
  }
  out.push(cur.trim());
  return out;
}

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Libellé simplifié : minuscules sans accents, ponctuation remplacée par des espaces (« & » gardé pour H&M). */
const clean = (s) => norm(s).replace(/[^a-z0-9& ]/g, ' ').replace(/\s+/g, ' ').trim();

function findCol(header, patterns, exclude = []) {
  for (const p of patterns) {
    const i = header.findIndex((h, j) => !exclude.includes(j) && p.test(h));
    if (i >= 0) return i;
  }
  return -1;
}

export function parseCSV(text) {
  const lines = text.replace(/^\ufeff/, '').split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  const sample = lines.slice(0, 30).join('\n');
  const sep = [';', '\t', ','].map((c) => [c, sample.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = lines.map((l) => splitCSVLine(l, sep));

  // Ligne d'en-tête : la première qui contient « date » et (« montant » ou « débit » ou « crédit »).
  // BoursoBank nomme « Solde » à la fois la colonne du montant et celle du solde du compte.
  const soldes = (n) => n.flatMap((h, i) => (/^solde$/.test(h) ? [i] : []));
  const hi = rows.findIndex((r) => { const n = r.map(norm); return n.some((h) => /date/.test(h)) && (n.some((h) => /montant|amount|debit|credit/.test(h)) || soldes(n).length > 1); });
  let cDate, cLabel, cAmount, cDebit, cCredit, cLabel2 = -1, cName = -1, cBalance = -1;
  let body;
  if (hi >= 0) {
    const h = rows[hi].map(norm);
    cDate = findCol(h, [/date (d')?op/, /^date$/, /date/]);
    cAmount = findCol(h, [/montant|amount|somme/]);
    cDebit = findCol(h, [/debit/]);
    cCredit = findCol(h, [/credit/]);
    if (cAmount < 0 && cDebit < 0 && cCredit < 0) {
      // Le montant est la colonne « Solde » qui contient des dépenses (valeurs négatives), sinon la première.
      const cols = soldes(h);
      cAmount = cols.find((c) => rows.slice(hi + 1).some((r) => parseMoney(r[c]) < 0)) ?? cols[0];
      cBalance = cols.find((c) => c !== cAmount) ?? -1;
    }
    cName = findCol(h, [/libelle suggere|supplierfound/]);
    const account = h.findIndex((x) => /libelle (du )?compte/.test(x));
    cLabel = findCol(h, [/libelle|description|intitule|wording|label|beneficiaire|tiers/], [cName, account]);
    if (cLabel >= 0) cLabel2 = findCol(h, [/libelle|detail|memo|complement|information|nature|type/], [cLabel, cDate, cAmount, cDebit, cCredit, cName, account]);
    body = rows.slice(hi + 1);
  } else {
    // Sans en-tête : 1re colonne qui ressemble à une date, dernière colonne numérique, plus longue colonne de texte.
    body = rows;
    const first = rows.find((r) => r.some((c) => parseDate(c)));
    if (!first) return [];
    cDate = first.findIndex((c) => parseDate(c));
    const nums = first.map((c, i) => (i !== cDate && !Number.isNaN(parseMoney(c)) ? i : -1)).filter((i) => i >= 0);
    cAmount = nums.at(-1) ?? -1;
    cDebit = -1; cCredit = -1;
    cLabel = first.reduce((best, c, i) => (i !== cDate && i !== cAmount && c.length > (first[best]?.length ?? -1) ? i : best), -1);
  }
  if (cDate < 0 || (cAmount < 0 && cDebit < 0 && cCredit < 0)) return [];

  const out = [];
  for (const r of body) {
    const date = parseDate(r[cDate]);
    if (!date) continue;
    let v;
    if (cAmount >= 0 && !Number.isNaN(parseMoney(r[cAmount]))) v = parseMoney(r[cAmount]);
    else {
      const d = cDebit >= 0 ? parseMoney(r[cDebit]) : NaN;
      const c = cCredit >= 0 ? parseMoney(r[cCredit]) : NaN;
      if (!Number.isNaN(d) && d !== 0) v = -Math.abs(d);
      else if (!Number.isNaN(c) && c !== 0) v = Math.abs(c);
    }
    if (v == null || Number.isNaN(v) || v === 0) continue;
    const label = [r[cLabel], cLabel2 >= 0 ? r[cLabel2] : ''].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim() || 'Opération';
    const name = cName >= 0 && r[cName] ? prettyLabel(r[cName]) : '';
    out.push({ date, value: v, label, ...(name ? { name } : {}), ...(cBalance >= 0 ? { balance: parseMoney(r[cBalance]) } : {}) });
  }
  return out;
}

export function parseOFX(text) {
  const out = [];
  const blocks = text.split(/<STMTTRN>/i).slice(1);
  const tag = (b, t) => { const m = b.match(new RegExp(`<${t}>([^<\\r\\n]*)`, 'i')); return m ? m[1].trim() : ''; };
  for (const b of blocks) {
    const date = parseDate(tag(b, 'DTPOSTED').slice(0, 8));
    const v = parseMoney(tag(b, 'TRNAMT'));
    if (!date || Number.isNaN(v) || v === 0) continue;
    const name = tag(b, 'NAME');
    const memo = tag(b, 'MEMO');
    const label = [name, memo && memo !== name ? memo : ''].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim() || 'Opération';
    out.push({ date, value: v, label, fitid: tag(b, 'FITID') });
  }
  return out;
}

/** Solde du compte à la date de la dernière opération : { amount, date }, ou null si le relevé ne le donne pas. */
export function statementBalance(text) {
  if (/<OFX>|<STMTTRN>/i.test(text)) {
    const b = text.split(/<LEDGERBAL>/i)[1] || '';
    const amount = parseMoney(b.match(/<BALAMT>([^<\r\n]*)/i)?.[1]);
    const date = parseDate(b.match(/<DTASOF>(\d{8})/i)?.[1]);
    return Number.isNaN(amount) || !date ? null : { amount, date };
  }
  const last = parseCSV(text).filter((t) => Number.isFinite(t.balance)).sort((a, b) => b.date.localeCompare(a.date))[0];
  return last ? { amount: last.balance, date: last.date } : null;
}

/** Identifiant stable d'une opération, pour ne jamais l'importer deux fois. */
function hash(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/** Lit un relevé CSV ou OFX/QFX et renvoie les opérations, les plus anciennes d'abord. */
export function parseStatement(text) {
  const isOFX = /<OFX>|<STMTTRN>/i.test(text);
  const raw = isOFX ? parseOFX(text) : parseCSV(text);
  const seen = new Map();
  return raw
    .map((t) => {
      const base = `${t.date}|${t.value}|${norm(t.label)}`;
      const n = (seen.get(base) || 0) + 1; // deux cafés identiques le même jour restent deux opérations
      seen.set(base, n);
      return {
        id: t.fitid ? `ofx:${t.fitid}` : `csv:${hash(base)}:${n}`,
        date: t.date,
        amount: Math.abs(t.value),
        credit: t.value > 0,
        label: t.label,
        ...(t.name ? { name: t.name } : {}),
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Libellé lisible pour la note de la dépense : « CB CARREFOUR CITY 02/12 » → « Carrefour City ». */
export function prettyLabel(label) {
  const s = String(label ?? '')
    .replace(/^\s*(paiement par carte|paiement cb|carte|cb|tdf emis via cb|prlv sepa|prlv|prelevement|vir sepa|vir inst|vir|virement( sepa)?( recu| emis)?( de)?)\b\s*/i, '')
    .replace(/\b\d{2}[/.]\d{2}([/.]\d{2,4})?\b/g, ' ')
    .replace(/\bcb\s*\*\s*\d+/gi, ' ')
    .replace(/\b(x\d{3,}|\d{5,})\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return String(label ?? '').trim();
  return s.toLowerCase().replace(/(^|[\s&'-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).slice(0, 60);
}

/* ---------- Catégorisation ---------- */

// Préfixes que les banques ajoutent devant le nom du commerçant.
const NOISE = /\b(paiement|carte|cb|par|prlv|prelevement|sepa|vir|virement|inst|instantane|recu|emis|de|du|des|la|le|les|retrait|dab|achat|facture|fact|ref|mandat|ech|echeance|x\d+|\d+)\b/g;

/** Mot-clé d'une opération : les deux premiers mots utiles du libellé, ex. « carrefour city ». */
export function keywordOf(label) {
  const words = clean(norm(label).replace(/\d{2}[/.]\d{2}([/.]\d{2,4})?/g, ' '))
    .replace(NOISE, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  return words.slice(0, 2).join(' ');
}

const BUILTIN = [
  { kind: 'courses', words: ['carrefour', 'lidl', 'auchan', 'leclerc', 'intermarche', 'monoprix', 'franprix', 'casino', 'picard', 'aldi', 'super u', 'hyper u', 'biocoop', 'g20', 'naturalia', 'netto', 'grand frais', 'leader price', 'match', 'cora'] },
  { kind: 'sorties', words: ['restaurant', 'resto', 'mcdo', 'mcdonald', 'burger king', 'kfc', 'uber eats', 'ubereats', 'deliveroo', 'just eat', 'starbucks', 'brasserie', 'sushi', 'pizza', 'boulangerie', 'bar ', 'cafe', 'kebab', 'o tacos', 'cinema', 'pathe', 'gaumont', 'fnac spectacles', 'ticketmaster'] },
  { kind: 'shopping', words: ['zara', 'h&m', 'h & m', 'uniqlo', 'primark', 'decathlon', 'amazon', 'zalando', 'shein', 'kiabi', 'nike', 'adidas', 'fnac', 'sephora', 'jd sports', 'courir', 'celio', 'jules', 'bershka', 'pull&bear', 'vinted'] },
];

function builtinEnvelope(state, label, key) {
  const l = ` ${norm(label)} `;
  // Seulement les lignes mensuelles du mois : une dépense rattachée à une autre sortirait du calcul (ou viderait un cadeau prévu).
  const envs = state.items.filter((i) => isEnvelope(i) && i.rec === 'mensuel' && itemApplies(i, key));
  for (const g of BUILTIN) {
    if (!g.words.some((w) => l.includes(w))) continue;
    if (g.kind === 'shopping') return envs.find((e) => e.cat === 'shopping');
    const vie = envs.filter((e) => e.cat === 'vie');
    const byName = vie.find((e) => norm(e.name).includes(g.kind === 'courses' ? 'course' : 'sortie'));
    return byName || vie[0];
  }
  return null;
}

/** Mots significatifs du nom d'une ligne du budget (« Bouygues Telecom » → bouygues, telecom). */
const STOP = new Set(['participation', 'remboursement', 'regularisation', 'retard', 'virement', 'abonnement', 'illimite', 'tranche', 'site', 'internet', 'courses', 'repas', 'exterieurs', 'sorties', 'restaurants', 'shopping', 'vetements', 'epargne']);
const nameWords = (name) => clean(name).split(' ').filter((w) => w.length >= 3 && !STOP.has(w));

/** Libellé de la banque, complété par le nom du commerçant quand le relevé le donne. */
const fullLabel = (tx) => [tx.label, tx.name].filter(Boolean).join(' ');

/** Lignes du budget qui peuvent recevoir une opération de ce mois-ci, selon son sens. */
export function targetsFor(state, tx) {
  const key = tx.date.slice(0, 7);
  if (tx.credit) return state.items.filter((i) => i.cat === 'revenu' && itemApplies(i, key));
  const late = lateLines(state, key).map((x) => x.it).filter((i) => i.cat !== 'revenu' && i.rec === 'ponctuel');
  return [...state.items.filter((i) => i.cat !== 'revenu' && itemApplies(i, key)), ...late];
}

/** Mois réglé par une opération : le sien, ou celui d'une ligne ponctuelle restée impayée. */
const dueMonth = (it, tx) => (it.rec === 'ponctuel' ? it.month : tx.date.slice(0, 7));

/**
 * Cible proposée pour une opération :
 *  1. une règle apprise lors d'un import précédent,
 *  2. le nom d'une ligne du budget présent dans le libellé (« PRLV CANAL+ » → Canal+),
 *  3. une enseigne connue (Carrefour → Courses, Deliveroo → Sorties, Zara → Shopping),
 *  4. sinon : la ligne « vie courante » du mois s'il y en a une, dépense hors budget sinon. Un crédit est ignoré.
 */
export function suggest(state, tx) {
  const key = tx.date.slice(0, 7);
  if (state.months?.[key]) return { target: 'ignore', why: 'closed' };
  const targets = targetsFor(state, tx);
  const ids = new Set(targets.map((t) => t.id));
  const text = fullLabel(tx);
  const l = ` ${clean(text)} `;

  // Règle apprise : tous les mots du mot-clé sont dans le libellé. La plus précise (la plus longue) gagne.
  const rules = state.importRules || {};
  const rule = Object.keys(rules)
    .filter((k) => k && k.split(' ').every((w) => l.includes(` ${w} `)))
    .sort((a, b) => b.length - a.length)[0];
  if (rule) {
    const t = rules[rule];
    if (t === 'ignore' || t === 'autre' || ids.has(t)) return { target: t, why: 'rule' };
  }

  const scored = targets
    .map((it) => {
      const w = nameWords(it.name);
      const hit = w.findIndex((x) => l.includes(` ${x} `));
      if (hit < 0) return null;
      const notPaid = !state.paid?.[paidKey(dueMonth(it, tx), it.id)];
      return { it, score: (hit === 0 ? 4 : 2) + (it.rec === 'mensuel' ? 1 : 0) + (notPaid ? 1 : 0) + (Math.abs(it.amount - tx.amount) < 0.01 ? 3 : 0) };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score);
  if (scored.length) return { target: scored[0].it.id, why: 'name' };

  if (!tx.credit) {
    const env = builtinEnvelope(state, text, key);
    if (env) return { target: env.id, why: 'shop' };
    return { target: expenseTarget(state, tx.date) ?? 'autre', why: 'default' };
  }
  return { target: 'ignore', why: 'default' };
}

/** Opérations déjà importées (dépenses, échéances cochées ou ignorées) : on ne les repropose pas. */
export function importedIds(state) {
  const s = new Set(state.imported || []);
  for (const e of state.expenses) if (e.bankId) s.add(e.bankId);
  for (const p of Object.values(state.paid || {})) if (p?.bankId) s.add(p.bankId);
  return s;
}

/** Date d'achat écrite dans le libellé (« CARTE 17/12/26 … ») : la banque enregistre souvent l'opération quelques jours après. */
const purchaseDate = (tx) => parseDate(tx.label.match(/\b\d{2}\/\d{2}\/\d{2,4}\b/)?.[0]);
const dayGap = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 86400000;

/**
 * Propositions pour les opérations d'un relevé : [{ tx, suggested, why, target }].
 * Une opération déjà comptée dans l'appli est proposée sur « Ignorer » (why: 'known') :
 *  - elle fait partie du relevé qui a servi à remplir les chiffres de départ,
 *  - une dépense saisie à la main a le même montant, à 3 jours près (chaque saisie ne sert qu'une fois),
 *  - sa ligne du budget est déjà cochée à la main au même montant.
 */
export function proposeRows(state, txs) {
  const { from, to, idPrefix } = REAL_STATEMENT;
  const seeded = state.expenses.some((e) => String(e.id).startsWith(idPrefix));
  const manual = state.expenses.filter((e) => !e.bankId && !e.cash);
  const usedPaid = new Set();
  const isKnown = (tx, s) => {
    if (seeded && tx.date >= from && tx.date <= to) return true;
    if (tx.credit) return false;
    const dates = [tx.date, purchaseDate(tx)].filter(Boolean);
    const gap = (e) => Math.min(...dates.map((d) => dayGap(d, e.date)));
    const near = manual.filter((e) => Math.abs(e.amount - tx.amount) < 0.005 && gap(e) <= 3).sort((a, b) => gap(a) - gap(b))[0];
    if (near) { manual.splice(manual.indexOf(near), 1); return { expenseId: near.id }; }
    const it = state.items.find((i) => i.id === s.target);
    if (!it) return false;
    const k = paidKey(dueMonth(it, tx), it.id);
    const p = state.paid?.[k];
    if (!p || p.bankId || usedPaid.has(k) || Math.abs(p.amount - tx.amount) >= 0.005) return false;
    usedPaid.add(k);
    return true;
  };
  return txs.map((tx) => {
    const s = suggest(state, tx);
    const known = s.why !== 'closed' && isKnown(tx, s);
    const r = known ? { target: 'ignore', why: 'known' } : s;
    return { tx, suggested: r.target, why: r.why, target: r.target, ...(known.expenseId ? { expenseId: known.expenseId } : {}) };
  });
}

/* ---------- Abonnements ---------- */
const SUBSCRIPTIONS = [
  ['cinepass', 'Pathé CinéPass'], ['netflix', 'Netflix'], ['spotify', 'Spotify'], ['deezer', 'Deezer'], ['disney plus', 'Disney+'],
  ['prime video', 'Prime Video'], ['youtube premium', 'YouTube Premium'], ['twitch', 'Twitch'], ['claude', 'Claude'], ['openai', 'ChatGPT'],
  ['chatgpt', 'ChatGPT'], ['icloud', 'iCloud'], ['basic fit', 'Basic-Fit'], ['fitness park', 'Fitness Park'],
];

/** Abonnements connus vus dans le relevé, qu'ils soient dans le budget ou non : [{ word, name, amount, date }]. */
function subscriptionsIn(txs) {
  const found = new Map();
  for (const tx of txs) {
    if (tx.credit) continue;
    const l = ` ${clean(fullLabel(tx))} `;
    const sub = SUBSCRIPTIONS.find(([w]) => l.includes(` ${w} `));
    if (sub) found.set(sub[1], { word: sub[0], name: sub[1], amount: tx.amount, date: tx.date }); // le prélèvement le plus récent donne le prix
  }
  return [...found.values()];
}

/** Ceux qui n'ont pas encore de ligne dans le budget, et que l'appli n'a pas déjà proposés : [{ name, amount, date }]. */
export function findSubscriptions(state, txs) {
  const has = (w) => state.items.some((i) => clean(i.name).includes(w));
  return subscriptionsIn(txs)
    .filter((x) => !state.seenSubs?.includes(x.name) && !has(clean(x.name)) && !has(x.word))
    .map(({ name, amount, date }) => ({ name, amount, date }));
}

/** Ajoute des abonnements comme charges mensuelles, à partir du mois suivant leur dernier prélèvement. */
export const addSubscriptions = (state, subs) => ({
  ...state,
  items: [...state.items, ...subs.map((x) => ({ id: uid(), name: x.name, amount: x.amount, cat: 'fixe', rec: 'mensuel', from: addMonths(x.date.slice(0, 7), 1), day: Number(x.date.slice(8, 10)) }))],
});

/* ---------- Dépenses perso du mois prochain, d'après le relevé ---------- */
const MIN_DAYS = 7; // en dessous, le relevé est trop court pour en tirer un mois
const BIG = 100; // un achat plus gros est exceptionnel : il ne fait pas partie du quotidien
const FUEL = ['totalenergies', 'total', 'esso', 'shell', 'bp', 'avia'];
const RIDES = ['yego', 'cooltra', 'lime', 'dott'];

/**
 * Dépenses du quotidien au rythme du relevé, ramenées à un mois entier (arrondi aux 10 € supérieurs).
 * state contient déjà les opérations importées, avec les corrections de l'utilisateur. Ne comptent pas :
 * les abonnements, ce qui a sa propre ligne (essence, trajets remplacés par le scooter), les virements vers soi, les gros achats.
 * Renvoie { itemId, before, amount, spent, days, key }, ou null s'il n'y a rien à changer.
 */
export function dailyFromStatement(state, txs) {
  if (!txs.length) return null;
  const dates = txs.map((t) => t.date).sort();
  const from = dates[0]; const to = dates.at(-1);
  const days = dayGap(from, to) + 1;
  if (days < MIN_DAYS) return null;
  const key = addMonths(to.slice(0, 7), 1);
  const lines = state.items.filter((i) => i.cat === 'vie' && i.rec === 'mensuel' && itemApplies(i, key));
  if (lines.length > 1) return null; // budget détaillé en plusieurs lignes : on ne sait pas laquelle adapter
  const line = lines[0];
  // Montant changé à la main depuis le dernier calcul : on n'y touche plus.
  if (line && state.autoDaily != null && line.amount !== state.autoDaily) return null;

  const fixed = state.items.filter((i) => i.cat === 'fixe' && itemApplies(i, key)).map((i) => clean(i.name));
  const covered = [
    ...(fixed.some((n) => /essence|carburant/.test(n)) ? FUEL : []),
    ...(fixed.some((n) => /scooter|moto/.test(n)) ? RIDES : []),
  ];
  const me = clean(state.settings.firstName);
  const subs = subscriptionsIn(txs);
  const cats = new Map(state.items.map((i) => [i.id, i.cat]));
  let spent = 0;
  for (const e of state.expenses) {
    if (e.date < from || e.date > to || e.amount >= BIG || (e.itemId && cats.get(e.itemId) !== 'vie')) continue;
    const words = clean(e.note).split(' ');
    if (words.some((w) => covered.includes(w)) || (me && words.includes(me)) || /vers moi/.test(clean(e.note))) continue;
    const sub = subs.findIndex((x) => Math.abs(x.amount - e.amount) < 0.005 && dayGap(x.date, e.date) <= 3);
    if (sub >= 0) { subs.splice(sub, 1); continue; }
    spent += e.amount;
  }
  const amount = Math.ceil((spent / days) * daysInMonth(key) / 10) * 10;
  if (!amount || amount === line?.amount) return null;
  return { itemId: line?.id ?? null, before: line?.amount ?? 0, amount, spent: Math.round(spent * 100) / 100, days, key };
}

const setDaily = (state, d) => (d ? {
  ...state,
  autoDaily: d.amount,
  items: d.itemId
    ? state.items.map((i) => (i.id === d.itemId ? { ...i, amount: d.amount } : i))
    : [...state.items, { id: uid(), name: 'Dépenses perso', amount: d.amount, cat: 'vie', rec: 'mensuel', from: d.key, rollover: 'save' }],
} : state);

/**
 * Import complet : opérations, abonnements, dépenses perso du mois prochain, argent réel.
 * txs = toutes les opérations du fichier (même déjà importées), rows = les nouvelles avec leur cible.
 * Renvoie { state, daily } ; daily décrit le nouveau montant des dépenses perso, s'il change.
 */
export function importStatement(state, { txs, rows, subs = [], balance = null, aside = 0 }, now = new Date()) {
  const imported = applyImport(state, rows).state;
  const daily = dailyFromStatement(imported, txs);
  let next = addSubscriptions(setDaily(imported, daily), subs.filter((x) => x.on !== false));
  if (subs.length) next = { ...next, seenSubs: [...new Set([...(state.seenSubs || []), ...subs.map((x) => x.name)])] };
  if (balance && usesBalance(state, balance, rows)) next = cashFromStatement(next, balance, aside, now);
  else if (state.cash) {
    // L'argent réel a été saisi après ce relevé : ces opérations y sont déjà, il ne bouge pas.
    next = setCash(next, { ...state.cash, bank: bankNow(state, now) }, now);
  }
  return { state: next, daily };
}

/** Le solde du relevé sert sauf si l'appli en connaît déjà un aussi récent et que le fichier n'apporte rien. */
export const usesBalance = (state, balance, rows) => !state.cash || balance.date > state.cash.at || (balance.date === state.cash.at && rows.length > 0);

/**
 * Recale l'argent réel après un import : solde du relevé, moins les dépenses saisies à la main que la banque
 * n'a pas encore passées (celles des 3 derniers jours du relevé ou d'après, sans opération correspondante).
 */
export function cashFromStatement(state, balance, aside, now = new Date()) {
  const pending = state.expenses
    .filter((e) => !e.bankId && !e.cash && !String(e.id).startsWith(REAL_STATEMENT.idPrefix) && (e.date > balance.date || dayGap(e.date, balance.date) <= 3))
    .reduce((a, e) => a + e.amount, 0);
  return setCash(state, { bank: Math.round((balance.amount - pending) * 100) / 100, aside, at: balance.date }, now);
}

/**
 * Applique l'import. rows = [{ tx, target, suggested }].
 * Quand la cible choisie diffère de la proposition, on retient la règle « mot-clé → cible » pour la prochaine fois.
 */
export function applyImport(state, rows) {
  // Une dépense saisie à la main et retrouvée dans le relevé garde le lien, pour ne plus jamais servir deux fois.
  const links = new Map(rows.filter((r) => r.expenseId && r.target === 'ignore').map((r) => [r.expenseId, r.tx.id]));
  const expenses = state.expenses.map((e) => (links.has(e.id) ? { ...e, bankId: links.get(e.id) } : e));
  const paid = { ...state.paid };
  const imported = new Set(state.imported || []);
  const importRules = { ...(state.importRules || {}) };
  const items = new Map(state.items.map((i) => [i.id, i]));
  let count = 0;
  for (const { tx, target, suggested } of rows) {
    imported.add(tx.id);
    const kw = keywordOf(tx.name || tx.label);
    if (kw && target !== suggested) importRules[kw] = target;
    if (target === 'ignore' || state.months?.[tx.date.slice(0, 7)]) continue;
    const it = items.get(target);
    if (target === 'autre' || isEnvelope(it)) {
      expenses.push({ id: uid(), itemId: it ? it.id : null, amount: tx.amount, note: tx.name || prettyLabel(tx.label), date: tx.date, bankId: tx.id });
      count++;
    } else if (it) {
      const k = paidKey(dueMonth(it, tx), it.id);
      const prev = paid[k];
      // Deux prélèvements pour la même ligne le même mois : on additionne.
      paid[k] = { at: `${tx.date}T12:00:00.000Z`, amount: Math.round(((prev?.bankId ? prev.amount : 0) + tx.amount) * 100) / 100, bankId: tx.id };
      count++;
    }
  }
  return { state: { ...state, expenses, paid, imported: [...imported].slice(-5000), importRules }, count };
}

/** Tout ce que l'import propose pour le texte d'un relevé, avant validation. null si aucune opération n'est lisible. */
export function prepareImport(state, text) {
  const txs = parseStatement(text);
  if (!txs.length) return null;
  const done = importedIds(state);
  const fresh = txs.filter((t) => !done.has(t.id));
  const bal = statementBalance(text);
  return {
    txs,
    rows: proposeRows(state, fresh),
    skipped: txs.length - fresh.length,
    balance: bal && usesBalance(state, bal, fresh) ? bal : null,
    subs: findSubscriptions(state, txs).map((x) => ({ ...x, on: true })),
  };
}

/* ---------- Relevé préparé, à coller ---------- */
/**
 * Lit un texte préparé hors de l'appli : « BUDGET1.<gzip en base64url>.FIN », qui contient { csv, aside, plan, expenses, balance }.
 * Le texte autour, les espaces et les retours à la ligne ajoutés par une copie sont ignorés. null si ce n'en est pas un.
 */
export async function readPack(text) {
  const m = String(text ?? '').match(/BUDGET1\.([\w\s-]+)\.FIN/);
  if (!m) return null;
  try {
    const bin = atob(m[1].replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/'));
    const stream = new Blob([Uint8Array.from(bin, (c) => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'));
    const pack = JSON.parse(await new Response(stream).text());
    return typeof pack?.csv === 'string' || pack?.plan || Array.isArray(pack?.expenses) ? pack : null;
  } catch (e) {
    return null;
  }
}

/**
 * Ajoute des dépenses lues sur une capture de la banque, puis recale le compte sur le solde de cette capture.
 * expenses = [{ id, date, amount, note }], balance = { bank, at }. Une dépense déjà collée ou déjà notée (même montant,
 * à 3 jours près) n'est pas ajoutée. Elles comptent comme saisies à la main : le relevé suivant les reconnaîtra.
 */
export function addShot(state, { expenses = [], balance = null }, now = new Date()) {
  const seen = new Set(state.imported || []);
  const fresh = expenses.filter((e) => !seen.has(e.id));
  const again = expenses.length > 0 && !fresh.length;
  const free = state.expenses.filter((e) => !seen.has(e.id));
  const added = fresh.filter((e) => {
    const i = free.findIndex((x) => Math.abs(x.amount - e.amount) < 0.005 && dayGap(x.date, e.date) <= 3);
    if (i >= 0) free.splice(i, 1);
    return i < 0 && !state.months?.[e.date.slice(0, 7)];
  });
  // Payé en liquide, d'après la capture : le liquide donné par le plan en tient déjà compte, il ne bouge pas.
  const inCash = new Set(expenses.filter((e) => e.cash).map((e) => e.id));
  const old = state.expenses.map((e) => (inCash.has(e.id) && !e.cash ? { ...e, cash: true } : e));
  let next = {
    ...state,
    expenses: [...old, ...added.map((e) => ({ ...e, itemId: expenseTarget(state, e.date) }))],
    imported: [...(state.imported || []), ...fresh.map((e) => e.id)],
  };
  if (state.cash) next = withWallet(next, walletNow(state));
  // Capture déjà collée, ou plus ancienne que le dernier solde : l'argent réel a pu bouger depuis, on n'y touche pas.
  if (!balance || again || balance.at < (state.cash?.at || '')) return { state: next, count: added.length };
  const since = state.expenses.filter((e) => e.date > balance.at && !e.cash).reduce((a, e) => a + e.amount, 0);
  return { state: setCash(next, { bank: Math.round((balance.bank - since) * 100) / 100, aside: asideGuess(state), at: balance.at }, now), count: added.length };
}

/**
 * Import d'un texte préparé, avec toutes les propositions acceptées : { state, daily, prepared }, ou null.
 * Il contient un relevé (csv), un plan, ou les deux ; le plan passe en dernier et l'emporte.
 */
export function importPack(state, pack, now = new Date()) {
  const prepared = pack.csv ? prepareImport(state, pack.csv) : null;
  if (!prepared && !pack.plan && !pack.expenses) return null;
  const aside = Number.isFinite(pack.aside) ? pack.aside : asideGuess(state);
  const res = prepared ? importStatement(state, { ...prepared, aside }, now) : { state, daily: null };
  const planned = pack.plan ? applyPlan(res.state, pack.plan, now) : res.state;
  const shot = pack.expenses ? addShot(planned, pack, now) : { state: planned, count: 0 };
  return { ...res, state: shot.state, added: shot.count, prepared };
}
