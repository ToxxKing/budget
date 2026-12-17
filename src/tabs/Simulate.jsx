import { useMemo, useRef, useState } from 'react';
import { CheckCircle2, AlertTriangle, XCircle, Plus, RotateCcw, Save, Wand2, Trash2, Pencil, Check, X, ShoppingBag, SlidersHorizontal, GitCompare, ArrowRight } from 'lucide-react';
import { useApp } from '../lib/store';
import { CATS } from '../lib/defaults';
import { eur, parseAmount, uid } from '../lib/format';
import { addMonths, monthDiff, monthLabel, monthRange, monthShort } from '../lib/dates';
import { horizonLabel, firstOpenMonth, isEnvelope, itemApplies, salaryAt, scenarioStats, simulatePurchase } from '../lib/engine';
import { LineChart } from '../components/charts';
import { AnimatedNumber } from '../components/motion';
import { Segmented, MonthSelect } from '../components/ui';
import { confetti, confettiFrom, reducedMotion } from '../lib/fx';

const COLORS = ['#ff7ab8', '#3ee0a1', '#ffc24b', '#5ee0ff', '#c4a1ff', '#ff8a5c'];
const dateTxt = (k) => (k === 'atteint' ? 'Déjà atteint' : k ? monthLabel(k) : 'Jamais');

/** Écrit un scénario dans le vrai budget. */
function applyToBudget(state, sc) {
  const removed = new Set(sc.removed || []);
  const amounts = sc.amounts || {};
  const items = state.items.filter((i) => !removed.has(i.id)).map((i) => (amounts[i.id] != null ? { ...i, amount: amounts[i.id] } : i));
  for (const x of sc.extra || []) items.push({ ...x, id: uid() });
  const open = firstOpenMonth(state);
  let settings = state.settings;
  if (sc.salary != null && sc.salary !== salaryAt(state, sc.salaryFrom || open)) {
    if (!sc.salaryFrom || sc.salaryFrom <= open) settings = { ...settings, salary: sc.salary };
    else settings = { ...settings, salaryChanges: [...(settings.salaryChanges || []).filter((c) => c.from !== sc.salaryFrom), { from: sc.salaryFrom, amount: sc.salary }] };
  }
  const withdrawals = [...(state.withdrawals || []), ...(sc.withdrawals || []).map((w) => ({ ...w, id: uid() }))];
  return { ...state, items, settings, withdrawals };
}

function Delta({ v, fmt = (x) => eur(x, 0), good = 'up', suffix = '' }) {
  if (!v || Math.abs(v) < 0.5) return <span className="text-faint">=</span>;
  const pos = v > 0;
  const ok = good === 'up' ? pos : !pos;
  return <span className={ok ? 'text-good' : 'text-bad'}>{pos ? '+' : '−'}{fmt(Math.abs(v))}{suffix}</span>;
}

/* ====================== « Je peux me l'acheter ? » ====================== */
function Purchase() {
  const { state, updateUndoable } = useApp();
  const [price, setPrice] = useState('');
  const [name, setName] = useState('');
  const [mode, setMode] = useState('now');
  const [n, setN] = useState(3);
  const p = parseAmount(price);
  const r = useMemo(() => (p > 0 ? simulatePurchase(state, { price: p, mode, n, name: name.trim() || 'Achat' }) : null), [state, p, mode, n, name]);
  const series = useMemo(() => {
    if (!r) return null;
    return { base: scenarioStats(state, null).series, sim: scenarioStats(state, r.scenario).series };
  }, [state, r]);
  const tone = r?.verdict === 'ok' ? { c: 'var(--good)', I: CheckCircle2, bg: 'rgba(62,224,161,.12)' } : r?.verdict === 'warn' ? { c: 'var(--warn)', I: AlertTriangle, bg: 'rgba(255,194,75,.12)' } : { c: 'var(--bad)', I: XCircle, bg: 'rgba(248,113,113,.12)' };
  const add = (ev) => {
    const label = name.trim() || 'Achat';
    updateUndoable((s) => applyToBudget(s, r.scenario), mode === 'savings' ? `${label} : ${eur(p)} retirés de l'épargne` : `${label} ajouté au budget`, 'good');
    if (r.verdict === 'ok') confettiFrom(ev.currentTarget, { count: 30 });
    setPrice(''); setName('');
  };

  return (
    <div>
      <section className="card p-4 mb-3">
        <label htmlFor="buy-price" className="block text-[13px] text-muted mb-1">Combien ça coûte ?</label>
        <div className="flex items-baseline gap-1">
          <input id="buy-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0" autoComplete="off"
            className="num bg-transparent text-[44px] font-extrabold leading-none w-full min-w-0 focus:outline-none placeholder:text-faint" />
          <span className="num text-[30px] font-bold text-muted">€</span>
        </div>
        <input id="buy-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="C'est quoi ? (ex : AirPods)" className="input w-full mt-3" />
        <div className="mt-3">
          <Segmented value={mode} onChange={setMode} options={[{ value: 'now', label: 'Ce mois-ci' }, { value: 'savings', label: "Sur l'épargne" }, { value: 'split', label: 'En plusieurs fois' }]} />
        </div>
        {mode === 'split' && (
          <div className="mt-3 flex gap-2 overflow-x-auto no-scrollbar">
            {[2, 3, 4, 6, 10, 12].map((x) => (
              <button key={x} onClick={() => setN(x)} aria-pressed={n === x} className={`press shrink-0 min-h-[40px] px-4 rounded-full text-[14px] font-semibold border ${n === x ? 'bg-fg text-bg border-fg' : 'bg-card2 border-line text-muted'}`}>{x} fois</button>
            ))}
          </div>
        )}
        {!p && <div className="mt-3 flex flex-wrap gap-2">{[50, 150, 400, 900].map((v) => <button key={v} onClick={() => setPrice(String(v))} className="press min-h-[36px] px-3 rounded-full bg-card2 border border-line text-[13px] num text-muted">{v} €</button>)}</div>}
      </section>

      {r && (
        <>
          <section key={`${r.verdict}-${mode}`} className="rounded-[22px] p-4 mb-3 pop" style={{ background: tone.bg, border: `1px solid ${tone.c}` , animationDuration: '.4s' }}>
            <div className="flex items-center gap-3">
              <tone.I size={30} style={{ color: tone.c }} className="shrink-0" />
              <div><div className="text-[19px] font-extrabold leading-tight">{r.title}</div><div className="text-[14px] text-muted mt-0.5">{r.detail}</div></div>
            </div>
          </section>

          <section className="card p-4 mb-3 space-y-3 text-[14px]">
            {mode !== 'savings' ? (
              <>
                <Line label={`Reste libre ${monthShort(r.key)}`} a={r.freeBefore} b={r.freeAfter} />
                <Line label="Épargne du mois" a={r.savedBefore} b={r.savedAfter} />
                {mode === 'split' && <div className="text-muted">Soit <b className="text-fg num">{eur(r.per)}</b> par mois pendant {n} mois.</div>}
              </>
            ) : <Line label="Capital aujourd'hui" a={r.capitalNow} b={r.capitalAfter} />}
            <Line label={`Capital ${horizonLabel().toLowerCase()}`} a={r.endBefore} b={r.endAfter} />
            {r.paliers.filter((x) => x.before !== 'atteint').map((x) => (
              <div key={x.v} className="flex items-center justify-between gap-2">
                <span className="text-muted">Palier {eur(x.v)}</span>
                <span className="num text-right">{dateTxt(x.before)} {x.delay ? <><ArrowRight size={13} className="inline text-faint" /> <b className={x.delay > 0 ? 'text-warn' : 'text-good'}>{dateTxt(x.after)}</b></> : <span className="text-good">· inchangé</span>}</span>
              </div>
            ))}
          </section>

          {series && (
            <section className="card p-4 mb-3">
              <div className="text-[13px] text-muted mb-1 flex gap-4"><span className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-accent" />Sans l'achat</span><span className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-warn" />Avec</span></div>
              <LineChart base={series.base} sim={series.sim} />
            </section>
          )}

          <button onClick={add} className="press min-h-[54px] w-full rounded-2xl bg-accent text-accent-ink font-bold text-[16px] flex items-center justify-center gap-2">
            <Plus size={20} strokeWidth={2.6} /> {mode === 'savings' ? "Je l'achète, retirer de l'épargne" : 'Je l\'achète, ajouter au budget'}
          </button>
          <p className="mt-2 text-[12px] text-faint text-center px-4">{mode === 'savings' ? "Le retrait apparaîtra dans l'onglet Épargne." : `Crée ${mode === 'split' ? `${n} lignes ponctuelles` : 'une ligne ponctuelle'} dans « Dettes ». Tu pourras annuler.`}</p>
        </>
      )}
    </div>
  );
}

function Line({ label, a, b }) {
  const d = b - a;
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-muted min-w-0 truncate">{label}</span>
      <span className="num text-right shrink-0">
        <span className="text-faint">{eur(a, 0)}</span> <ArrowRight size={13} className="inline text-faint" /> <b className={b < 0 ? 'text-bad' : ''}>{eur(b, 0)}</b> <span className="text-[12px]"><Delta v={d} /></span>
      </span>
    </div>
  );
}

/* ====================== Bac à sable ====================== */
const emptyDraft = () => ({ salary: null, salaryFrom: null, amounts: {}, removed: [], extra: [] });

function Sandbox({ draft, setDraft, editingId, onSaved }) {
  const { state, update, updateUndoable, notify } = useApp();
  const open = firstOpenMonth(state);
  const key = addMonths(open, 1);
  const base = useMemo(() => scenarioStats(state, null), [state]);
  const cur = useMemo(() => scenarioStats(state, draft), [state, draft]);
  const [saving, setSaving] = useState(false);
  const [scName, setScName] = useState('');
  const [confirmApply, setConfirmApply] = useState(false);
  const [newLine, setNewLine] = useState(null);
  const months = monthRange(open, 24);
  const dirty = draft.salary != null || Object.keys(draft.amounts).length || draft.removed.length || draft.extra.length;
  const editing = state.scenarios.find((s) => s.id === editingId);

  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const setAmount = (id, v) => setDraft((d) => ({ ...d, amounts: { ...d.amounts, [id]: v } }));
  const toggle = (id) => setDraft((d) => ({ ...d, removed: d.removed.includes(id) ? d.removed.filter((x) => x !== id) : [...d.removed, id] }));
  const salary = draft.salary ?? salaryAt(state, key);
  const lines = state.items.filter((i) => i.rec === 'mensuel' && itemApplies(i, key) && i.cat !== 'revenu');
  const groups = [['fixe', 'Charges fixes'], ['vie', 'Vie courante'], ['shopping', 'Shopping'], ['epargne', 'Épargne']];
  const save = () => {
    const name = scName.trim() || editing?.name || `Scénario ${state.scenarios.length + 1}`;
    if (editing) update((s) => ({ ...s, scenarios: s.scenarios.map((x) => (x.id === editing.id ? { ...x, ...draft, name } : x)) }));
    else update((s) => ({ ...s, scenarios: [...s.scenarios, { id: uid(), name, color: COLORS[s.scenarios.length % COLORS.length], ...draft }] }));
    notify(`« ${name} » enregistré`, 'good');
    setSaving(false); setScName('');
    onSaved?.();
  };
  const apply = (ev) => {
    updateUndoable((s) => applyToBudget(s, draft), 'Budget mis à jour avec ces réglages', 'party');
    confettiFrom(ev.currentTarget, { count: 40 });
    setDraft(emptyDraft()); setConfirmApply(false);
  };

  return (
    <div>
      {/* Résultats en direct, collés en haut */}
      <div className="sticky z-20 -mx-4 px-4 pt-2 pb-3 bg-bg/90 backdrop-blur-xl" style={{ top: 'env(safe-area-inset-top, 0px)' }}>
        <div className="applecard p-3 grid grid-cols-3 gap-2 text-center">
          <div><div className="text-[11px] text-muted">Épargne/mois</div><AnimatedNumber value={cur.saved} duration={350} format={(v) => eur(v, 0)} className="num block text-[18px] font-extrabold" /><div className="num text-[11px]"><Delta v={cur.saved - base.saved} /></div></div>
          <div><div className="text-[11px] text-muted">10 000 €</div><div className="text-[15px] font-extrabold leading-[27px]">{cur.reach10k === 'atteint' ? 'Atteint' : cur.reach10k ? monthShort(cur.reach10k) : 'Jamais'}</div>
            <div className="num text-[11px]">{base.reach10k && cur.reach10k && base.reach10k !== 'atteint' && cur.reach10k !== 'atteint' ? <Delta v={monthDiff(base.reach10k, cur.reach10k)} fmt={(x) => `${x} mois`} good="down" /> : <span className="text-faint">=</span>}</div></div>
          <div><div className="text-[11px] text-muted">{horizonLabel()}</div><AnimatedNumber value={cur.end} duration={350} format={(v) => eur(v, 0)} className="num block text-[18px] font-extrabold" /><div className="num text-[11px]"><Delta v={cur.end - base.end} /></div></div>
        </div>
        <div className="mt-1.5 text-[11px] text-faint text-center">{editing ? `Tu modifies « ${editing.name} »` : 'Rien ne change dans ton vrai budget tant que tu n\'appliques pas.'}</div>
      </div>

      <section className="card p-4 mb-3">
        <div className="flex items-center justify-between mb-1"><span className="text-[15px] font-semibold">Salaire net</span><span className="num text-[17px] font-bold">{eur(salary)}</span></div>
        <input id="sb-salary" type="range" min="1000" max="4500" step="50" value={salary} onChange={(e) => set({ salary: Number(e.target.value) })} aria-label="Salaire simulé" />
        <div className="flex items-center gap-2 text-[13px] text-muted">
          <span className="shrink-0">À partir de</span>
          <div className="flex-1"><MonthSelect id="sb-from" value={draft.salaryFrom || open} onChange={(v) => set({ salaryFrom: v })} months={months} labelFn={monthLabel} /></div>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {[[-10, '−10 %'], [5, '+5 %'], [10, '+10 %'], [20, '+20 %']].map(([pc, l]) => (
            <button key={l} onClick={() => set({ salary: Math.round((state.settings.salary * (1 + pc / 100)) / 10) * 10 })} className="press min-h-[34px] px-3 rounded-full bg-card2 border border-line text-[13px]">{l}</button>
          ))}
        </div>
      </section>

      {groups.map(([cat, label]) => {
        const ls = lines.filter((i) => i.cat === cat);
        if (!ls.length) return null;
        return (
          <section key={cat} className="card p-4 mb-3">
            <div className="text-[13px] font-semibold mb-1" style={{ color: CATS[cat].color }}>{label}</div>
            {ls.map((it) => {
              const off = draft.removed.includes(it.id);
              const v = draft.amounts[it.id] ?? it.amount;
              const max = Math.max(it.amount * 2, it.amount + 200, 100);
              return (
                <div key={it.id} className={`py-1.5 ${off ? 'opacity-40' : ''}`}>
                  <div className="flex items-center gap-2 min-h-[36px]">
                    <button onClick={() => toggle(it.id)} role="switch" aria-checked={!off} aria-label={`${off ? 'Remettre' : 'Retirer'} ${it.name}`}
                      className={`relative h-[26px] w-[44px] shrink-0 rounded-full transition-colors ${off ? 'bg-line2' : ''}`} style={!off ? { background: CATS[cat].color } : undefined}>
                      <span className="absolute top-[3px] h-5 w-5 rounded-full bg-white shadow transition-all" style={{ left: off ? 3 : 21 }} />
                    </button>
                    <span className={`flex-1 min-w-0 truncate text-[14px] ${off ? 'line-through' : ''}`}>{it.name}</span>
                    <span className="num text-[15px] font-semibold">{eur(off ? 0 : v)}</span>
                    {v !== it.amount && !off && <span className="num text-[11px]"><Delta v={v - it.amount} good={cat === 'epargne' ? 'up' : 'down'} /></span>}
                  </div>
                  {!off && <input type="range" min="0" max={max} step="5" value={v} onChange={(e) => setAmount(it.id, Number(e.target.value))} aria-label={`Montant simulé ${it.name}`} />}
                </div>
              );
            })}
          </section>
        );
      })}

      <section className="card p-4 mb-3">
        <div className="text-[15px] font-semibold mb-2">Nouvelles lignes</div>
        {draft.extra.map((x, i) => (
          <div key={i} className="flex items-center gap-2 min-h-[40px] text-[14px]">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: CATS[x.cat].color }} />
            <span className="flex-1 truncate">{x.name}{x.from ? <span className="text-faint"> · dès {monthShort(x.from)}</span> : null}</span>
            <span className={`num font-semibold ${x.cat === 'revenu' ? 'text-good' : ''}`}>{x.cat === 'revenu' ? '+' : '−'}{eur(x.amount)}</span>
            <button onClick={() => set({ extra: draft.extra.filter((_, j) => j !== i) })} className="tap grid place-items-center text-faint -mr-2" aria-label="Retirer"><X size={16} /></button>
          </div>
        ))}
        {newLine ? (
          <div className="mt-2 space-y-2">
            <Segmented value={newLine.cat} onChange={(v) => setNewLine({ ...newLine, cat: v })} options={[{ value: 'fixe', label: 'Charge' }, { value: 'revenu', label: 'Revenu' }, { value: 'epargne', label: 'Épargne' }]} />
            <div className="flex gap-2">
              <input id="sb-new-name" value={newLine.name} onChange={(e) => setNewLine({ ...newLine, name: e.target.value })} placeholder={newLine.cat === 'revenu' ? 'Ex : Freelance' : 'Ex : Crédit voiture'} className="input flex-1 min-w-0" />
              <input id="sb-new-amount" value={newLine.amount} onChange={(e) => setNewLine({ ...newLine, amount: e.target.value })} inputMode="decimal" placeholder="€/mois" className="input w-[96px] num" />
            </div>
            <MonthSelect id="sb-new-from" value={newLine.from} onChange={(v) => setNewLine({ ...newLine, from: v })} months={months} labelFn={(m) => `À partir de ${monthLabel(m).toLowerCase()}`} />
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => setNewLine(null)} className="press min-h-[44px] rounded-xl bg-card2 border border-line text-[14px]">Annuler</button>
              <button disabled={!newLine.name.trim() || !parseAmount(newLine.amount)} onClick={() => { set({ extra: [...draft.extra, { name: newLine.name.trim(), amount: parseAmount(newLine.amount), cat: newLine.cat, rec: 'mensuel', from: newLine.from }] }); setNewLine(null); }}
                className="press min-h-[44px] rounded-xl bg-accent text-accent-ink font-semibold text-[14px] disabled:opacity-40">Ajouter</button>
            </div>
          </div>
        ) : (
          <button onClick={() => setNewLine({ name: '', amount: '', cat: 'fixe', from: key })} className="w-full min-h-[44px] flex items-center gap-2 text-[15px] text-accent"><Plus size={18} /> Charge, revenu ou épargne en plus</button>
        )}
      </section>

      {saving ? (
        <div className="card p-3 mb-3 flex gap-2">
          <input id="sb-name" autoFocus value={scName} onChange={(e) => setScName(e.target.value)} placeholder={editing?.name || 'Nom du scénario'} className="input flex-1 min-w-0" onKeyDown={(e) => e.key === 'Enter' && save()} />
          <button onClick={save} className="press tap px-4 rounded-xl bg-accent text-accent-ink font-semibold">OK</button>
        </div>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => setDraft(emptyDraft())} disabled={!dirty} className="press min-h-[50px] rounded-2xl bg-card2 border border-line text-[15px] flex items-center justify-center gap-2 disabled:opacity-40"><RotateCcw size={17} /> Réinitialiser</button>
        <button onClick={() => (saving ? save() : setSaving(true))} disabled={!dirty} className="press min-h-[50px] rounded-2xl bg-card2 border border-line text-[15px] flex items-center justify-center gap-2 disabled:opacity-40"><Save size={17} /> {editing ? 'Mettre à jour' : 'Enregistrer'}</button>
      </div>
      {confirmApply ? (
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button onClick={() => setConfirmApply(false)} className="press min-h-[52px] rounded-2xl bg-card2 border border-line text-[15px]">Annuler</button>
          <button onClick={apply} className="press min-h-[52px] rounded-2xl bg-good text-black font-bold text-[15px]">Oui, appliquer</button>
        </div>
      ) : (
        <button onClick={() => setConfirmApply(true)} disabled={!dirty} className="press mt-2 min-h-[54px] w-full rounded-2xl bg-accent text-accent-ink font-bold text-[16px] flex items-center justify-center gap-2 disabled:opacity-40"><Check size={19} strokeWidth={2.6} /> Appliquer à mon vrai budget</button>
      )}
    </div>
  );
}

/* ====================== Comparaison de scénarios ====================== */
function MultiChart({ series }) {
  const W = 340, H = 220, P = { l: 40, r: 10, t: 12, b: 26 };
  const all = series.flatMap((s) => s.data.map((d) => d.capital));
  const maxV = Math.max(10000, ...all) * 1.05;
  const minV = Math.min(0, ...all);
  const n = series[0].data.length;
  const x = (i) => P.l + (n > 1 ? i / (n - 1) : 0) * (W - P.l - P.r);
  const y = (v) => P.t + (1 - (v - minV) / (maxV - minV)) * (H - P.t - P.b);
  const step = maxV > 20000 ? 10000 : maxV > 10000 ? 5000 : 2500;
  const ticks = []; for (let t = 0; t <= maxV; t += step) ticks.push(t);
  const [hover, setHover] = useState(null);
  const ref = useRef(null);
  const onMove = (e) => {
    const r = ref.current.getBoundingClientRect();
    const cx = ((e.touches ? e.touches[0].clientX : e.clientX) - r.left) * (W / r.width);
    setHover(Math.max(0, Math.min(n - 1, Math.round(((cx - P.l) / (W - P.l - P.r)) * (n - 1)))));
  };
  return (
    <div>
      <div className="min-h-[42px] text-[12px] num">
        {hover != null ? (
          <><div className="text-muted">{monthLabel(series[0].data[hover].key)}</div>
            <div className="flex flex-wrap gap-x-3">{series.map((s) => <span key={s.id} style={{ color: s.color }} className="font-semibold">{eur(s.data[hover].capital, 0)}</span>)}</div></>
        ) : <div className="text-faint pt-2">Touche le graphique pour comparer un mois</div>}
      </div>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto touch-none select-none" onMouseMove={onMove} onTouchStart={onMove} onTouchMove={onMove} onMouseLeave={() => setHover(null)} role="img" aria-label="Comparaison des projections">
        {ticks.map((t) => (
          <g key={t}><line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeDasharray={t ? '2 4' : '0'} />
            <text x={P.l - 6} y={y(t) + 4} textAnchor="end" fontSize="10" fill="var(--faint)">{t >= 1000 ? `${t / 1000}k` : t}</text></g>
        ))}
        <line x1={P.l} x2={W - P.r} y1={y(10000)} y2={y(10000)} stroke="#52525b" strokeDasharray="5 4" />
        {series.map((s, si) => (
          <path key={`${s.id}-${s.data.at(-1).capital}`} d={s.data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.capital).toFixed(1)}`).join(' ')} pathLength="1"
            className={reducedMotion() ? '' : 'draw'} style={{ animationDelay: `${si * 120}ms` }} fill="none" stroke={s.color} strokeWidth={si === 0 ? 2.5 : 2.2} strokeLinecap="round" strokeLinejoin="round" />
        ))}
        {series[0].data.map((d, i) => (i % 3 === 0 || i === n - 1) && <text key={d.key} x={x(i)} y={H - 8} textAnchor="middle" fontSize="9.5" fill="var(--faint)">{monthShort(d.key)}</text>)}
        {hover != null && <line x1={x(hover)} x2={x(hover)} y1={P.t} y2={H - P.b} stroke="#52525b" />}
        {hover != null && series.map((s) => <circle key={s.id} cx={x(hover)} cy={y(s.data[hover].capital)} r="4" fill={s.color} />)}
      </svg>
    </div>
  );
}

function presets(state) {
  const subs = state.items.filter((i) => i.rec === 'mensuel' && /ugc|canal|netflix|spotify|disney|deezer|prime|abonnement/i.test(i.name)).map((i) => i.id);
  const sorties = state.items.find((i) => isEnvelope(i));
  const sav = state.items.find((i) => i.cat === 'epargne');
  const open = firstOpenMonth(state);
  return [
    subs.length && { name: 'Sans abonnements', removed: subs },
    { name: 'Augmentation +10 %', salary: Math.round((state.settings.salary * 1.1) / 10) * 10, salaryFrom: addMonths(open, 3) },
    sorties && { name: `${sorties.name.split(' & ')[0]} +50 €`, amounts: { [sorties.id]: sorties.amount + 50 } },
    sav && { name: 'Épargne +200 €', amounts: { [sav.id]: sav.amount + 200 } },
    { name: 'Freelance 400 €/mois', extra: [{ name: 'Freelance', amount: 400, cat: 'revenu', rec: 'mensuel', from: addMonths(open, 1) }] },
  ].filter(Boolean);
}

function Scenarios({ onEdit }) {
  const { state, update, updateUndoable, notify } = useApp();
  const [hidden, setHidden] = useState([]);
  const [confirm, setConfirm] = useState(null);
  const base = useMemo(() => scenarioStats(state, null), [state]);
  const stats = useMemo(() => state.scenarios.map((sc) => ({ sc, st: scenarioStats(state, sc) })), [state]);
  const shown = [{ id: 'base', name: 'Budget actuel', color: '#8fa8ff', data: base.series }, ...stats.filter(({ sc }) => !hidden.includes(sc.id)).map(({ sc, st }) => ({ id: sc.id, name: sc.name, color: sc.color, data: st.series }))];
  const addPreset = (p, ev) => {
    update((s) => ({ ...s, scenarios: [...s.scenarios, { id: uid(), color: COLORS[s.scenarios.length % COLORS.length], salary: null, salaryFrom: null, amounts: {}, removed: [], extra: [], ...p }] }));
    confettiFrom(ev.currentTarget, { count: 16, power: 0.6 });
  };

  return (
    <div>
      <section className="card p-4 mb-3">
        <div className="text-[15px] font-semibold mb-2">Idées rapides</div>
        <div className="flex flex-wrap gap-2">
          {presets(state).map((p) => (
            <button key={p.name} onClick={(e) => addPreset(p, e)} disabled={state.scenarios.some((s) => s.name === p.name)}
              className="press min-h-[38px] px-3 rounded-full bg-card2 border border-line text-[13px] flex items-center gap-1.5 disabled:opacity-40"><Wand2 size={14} className="text-accent" /> {p.name}</button>
          ))}
        </div>
        <p className="mt-2 text-[12px] text-faint">Ou crée le tien dans le Bac à sable, puis « Enregistrer ».</p>
      </section>

      <section className="card p-4 mb-3">
        <MultiChart series={shown} />
      </section>

      <div className="space-y-2">
        <ScenarioCard name="Budget actuel" color="#8fa8ff" st={base} base={base} isBase />
        {stats.map(({ sc, st }) => (
          <ScenarioCard key={sc.id} name={sc.name} color={sc.color} st={st} base={base} visible={!hidden.includes(sc.id)}
            onToggle={() => setHidden((h) => (h.includes(sc.id) ? h.filter((x) => x !== sc.id) : [...h, sc.id]))}
            onEdit={() => onEdit(sc)}
            onDelete={() => updateUndoable((s) => ({ ...s, scenarios: s.scenarios.filter((x) => x.id !== sc.id) }), `« ${sc.name} » supprimé`)}
            confirming={confirm === sc.id} onAskApply={() => setConfirm(sc.id)} onCancelApply={() => setConfirm(null)}
            onApply={(ev) => { updateUndoable((s) => applyToBudget(s, sc), `« ${sc.name} » appliqué à ton budget`, 'party'); confetti({ y: window.innerHeight * 0.5, count: 80 }); setConfirm(null); }} />
        ))}
      </div>
      {state.scenarios.length === 0 && <p className="mt-3 text-[13px] text-muted px-1">Aucun scénario pour l'instant. Touche une idée rapide au-dessus pour voir la différence sur la courbe.</p>}
    </div>
  );
}

function ScenarioCard({ name, color, st, base, isBase, visible = true, onToggle, onEdit, onDelete, onApply, confirming, onAskApply, onCancelApply }) {
  const d10 = base.reach10k && st.reach10k && base.reach10k !== 'atteint' && st.reach10k !== 'atteint' ? monthDiff(base.reach10k, st.reach10k) : 0;
  return (
    <section className={`card p-4 transition-opacity ${visible ? '' : 'opacity-50'}`} style={{ borderColor: isBase ? undefined : `${color}55` }}>
      <div className="flex items-center gap-2 mb-3">
        <button onClick={onToggle} disabled={isBase} className="h-4 w-4 rounded-full shrink-0 border-2" style={{ background: visible ? color : 'transparent', borderColor: color }} aria-label={visible ? 'Masquer sur le graphique' : 'Afficher sur le graphique'} />
        <span className="flex-1 font-semibold text-[15px] truncate">{name}</span>
        {!isBase && <>
          <button onClick={onEdit} className="tap grid place-items-center text-muted -my-2" aria-label="Modifier"><Pencil size={16} /></button>
          <button onClick={onDelete} className="tap grid place-items-center text-muted -my-2 -mr-2" aria-label="Supprimer"><Trash2 size={16} /></button>
        </>}
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-card2 py-2"><div className="text-[11px] text-muted">Épargne/mois</div><div className="num font-bold">{eur(st.saved, 0)}</div>{!isBase && <div className="num text-[11px]"><Delta v={st.saved - base.saved} /></div>}</div>
        <div className="rounded-xl bg-card2 py-2"><div className="text-[11px] text-muted">10 000 €</div><div className="font-bold text-[14px] leading-6">{st.reach10k === 'atteint' ? 'Atteint' : st.reach10k ? monthShort(st.reach10k) : 'Jamais'}</div>{!isBase && <div className="num text-[11px]">{d10 ? <Delta v={d10} fmt={(x) => `${x} mois`} good="down" /> : <span className="text-faint">=</span>}</div>}</div>
        <div className="rounded-xl bg-card2 py-2"><div className="text-[11px] text-muted">{horizonLabel()}</div><div className="num font-bold">{eur(st.end, 0)}</div>{!isBase && <div className="num text-[11px]"><Delta v={st.end - base.end} /></div>}</div>
      </div>
      {!isBase && (confirming ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button onClick={onCancelApply} className="press min-h-[44px] rounded-xl bg-card2 border border-line text-[14px]">Annuler</button>
          <button onClick={onApply} className="press min-h-[44px] rounded-xl bg-good text-black font-bold text-[14px]">Oui, appliquer</button>
        </div>
      ) : (
        <button onClick={onAskApply} className="mt-3 w-full min-h-[44px] rounded-xl border border-line text-[14px] text-accent font-medium">Appliquer à mon budget</button>
      ))}
    </section>
  );
}

/* ====================== Onglet ====================== */
export default function Simulate() {
  const [mode, setMode] = useState('buy');
  const [draft, setDraft] = useState(emptyDraft());
  const [editingId, setEditingId] = useState(null);
  const edit = (sc) => {
    setDraft({ salary: sc.salary ?? null, salaryFrom: sc.salaryFrom ?? null, amounts: sc.amounts || {}, removed: sc.removed || [], extra: sc.extra || [] });
    setEditingId(sc.id); setMode('sandbox'); window.scrollTo({ top: 0 });
  };
  const tabs = [
    { value: 'buy', label: 'Achat', I: ShoppingBag },
    { value: 'sandbox', label: 'Bac à sable', I: SlidersHorizontal },
    { value: 'compare', label: 'Scénarios', I: GitCompare },
  ];
  return (
    <div>
      <header className="mb-3 pt-2">
        <div className="label mb-1">Tester avant de décider</div>
        <h1 className="text-[32px] leading-[1.05] font-extrabold tracking-tight">Simuler</h1>
      </header>
      <div className="mb-4 grid grid-cols-3 gap-1 rounded-2xl bg-card border border-line p-1" role="tablist">
        {tabs.map((t) => (
          <button key={t.value} role="tab" aria-selected={mode === t.value} onClick={() => { setMode(t.value); if (t.value !== 'sandbox') setEditingId(null); }}
            className={`press min-h-[48px] rounded-xl px-1 flex flex-col items-center justify-center gap-0.5 text-[12px] font-semibold transition-colors ${mode === t.value ? 'bg-line text-fg' : 'text-muted'}`}>
            <t.I size={18} className={mode === t.value ? 'text-accent' : ''} />{t.label}
          </button>
        ))}
      </div>
      <div key={mode} className="anim-fade">
        {mode === 'buy' && <Purchase />}
        {mode === 'sandbox' && <Sandbox draft={draft} setDraft={setDraft} editingId={editingId} onSaved={() => { setEditingId(null); setDraft(emptyDraft()); setMode('compare'); }} />}
        {mode === 'compare' && <Scenarios onEdit={edit} />}
      </div>
    </div>
  );
}
