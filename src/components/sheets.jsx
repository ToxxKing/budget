import { useEffect, useMemo, useState } from 'react';
import { Check, Trash2, Search, Lock, Delete } from 'lucide-react';
import { useApp } from '../lib/store';
import { CATS, CAT_ORDER, LIVRET_A_RATE } from '../lib/defaults';
import { CAT_ICONS } from './icons';
import { eur, parseAmount, toInput, uid } from '../lib/format';
import { formatDay, monthLabel, monthName, monthRange, todayDayKey, todayKey } from '../lib/dates';
import { buildClosing, editItem, shownAmount, salaryAt, isEnvelope, itemApplies, shares, expenseTarget, asideGuess, bankNow, setCash, walletNow } from '../lib/engine';
import { setSalaryAt } from '../lib/paie';
import { setWeekly } from '../lib/plan';
import { confetti, confettiFrom } from '../lib/fx';
import { AnimatedNumber } from './motion';
import { BankImportSheet, PasteSheet } from './bankImport';
import { Sheet, Field, PrimaryBtn, GhostBtn, DangerBtn, Segmented, SwipeRow, MonthSelect } from './ui';

function ConfirmDelete({ label, onConfirm }) {
  const [ask, setAsk] = useState(false);
  if (!ask) return <GhostBtn type="button" className="mt-3 w-full text-bad" onClick={() => setAsk(true)}><Trash2 size={18} /> {label}</GhostBtn>;
  return (
    <div className="mt-3 grid grid-cols-2 gap-2">
      <GhostBtn type="button" onClick={() => setAsk(false)}>Annuler</GhostBtn>
      <DangerBtn type="button" onClick={onConfirm}>Confirmer</DangerBtn>
    </div>
  );
}

/* ---------- Dépense express : pavé numérique intégré, raccourcis, édition ---------- */
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'del'];
function pushKey(cur, k) {
  if (k === 'del') return cur.slice(0, -1);
  if (k === ',') return cur.includes(',') ? cur : (cur || '0') + ',';
  const [i, d] = cur.split(',');
  if (d != null && d.length >= 2) return cur;
  if (d == null && i.length >= 6) return cur;
  if (cur === '0') return k;
  return cur + k;
}
const shortDay = (k) => { const t = todayDayKey(); const d = new Date(); d.setDate(d.getDate() - 1); const y = todayDayKey(d); return k === t ? "Aujourd'hui" : k === y ? 'Hier' : formatDay(k, { day: 'numeric', month: 'short' }); };

export function ExpenseSheet() {
  const { state, update, updateUndoable, notify, sheet, closeSheet: close, openSheet } = useApp();
  const open = sheet?.type === 'expense';
  // Ouverte depuis la liste complète : on y revient, avec les mêmes filtres.
  const closeSheet = () => (sheet?.data?.back ? openSheet('expenses', sheet.data.back) : close());
  const editing = sheet?.data?.expense || null;
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(todayDayKey());
  const [inCash, setInCash] = useState(false);
  const [bump, setBump] = useState(0);
  useEffect(() => {
    if (!open) return;
    if (editing) {
      setAmount(toInput(editing.amount)); setNote(editing.note || ''); setDate(editing.date); setInCash(!!editing.cash);
    } else {
      setAmount(''); setNote(''); setDate(todayDayKey()); setInCash(false);
    }
  }, [open]); // eslint-disable-line
  const val = parseAmount(amount);

  // Raccourcis : combinaisons note + montant déjà saisies, les plus fréquentes d'abord
  const shortcuts = useMemo(() => {
    const m = new Map();
    for (const e of state.expenses) {
      if (!e.note) continue;
      const k = `${e.note.toLowerCase()}|${e.amount}`;
      const cur = m.get(k) || { ...e, n: 0 };
      cur.n += 1; if (e.date > cur.date) cur.date = e.date;
      m.set(k, cur);
    }
    return [...m.values()].sort((a, b) => b.n - a.n || b.date.localeCompare(a.date)).slice(0, 8);
  }, [state.expenses]);

  const press = (k) => { setAmount((c) => pushKey(c, k)); setBump((b) => b + 1); };
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.target?.tagName === 'INPUT') return;
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === ',' || e.key === '.') press(',');
      else if (e.key === 'Backspace') press('del');
      else if (e.key === 'Enter') save();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const save = (ev) => {
    ev?.preventDefault?.();
    if (!val) return;
    // L'argent prévu pour la vie courante sert en premier. Une dépense modifiée garde son rattachement si sa date ne change pas.
    const auto = !editing || (date !== editing.date && (editing.itemId ?? null) === expenseTarget(state, editing.date));
    const data = { itemId: auto ? expenseTarget(state, date) : editing.itemId ?? null, amount: val, note: note.trim(), date, cash: inCash || undefined };
    if (editing) {
      update((s) => ({ ...s, expenses: s.expenses.map((x) => (x.id === editing.id ? { ...x, ...data } : x)) }));
      notify('Dépense modifiée', 'good');
      closeSheet();
      return;
    }
    const id = uid();
    update((s) => ({ ...s, expenses: [...s.expenses, { id, ...data }] }));
    confettiFrom(ev?.currentTarget || document.activeElement, { count: 22, power: 0.8 });
    // Dit où la dépense est comptée et ce qu'il reste sur le compte.
    const left = !state.cash ? '' : inCash ? ` · liquide ${eur(walletNow(state) - val)}` : ` · compte ${eur(bankNow(state) - val)}`;
    notify(`−${eur(val)} en ${monthName(date.slice(0, 7)).toLowerCase()}${left}`, 'good',
      { label: 'Annuler', run: () => { update((s) => ({ ...s, expenses: s.expenses.filter((x) => x.id !== id) })); notify('Dépense annulée'); } });
    closeSheet();
  };
  const del = () => {
    updateUndoable((s) => ({ ...s, expenses: s.expenses.filter((x) => x.id !== editing.id) }), 'Dépense supprimée');
    closeSheet();
  };
  const yesterday = (() => { const d = new Date(); d.setDate(d.getDate() - 1); return todayDayKey(d); })();

  return (
    <Sheet open={open} onClose={closeSheet} title={editing ? 'Modifier la dépense' : 'Nouvelle dépense'}>
      <form onSubmit={save}>
        {/* Montant */}
        <div className="pt-5 pb-3 text-center">
          <div key={bump} className="num text-[56px] font-extrabold leading-none tracking-tight pop" style={{ animationDuration: '.25s' }} aria-live="polite">
            {amount ? amount : <span className="text-faint">0</span>}<span className="text-muted text-[36px] ml-1">€</span>
          </div>
        </div>

        {/* Raccourcis */}
        {!editing && shortcuts.length > 0 && (
          <div className="-mx-4 px-4 mb-3 flex gap-2 overflow-x-auto no-scrollbar">
            {shortcuts.map((sc) => (
              <button type="button" key={`${sc.note}-${sc.amount}`} onClick={() => { setNote(sc.note); setAmount(toInput(sc.amount)); setBump((b) => b + 1); }}
                className="press shrink-0 min-h-[40px] rounded-xl bg-card2 border border-line px-3 text-[13px] whitespace-nowrap">
                {sc.note} <span className="num text-muted">{eur(sc.amount)}</span>
              </button>
            ))}
          </div>
        )}

        <div className="flex gap-2 mb-3">
          <input id="qe-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (ex : Burger)" className="input flex-1 min-w-0" autoComplete="off" />
          {(state.cash || inCash) && (
            <button type="button" onClick={() => setInCash(!inCash)} aria-pressed={inCash}
              className={`press shrink-0 rounded-xl px-3.5 text-[14px] font-medium border ${inCash ? 'bg-fg text-bg border-fg' : 'bg-card2 border-line text-muted'}`}>En liquide</button>
          )}
        </div>
        <div className="flex gap-2 mb-3">
          {[todayDayKey(), yesterday].map((d) => (
            <button type="button" key={d} onClick={() => setDate(d)} aria-pressed={date === d}
              className={`press min-h-[40px] flex-1 rounded-xl text-[14px] font-medium border ${date === d ? 'bg-fg text-bg border-fg' : 'bg-card2 border-line text-muted'}`}>{shortDay(d)}</button>
          ))}
          <label className={`relative min-h-[40px] flex-1 rounded-xl text-[14px] font-medium border grid place-items-center ${date !== todayDayKey() && date !== yesterday ? 'bg-fg text-bg border-fg' : 'bg-card2 border-line text-muted'}`}>
            {date !== todayDayKey() && date !== yesterday ? shortDay(date) : 'Autre jour'}
            <input id="qe-date" type="date" value={date} max={todayDayKey()} onChange={(e) => setDate(e.target.value || todayDayKey())} className="absolute inset-0 opacity-0" aria-label="Choisir la date" />
          </label>
        </div>

        {/* Pavé numérique : évite le clavier iOS qui cache la moitié de l'écran */}
        <div className="grid grid-cols-3 gap-2 mb-3">
          {KEYS.map((k) => (
            <button type="button" key={k} onClick={() => press(k)} className="key num" aria-label={k === 'del' ? 'Effacer' : k}>
              {k === 'del' ? <Delete size={24} /> : k}
            </button>
          ))}
        </div>
        <PrimaryBtn type="submit" disabled={!val} className="!min-h-[56px] !text-[18px]">{val ? (editing ? `Enregistrer ${eur(val)}` : `Ajouter ${eur(val)}`) : 'Tape un montant'}</PrimaryBtn>
        {editing && <GhostBtn type="button" className="mt-3 w-full text-bad" onClick={del}><Trash2 size={18} /> Supprimer</GhostBtn>}
      </form>
    </Sheet>
  );
}

/* ---------- Toutes les dépenses (recherche + mois) ---------- */
export function ExpensesListSheet() {
  const { state, updateUndoable, sheet, closeSheet, openSheet } = useApp();
  const open = sheet?.type === 'expenses';
  const [q, setQ] = useState('');
  const [month, setMonth] = useState('');
  useEffect(() => { if (open) { setQ(sheet.data.q || ''); setMonth(sheet.data.month || ''); } }, [open]); // eslint-disable-line
  const items = new Map(state.items.map((i) => [i.id, i]));
  const months = [...new Set(state.expenses.map((e) => e.date.slice(0, 7)))].sort().reverse();
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return state.expenses
      .filter((e) => (month ? e.date.slice(0, 7) === month : true))
      .filter((e) => {
        if (!needle) return true;
        const name = items.get(e.itemId)?.name || '';
        return `${e.note} ${name} ${e.amount}`.toLowerCase().includes(needle);
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [state.expenses, q, month]); // eslint-disable-line
  const total = list.reduce((a, e) => a + e.amount, 0);
  const del = (e) => updateUndoable((s) => ({ ...s, expenses: s.expenses.filter((x) => x.id !== e.id) }), 'Dépense supprimée');
  // Regroupement par jour
  const groups = [];
  for (const e of list) { const g = groups.at(-1); if (g && g.day === e.date) g.items.push(e); else groups.push({ day: e.date, items: [e] }); }
  return (
    <Sheet open={open} onClose={closeSheet} title="Dépenses" full>
      <div className="relative mb-3">
        <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
        <input id="exp-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher une note, un montant…" className="input w-full !pl-10" />
      </div>
      <div className="mb-3 grid grid-cols-[1fr_auto] gap-2 items-center">
        <MonthSelect id="exp-month" value={month} onChange={(v) => setMonth(v || '')} months={months} labelFn={monthLabel} allowEmpty emptyLabel="Tous les mois" />
        <div className="num text-right text-[14px] pr-1"><div className="text-faint text-[12px]">{list.length} dépense{list.length > 1 ? 's' : ''}</div><div className="font-bold">{eur(total)}</div></div>
      </div>
      {groups.map((g) => (
        <div key={g.day} className="mb-3">
          <div className="flex justify-between px-1 mb-1.5 text-[12px] text-faint uppercase tracking-wide font-semibold">
            <span>{shortDay(g.day)}</span><span className="num">{eur(g.items.reduce((a, e) => a + e.amount, 0))}</span>
          </div>
          <div className="card divide-y divide-line overflow-hidden">
            {g.items.map((e) => {
              const it = items.get(e.itemId);
              const cat = it?.cat || 'autre';
              return (
                <SwipeRow key={e.id} onTap={() => openSheet('expense', { expense: e, back: { q, month } })} onDelete={() => del(e)}>
                  <div className="flex items-center gap-3 px-4 min-h-[56px]">
                    <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: CATS[cat].color }} />
                    <div className="min-w-0 flex-1">
                      <div className="text-[15px] truncate">{e.note || it?.name || 'Dépense'}</div>
                      {it && e.note && <div className="text-[12px] text-faint truncate">{it.name}</div>}
                    </div>
                    <div className="num font-semibold">−{eur(e.amount)}</div>
                  </div>
                </SwipeRow>
              );
            })}
          </div>
        </div>
      ))}
      {list.length === 0 && <div className="card p-5 text-center text-[14px] text-muted">Aucune dépense ne correspond.</div>}
      {list.length > 0 && <p className="mt-1 text-[12px] text-faint px-1">Touche une dépense pour la modifier, glisse-la vers la gauche pour la supprimer.</p>}
    </Sheet>
  );
}

/* ---------- Ligne de budget ---------- */
export function ItemSheet() {
  const { state, update, updateUndoable, notify, sheet, closeSheet } = useApp();
  const open = sheet?.type === 'item';
  const isNew = !sheet?.data?.id;
  // Toujours la ligne enregistrée : celle d'un mois peut porter un montant propre à ce mois.
  const item = isNew ? sheet?.data : { ...sheet.data, ...state.items.find((x) => x.id === sheet.data.id) };
  const monthKey = sheet?.data?.monthKey;
  const [f, setF] = useState({});
  const [scope, setScope] = useState('all');
  const [more, setMore] = useState(false);
  useEffect(() => {
    if (!open) return;
    const cat = item.cat || 'fixe';
    const sc = monthKey && item.rec === 'mensuel' ? item.scope || 'all' : 'all';
    setScope(sc); setMore(false);
    setF({
      name: item.name || '', amount: toInput(isNew ? item.amount : shownAmount(state, item, monthKey, sc)), cat,
      rec: item.rec || (cat === 'dette' || cat === 'projet' ? 'ponctuel' : 'mensuel'), note: item.note || '', maybe: !!item.maybe,
      month: item.month || state.settings.startMonth, day: item.day ? String(item.day) : '', rollover: item.rollover || 'save',
      from: item.from || '', until: item.until || '',
    });
  }, [open]); // eslint-disable-line
  const months = monthRange(state.settings.startMonth, 36);
  const val = parseAmount(f.amount);
  const env = f.cat === 'vie' || f.cat === 'shopping';
  // Une ligne mensuelle ouverte depuis un mois : on peut ne changer que ce mois-là (0 € compris).
  const perMonth = !isNew && !!monthKey && item?.rec === 'mensuel' && f.rec === 'mensuel';
  const valid = !!f.name?.trim() && (val > 0 || (perMonth && scope === 'month' && /^\s*0/.test(f.amount || '')));
  const changeScope = (v) => {
    // Montant pas encore retouché : on montre celui qui correspond au choix.
    if (val === shownAmount(state, item, monthKey, scope)) setF({ ...f, amount: toInput(shownAmount(state, item, monthKey, v)) });
    setScope(v);
  };
  const ownAmount = perMonth ? shownAmount(state, item, monthKey, 'month') : null;
  const save = (e) => {
    e.preventDefault();
    if (!valid) return;
    const data = {
      name: f.name.trim(), amount: val, cat: f.cat, rec: f.rec,
      ...(f.rec === 'ponctuel' ? { month: f.month } : { from: f.from || null, until: f.until || null }),
      ...(env ? { rollover: f.rollover } : { day: f.day ? Number(f.day) : null }),
      ...(f.note?.trim() ? { note: f.note.trim() } : {}),
      ...(f.maybe && (f.cat === 'projet' || f.cat === 'revenu') ? { maybe: true } : {}),
    };
    if (isNew) {
      update((s) => ({ ...s, items: [...s.items, { id: uid(), ...data }] }));
      notify('Ligne ajoutée', 'good');
    } else {
      updateUndoable((s) => editItem(s, item.id, data, { key: monthKey, scope: perMonth ? scope : 'all' }), perMonth && scope === 'month' ? `Modifié pour ${monthLabel(monthKey).toLowerCase()}` : 'Modifications enregistrées', 'good');
    }
    closeSheet();
  };
  const del = () => {
    updateUndoable((s) => ({ ...s, items: s.items.filter((x) => x.id !== item.id) }), `${item.name} supprimé`);
    closeSheet();
  };
  const categoryField = (
    <Field label="Catégorie">
          <div className="grid grid-cols-2 gap-2">
            {CAT_ORDER.map((c) => (
              <button type="button" key={c} onClick={() => setF({ ...f, cat: c, rec: c === 'dette' || c === 'projet' ? 'ponctuel' : c === 'epargne' ? 'mensuel' : f.rec })}
                className={`min-h-[46px] rounded-xl border px-3 text-[14px] text-left font-medium ${f.cat === c ? 'border-accent bg-accent/10 text-fg' : 'border-line bg-card2 text-muted'}`}>
                <span className="inline-block h-2 w-2 rounded-full mr-2" style={{ background: CATS[c].color }} />{CATS[c].label}
              </button>
            ))}
          </div>
        </Field>
  );
  const nameField = (
    <Field label="Libellé"><input id="it-name" value={f.name || ''} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={f.cat === 'epargne' ? 'Ex : Virement Livret A' : 'Ex : Salle de sport'} className="input w-full" /></Field>
  );
  const frequencyField = (
    <Field label="Fréquence">
          <Segmented value={f.rec} onChange={(v) => setF({ ...f, rec: v })} options={[{ value: 'mensuel', label: 'Chaque mois' }, { value: 'ponctuel', label: 'Ponctuel' }]} />
        </Field>
  );
  const whenField = (
    f.rec === 'ponctuel' ? (
          <Field label="Mois concerné"><MonthSelect id="it-month" value={f.month} onChange={(v) => setF({ ...f, month: v })} months={months} labelFn={monthLabel} /></Field>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <Field label="À partir de"><MonthSelect id="it-from" value={f.from} onChange={(v) => setF({ ...f, from: v || '' })} months={months} labelFn={monthLabel} allowEmpty emptyLabel="Toujours" /></Field>
            <Field label="Jusqu'à"><MonthSelect id="it-until" value={f.until} onChange={(v) => setF({ ...f, until: v || '' })} months={months} labelFn={monthLabel} allowEmpty emptyLabel="Sans fin" /></Field>
          </div>
        )
  );
  const dayField = (
    env ? item?.rollover === 'next' && (
          <Field label="Ce qui n'est pas dépensé" hint={f.rollover === 'next' ? 'Le reste passe sur la semaine suivante, puis sur le mois suivant à la clôture.' : 'Le reste part en épargne à la clôture du mois.'}>
            <Segmented value={f.rollover} onChange={(v) => setF({ ...f, rollover: v })} options={[{ value: 'save', label: "Vers l'épargne" }, { value: 'next', label: 'Reporter' }]} />
          </Field>
        ) : (
          <Field label={f.cat === 'revenu' ? 'Jour de versement' : f.cat === 'epargne' ? 'Jour du virement' : "Jour d'échéance"} hint="Sert au compte à rebours sur l'accueil.">
            <select id="it-day" value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} className="input w-full">
              <option value="">Sans date</option>
              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>Le {d}{d === 1 ? 'er' : ''} du mois</option>)}
            </select>
          </Field>
        )
  );
  const categoryExtra = (
    (f.cat === 'projet' || f.cat === 'revenu') && (
          <>
            <Field label="Détail (facultatif)"><input id="it-note" value={f.note || ''} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder={f.cat === 'projet' ? 'Ex : scooter 2 700 € + carte grise 140 €' : 'Ex : si elle est versée'} className="input w-full" /></Field>
            <Field label={f.cat === 'projet' ? 'Pas encore sûr' : 'Pas promis'} hint="Affiché, mais pas compté dans tes calculs tant que ce n'est pas sûr.">
              <Segmented value={f.maybe ? 'maybe' : 'sure'} onChange={(v) => setF({ ...f, maybe: v === 'maybe' })} options={[{ value: 'sure', label: 'Compté' }, { value: 'maybe', label: 'À vérifier' }]} />
            </Field>
          </>
        )
  );
  return (
    <Sheet open={open} onClose={closeSheet} title={isNew ? 'Nouvelle ligne' : 'Modifier'}>
      <form onSubmit={save}>
        {/* Nouvelle ligne : on commence par la catégorie. Modification : d'abord ce qui change souvent, le reste est replié. */}
        {isNew && categoryField}
        {isNew && nameField}
        <Field label="Montant (€)"><input id="it-amount" inputMode="decimal" value={f.amount || ''} onChange={(e) => setF({ ...f, amount: e.target.value })} placeholder="0,00" className="input num w-full font-semibold" /></Field>
        {perMonth && (
          <div className="mb-3">
            <span className="block text-[13px] text-muted mb-1.5 font-medium">Pour quels mois ?</span>
            <Segmented value={scope} onChange={changeScope} options={[{ value: 'month', label: `Seulement ${monthName(monthKey).toLowerCase()}` }, { value: 'all', label: 'Tous les mois' }]} />
            <span className="block text-[12px] text-faint mt-1">{scope === 'month' ? `Les autres mois restent à ${eur(item.amount)}.` : ownAmount !== item.amount ? `${monthLabel(monthKey)} garde son montant de ${eur(ownAmount)}.` : null}</span>
          </div>
        )}
        {!isNew && nameField}
        {(isNew || more) && frequencyField}
        {(isNew || more || f.rec === 'ponctuel') && whenField}
        {(isNew || more || !env) && dayField}
        {(isNew || more || item?.maybe) && categoryExtra}
        {!isNew && more && categoryField}
        {!isNew && !more && <button type="button" onClick={() => setMore(true)} className="mb-3 w-full min-h-[44px] text-[14px] font-bold text-accent">Plus d'options</button>}
        <PrimaryBtn type="submit" disabled={!valid}>{isNew ? 'Ajouter' : 'Enregistrer'}</PrimaryBtn>
        {!isNew && <ConfirmDelete label="Supprimer cette ligne" onConfirm={del} />}
      </form>
    </Sheet>
  );
}

/* ---------- Paie d'un mois ---------- */
export function SalarySheet() {
  const { state, updateUndoable, sheet, closeSheet } = useApp();
  const open = sheet?.type === 'salary';
  const key = sheet?.data?.key;
  const [txt, setTxt] = useState('');
  useEffect(() => { if (open) setTxt(toInput(salaryAt(state, key))); }, [open]); // eslint-disable-line
  if (!open) return null;
  const save = (e) => {
    e.preventDefault();
    if (!txt.trim()) return;
    updateUndoable((s) => ({ ...s, settings: setSalaryAt(s.settings, key, parseAmount(txt)) }), 'Paie mise à jour', 'good');
    closeSheet();
  };
  const next = (state.settings.salaryChanges || []).map((c) => c.from).filter((k) => k > key).sort()[0];
  return (
    <Sheet open={open} onClose={closeSheet} title={`Paie de ${monthLabel(key).toLowerCase()}`}>
      <form onSubmit={save}>
        <Field label="Montant reçu (€)" hint={next ? `Compte jusqu'à la paie prévue en ${monthLabel(next).toLowerCase()}.` : 'Compte aussi pour les mois suivants.'}>
          <input id="sal-amount" inputMode="decimal" value={txt} onChange={(e) => setTxt(e.target.value)} placeholder="0,00" className="input num w-full !text-[24px] font-bold" />
        </Field>
        <PrimaryBtn type="submit" disabled={!txt.trim()}>Enregistrer</PrimaryBtn>
      </form>
    </Sheet>
  );
}

/* ---------- Argent réel : solde du compte + argent de côté ---------- */
export function CashSheet() {
  const { state, updateUndoable, sheet, closeSheet } = useApp();
  const open = sheet?.type === 'cash';
  const [bank, setBank] = useState('');
  const [aside, setAside] = useState('');
  const [wallet, setWallet] = useState('');
  const [week, setWeek] = useState('');
  useEffect(() => {
    if (!open) return;
    setWeek(toInput(state.weekly?.amount));
    setBank(state.cash ? toInput(bankNow(state)) : '');
    setAside(toInput(asideGuess(state)));
    setWallet(toInput(Math.max(0, walletNow(state))));
  }, [open]); // eslint-disable-line
  if (!open) return null;
  // parseAmount ignore le signe : un compte à découvert se saisit avec un moins.
  const bankValue = (/^\s*[-−]/.test(bank) ? -1 : 1) * Math.abs(parseAmount(bank));
  const save = (e) => {
    e.preventDefault();
    if (!bank.trim()) return;
    const w = parseAmount(week);
    updateUndoable((s) => {
      const next = setCash(s, { bank: bankValue, aside: parseAmount(aside), wallet: parseAmount(wallet), at: todayDayKey() });
      return s.weekly && w > 0 && w !== s.weekly.amount ? setWeekly(next, w) : next;
    }, 'Ton argent est à jour', 'good');
    closeSheet();
  };
  return (
    <Sheet open={open} onClose={closeSheet} title="Mon argent aujourd'hui">
      <form onSubmit={save}>
        <Field label="Sur mon compte (€)" hint="Le solde affiché par ta banque.">
          <input id="cash-bank" inputMode="text" value={bank} onChange={(e) => setBank(e.target.value)} placeholder="0,00" className="input num w-full !text-[24px] font-bold" />
        </Field>
        <Field label="En liquide (€)" hint="Tes espèces à dépenser. Une dépense notée « En liquide » les fait baisser.">
          <input id="cash-wallet" inputMode="decimal" value={wallet} onChange={(e) => setWallet(e.target.value)} placeholder="0" className="input num w-full !text-[24px] font-bold" />
        </Field>
        <Field label="De côté pour mes projets (€)" hint="Autre banque, épargne… l'argent que tu ne comptes pas dépenser au quotidien.">
          <input id="cash-aside" inputMode="decimal" value={aside} onChange={(e) => setAside(e.target.value)} placeholder="0" className="input num w-full !text-[24px] font-bold" />
        </Field>
        {state.weekly && (
          <Field label="Mes dépenses perso par semaine (€)" hint="Le montant à ne pas dépasser, affiché sur l'accueil.">
            <input id="cash-week" inputMode="decimal" value={week} onChange={(e) => setWeek(e.target.value)} placeholder="0" className="input num w-full !text-[24px] font-bold" />
          </Field>
        )}
        <PrimaryBtn type="submit" disabled={!bank.trim()}>Enregistrer</PrimaryBtn>
      </form>
    </Sheet>
  );
}

/* ---------- Cagnotte ---------- */
export function PotSheet() {
  const { state, update, notify, sheet, closeSheet } = useApp();
  const open = sheet?.type === 'pot';
  const pot = sheet?.data;
  const isNew = !pot?.id;
  const [f, setF] = useState({});
  useEffect(() => {
    if (open) setF({ name: pot.name || '', pct: pot.pct ?? 10, target: toInput(pot.target), deadline: pot.deadline || '', initial: toInput(pot.initial) });
  }, [open]); // eslint-disable-line
  const months = monthRange(state.settings.startMonth, 60);
  const save = (e) => {
    e.preventDefault();
    if (!f.name?.trim()) return;
    const data = { name: f.name.trim(), pct: Number(f.pct) || 0, target: parseAmount(f.target) || null, deadline: f.deadline || null, initial: parseAmount(f.initial) };
    update((s) => ({ ...s, pots: isNew ? [...s.pots, { id: uid(), ...data }] : s.pots.map((x) => (x.id === pot.id ? { ...x, ...data } : x)) }));
    notify(isNew ? 'Cagnotte créée' : 'Cagnotte mise à jour');
    closeSheet();
  };
  return (
    <Sheet open={open} onClose={closeSheet} title={isNew ? 'Nouvelle cagnotte' : 'Cagnotte'}>
      <form onSubmit={save}>
        <Field label="Nom"><input id="pot-name" value={f.name || ''} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Ex : Voyage au Japon" className="input w-full" /></Field>
        <Field label={`Part de l'épargne mensuelle : ${f.pct ?? 0} %`}>
          <input id="pot-pct" type="range" min="0" max="100" step="5" value={f.pct ?? 0} onChange={(e) => setF({ ...f, pct: Number(e.target.value) })} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Objectif (€)"><input id="pot-target" inputMode="decimal" value={f.target || ''} onChange={(e) => setF({ ...f, target: e.target.value })} placeholder="Facultatif" className="input num w-full" /></Field>
          <Field label="Déjà de côté (€)"><input id="pot-initial" inputMode="decimal" value={f.initial || ''} onChange={(e) => setF({ ...f, initial: e.target.value })} placeholder="0" className="input num w-full" /></Field>
        </div>
        <Field label="Pour quand ?" hint="Avec une date, l'appli calcule ce qu'il faut mettre de côté chaque mois.">
          <MonthSelect id="pot-deadline" value={f.deadline} onChange={(v) => setF({ ...f, deadline: v || '' })} months={months} labelFn={monthLabel} allowEmpty emptyLabel="Pas de date" />
        </Field>
        <PrimaryBtn type="submit" disabled={!f.name?.trim()}>{isNew ? 'Créer' : 'Enregistrer'}</PrimaryBtn>
        {!isNew && <ConfirmDelete label="Supprimer la cagnotte" onConfirm={() => { update((s) => ({ ...s, pots: s.pots.filter((x) => x.id !== pot.id) })); notify('Cagnotte supprimée'); closeSheet(); }} />}
      </form>
    </Sheet>
  );
}

/* ---------- Compte d'épargne ---------- */
const PRESETS = [
  { kind: 'livret-a', name: 'Livret A', regulated: true },
  { kind: 'ldds', name: 'LDDS', regulated: true },
  { kind: 'livret', name: 'Livret bancaire', rate: 0 },
  { kind: 'epargne', name: 'Épargne libre', rate: 0 },
];
export function AccountSheet() {
  const { state, update, notify, sheet, closeSheet } = useApp();
  const open = sheet?.type === 'account';
  const acc = sheet?.data;
  const isNew = !acc?.id;
  const [f, setF] = useState({});
  const livretRate = state.settings.livretRate ?? LIVRET_A_RATE;
  const presetRate = (p) => (p.regulated ? livretRate : p.rate);
  useEffect(() => {
    if (open) setF({ name: acc.name || '', kind: acc.kind || 'livret-a', balance: toInput(acc.balance ?? ''), rate: toInput(acc.rate ?? (isNew ? livretRate : 0)), share: acc.share ?? (isNew ? 0 : 100) });
  }, [open]); // eslint-disable-line
  const save = (e) => {
    e.preventDefault();
    if (!f.name?.trim()) return;
    const data = { name: f.name.trim(), kind: f.kind, balance: parseAmount(f.balance), rate: parseAmount(f.rate), share: Number(f.share) || 0 };
    update((s) => ({ ...s, accounts: isNew ? [...s.accounts, { id: uid(), ...data }] : s.accounts.map((x) => (x.id === acc.id ? { ...x, ...data } : x)) }));
    notify(isNew ? 'Compte ajouté' : 'Compte mis à jour');
    closeSheet();
  };
  return (
    <Sheet open={open} onClose={closeSheet} title={isNew ? 'Nouveau compte' : 'Compte'}>
      <form onSubmit={save}>
        {isNew && (
          <div className="mb-3 grid grid-cols-2 gap-2">
            {PRESETS.map((p) => (
              <button type="button" key={p.kind} onClick={() => setF({ ...f, kind: p.kind, name: p.name, rate: toInput(presetRate(p)) })}
                className={`min-h-[52px] rounded-xl border px-3 text-left ${f.kind === p.kind ? 'border-accent bg-accent/10' : 'border-line bg-card2'}`}>
                <div className="text-[14px] font-semibold">{p.name}</div><div className="text-[12px] text-muted num">{presetRate(p) ? `${toInput(presetRate(p))} %` : 'Sans intérêts'}</div>
              </button>
            ))}
          </div>
        )}
        <Field label="Nom"><input id="acc-name" value={f.name || ''} onChange={(e) => setF({ ...f, name: e.target.value })} className="input w-full" /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label={`Solde début ${monthLabel(state.settings.startMonth).toLowerCase()}`}><input id="acc-balance" inputMode="decimal" value={f.balance || ''} onChange={(e) => setF({ ...f, balance: e.target.value })} placeholder="0" className="input num w-full" /></Field>
          <Field label="Taux annuel (%)"><input id="acc-rate" inputMode="decimal" value={f.rate || ''} onChange={(e) => setF({ ...f, rate: e.target.value })} placeholder="0" className="input num w-full" /></Field>
        </div>
        <Field label={`Part de l'épargne versée ici : ${f.share ?? 0} %`} hint="Les parts de tous les comptes sont ramenées à 100 % automatiquement.">
          <input id="acc-share" type="range" min="0" max="100" step="5" value={f.share ?? 0} onChange={(e) => setF({ ...f, share: Number(e.target.value) })} />
        </Field>
        <PrimaryBtn type="submit" disabled={!f.name?.trim()}>{isNew ? 'Ajouter' : 'Enregistrer'}</PrimaryBtn>
        {!isNew && state.accounts.length > 1 && <ConfirmDelete label="Supprimer le compte" onConfirm={() => { update((s) => ({ ...s, accounts: s.accounts.filter((x) => x.id !== acc.id) })); notify('Compte supprimé'); closeSheet(); }} />}
      </form>
    </Sheet>
  );
}

/* ---------- Clôture du mois ---------- */
export function CloseSheet() {
  const { state, update, notify, sheet, closeSheet } = useApp();
  const open = sheet?.type === 'close';
  const key = sheet?.data?.key;
  // Par défaut, ce qui n'est pas coché revient le mois suivant.
  const [assume, setAssume] = useState(false);
  useEffect(() => { if (open) setAssume(false); }, [open]);
  if (!open || !key) return null;
  const snap = buildClosing(state, key, { assumeUnpaid: assume });
  const names = new Map(state.items.map((i) => [i.id, i]));
  const unpaid = state.items.filter((i) => snap.assumed.includes(i.id) || (!assume && i.cat !== 'revenu' && i.cat !== 'epargne' && !isEnvelope(i) && itemApplies(i, key) && !state.paid[`${key}:${i.id}`]));
  const sh = shares(state.accounts);
  const confirm = () => {
    update((s) => ({ ...s, months: { ...s.months, [key]: snap } }));
    if (snap.saved > 0) confetti({ y: window.innerHeight * 0.4, count: 110, power: 1.5, spread: 1.7 });
    notify(snap.saved > 0 ? `${monthLabel(key)} clôturé : +${eur(snap.saved, 0)} épargnés !` : `${monthLabel(key)} clôturé`, snap.saved > 0 ? 'party' : 'info');
    closeSheet();
  };
  const diff = snap.saved - snap.planned.saved;
  return (
    <Sheet open={open} onClose={closeSheet} title={`Clôturer ${monthLabel(key).toLowerCase()}`}>
      <div className="applecard p-4 mb-4">
        <div className="text-[13px] text-muted">Épargné ce mois</div>
        <AnimatedNumber value={snap.saved} format={(v) => eur(v)} className={`num block text-[36px] font-extrabold leading-none mt-1 ${snap.saved < 0 ? 'text-bad' : ''}`} />
        <div className={`num mt-1 text-[13px] ${diff >= 0 ? 'text-good' : 'text-bad'}`}>{diff >= 0 ? '+' : ''}{eur(diff)} par rapport au prévu ({eur(snap.planned.saved)})</div>
      </div>
      <div className="card divide-y divide-line mb-4 text-[15px]">
        <div className="flex justify-between px-4 py-3"><span className="text-muted">Revenus reçus</span><span className="num font-semibold">{eur(snap.income)}</span></div>
        <div className="flex justify-between px-4 py-3"><span className="text-muted">Dépenses</span><span className="num font-semibold">{eur(snap.spent)}</span></div>
        {snap.carryOut > 0 && <div className="flex justify-between px-4 py-3"><span className="text-muted">Reporté au mois suivant</span><span className="num font-semibold">{eur(snap.carryOut)}</span></div>}
      </div>
      {unpaid.length > 0 && (
        <div className="mb-4 rounded-2xl border border-warn/30 bg-warn/10 p-4">
          <div className="text-[14px] text-warn font-semibold mb-1">{unpaid.length} échéance{unpaid.length > 1 ? 's' : ''} non cochée{unpaid.length > 1 ? 's' : ''}</div>
          <div className="text-[13px] text-muted mb-3">{unpaid.map((u) => u.name).join(', ')}</div>
          <Segmented value={assume ? 'yes' : 'no'} onChange={(v) => setAssume(v === 'yes')} options={[{ value: 'no', label: 'Reporter' }, { value: 'yes', label: 'Déjà payées' }]} />
        </div>
      )}
      {snap.missingIncomes.length > 0 && (
        <div className="mb-4 rounded-2xl border border-line p-4 text-[13px] text-muted">
          Non reçu, donc non compté : {snap.missingIncomes.map((id) => names.get(id)?.name).join(', ')}. Il restera à cocher le mois suivant.
        </div>
      )}
      {state.accounts.length > 1 && snap.saved > 0 && (
        <div className="mb-4 text-[13px] text-muted px-1">Réparti : {state.accounts.map((a, i) => `${a.name} ${eur(snap.saved * sh[i], 0)}`).join(' · ')}</div>
      )}
      <PrimaryBtn onClick={confirm}><Lock size={18} /> Clôturer le mois</PrimaryBtn>
      <p className="mt-2 text-[12px] text-faint text-center">Tu pourras rouvrir ce mois tant que le suivant n'est pas clôturé.</p>
    </Sheet>
  );
}

export function AllSheets() {
  return (<><ExpenseSheet /><SalarySheet /><CashSheet /><ExpensesListSheet /><ItemSheet /><PotSheet /><AccountSheet /><CloseSheet /><BankImportSheet /><PasteSheet /></>);
}
