import { useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { useApp } from '../lib/store';
import { eur } from '../lib/format';
import { monthLabel, monthName } from '../lib/dates';
import { missionPays, monthDays, mergePays, rulesOf, PAY_RULES } from '../lib/paie';
import { Segmented } from '../components/ui';
import { salaryAt } from '../lib/engine';

const WD = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

/** « la nuit du 14 au 15 février » : la mission finit le matin de mission.end. */
const lastNight = (mission) => {
  const [y, m, d] = mission.end.split('-').map(Number);
  const from = new Date(y, m - 1, d - 1);
  const month = (x) => x.toLocaleDateString('fr-FR', { month: 'long' });
  const day = (x) => (x.getDate() === 1 ? '1er' : x.getDate());
  const to = new Date(y, m - 1, d);
  return `la nuit du ${day(from)}${from.getMonth() === to.getMonth() ? '' : ` ${month(from)}`} au ${day(to)} ${month(to)}`;
};

/** Calendrier d'un mois : on touche une nuit pour dire si on l'a travaillée (ou la travaillera). */
function MonthGrid({ mission, monthKey, onToggle }) {
  const days = monthDays(mission, monthKey);
  const lead = (days[0].weekday + 6) % 7;
  return (
    <div className="grid grid-cols-7 gap-1.5 mt-3" role="group" aria-label={`Nuits de ${monthLabel(monthKey).toLowerCase()}`}>
      {WD.map((w, i) => <div key={i} className="text-center text-[11px] font-bold text-faint">{w}</div>)}
      {Array.from({ length: lead }, (_, i) => <div key={`l${i}`} />)}
      {days.map((d) => (
        <button key={d.date} disabled={!d.inMission} onClick={() => onToggle(d)} aria-pressed={d.worked}
          aria-label={`${d.day} ${monthName(monthKey).toLowerCase()}${d.holiday ? ', férié' : d.sundayAlone ? ', dimanche à +50 %' : d.sunday ? ', dimanche à +100 %' : ''} : ${d.worked ? 'travaillée' : 'pas travaillée'}`}
          className={`num h-10 rounded-xl text-[14px] font-bold grid place-items-center transition-colors ${
            !d.inMission ? 'text-faint/40' : d.worked ? (d.holiday ? 'bg-coral text-white' : d.sunday ? 'bg-amber text-amber-ink' : 'bg-mint text-mint-ink') : d.planned ? 'border-2 border-dashed border-line2 text-muted' : 'bg-card2/60 text-muted'}`}>
          {d.day}
        </button>
      ))}
    </div>
  );
}

const num = (v) => { const n = parseFloat(String(v).replace(',', '.').replace(/\s/g, '')); return Number.isFinite(n) ? n : null; };

function NumInput({ label, value, onChange, suffix, step = '0.01' }) {
  return (
    <label className="flex items-center justify-between gap-3">
      <span className="text-[14px] text-muted">{label}</span>
      <span className="flex items-center gap-1.5">
        <input inputMode="decimal" type="number" step={step} defaultValue={value} onBlur={(e) => { const n = num(e.target.value); if (n != null && n >= 0) onChange(n); }}
          className="num w-24 h-10 rounded-xl bg-card2 px-3 text-right font-bold text-fg outline-none focus:ring-2 focus:ring-mint" />
        <span className="w-4 text-[13px] text-faint">{suffix}</span>
      </span>
    </label>
  );
}

/** Saisir son vrai bulletin d'un mois : brut des heures (sans prime PEAK) et net à payer. */
function PayslipForm({ onSave, onCancel }) {
  const [brut, setBrut] = useState('');
  const [net, setNet] = useState('');
  const b = num(brut);
  const n = num(net);
  return (
    <div className="mt-3 rounded-2xl bg-card2 p-3 space-y-2">
      <div className="text-[13px] font-bold">Mon bulletin est arrivé</div>
      <input inputMode="decimal" placeholder="Brut des heures (sans prime PEAK)" value={brut} onChange={(e) => setBrut(e.target.value)} className="num w-full h-11 rounded-xl bg-card px-3 font-bold text-fg placeholder:text-faint outline-none focus:ring-2 focus:ring-mint" />
      <input inputMode="decimal" placeholder="Net à payer" value={net} onChange={(e) => setNet(e.target.value)} className="num w-full h-11 rounded-xl bg-card px-3 font-bold text-fg placeholder:text-faint outline-none focus:ring-2 focus:ring-mint" />
      <div className="flex gap-2">
        <button onClick={onCancel} className="press flex-1 h-11 rounded-xl bg-card font-bold">Annuler</button>
        <button disabled={!(b > 0 && n > 0)} onClick={() => onSave({ brut: b, net: n })} className="press flex-1 h-11 rounded-xl bg-mint text-mint-ink font-extrabold disabled:bg-card disabled:text-faint">Enregistrer</button>
      </div>
    </div>
  );
}

export default function Paie() {
  const { state, update, go } = useApp();
  const mission = state.settings.mission;
  if (!mission) {
    return (
      <div className="pt-4">
        <h1 className="text-[30px] font-extrabold">Ma paie</h1>
        <p className="mt-3 text-muted">Aucune mission enregistrée.</p>
      </div>
    );
  }
  const [slipFor, setSlipFor] = useState(null);
  const rules = rulesOf(mission);
  const pays = missionPays(mission);
  const changes = mergePays(state.settings.salaryChanges, mission);
  const inBudget = changes.every((c) => salaryAt(state, c.from) === c.amount);

  // Toute modification de la mission recalcule tout de suite les paies prévues du budget.
  const setMission = (fn) => update((s) => {
    const mission2 = fn(s.settings.mission);
    return { ...s, settings: { ...s.settings, mission: mission2, salaryChanges: mergePays(s.settings.salaryChanges, mission2) } };
  });
  const setRule = (key, value) => setMission((m) => ({ ...m, rules: { ...(m.rules || {}), [key]: value } }));
  const setPeak = (patch) => setMission((m) => ({ ...m, peak: { ...(m.peak || { brut: 500, payKey: '2027-01', count: false }), ...patch } }));
  const peakMonths = pays.slice(1).map((p) => p.payKey);

  const toggle = (d) => update((s) => {
    const m = s.settings.mission;
    const off = new Set(m.off || []);
    const extra = new Set(m.extra || []);
    if (d.planned) { if (off.has(d.date)) off.delete(d.date); else off.add(d.date); } else if (extra.has(d.date)) extra.delete(d.date); else extra.add(d.date);
    const mission2 = { ...m, off: [...off].sort(), extra: [...extra].sort() };
    // Les paies prévues du budget suivent tout de suite
    return { ...s, settings: { ...s.settings, mission: mission2, salaryChanges: mergePays(s.settings.salaryChanges, mission2) } };
  });
  return (
    <div className="flex flex-col gap-3 pt-4">
      <header className="flex items-center gap-2.5">
        <button onClick={() => go('home')} aria-label="Retour" className="h-[42px] w-[42px] rounded-full bg-card grid place-items-center"><ChevronLeft size={22} strokeWidth={2.6} /></button>
        <h1 className="text-[30px] leading-[1.05] font-extrabold tracking-tight">Ma paie</h1>
      </header>
      <p className="px-1 text-[14px] text-muted">J'ai prérempli tes nuits (vendredi au lundi, 20h50–6h15) jusqu'à {lastNight(mission)}, fériés compris. Touche une nuit seulement si ça change : tes paies prévues se mettent à jour toutes seules. Le solde de tout compte (fin de mission et congés payés) arrive avec la dernière paie, en {monthName(pays.at(-1).payKey).toLowerCase()}. <span className="text-mint font-bold">Vert</span> : nuit normale, <span className="text-amber font-bold">orange</span> : dimanche (+100 % si le samedi est travaillé, sinon +50 %), <span className="text-bad font-bold">rouge</span> : férié (3h10 au taux de base, puis majoré), pointillés : nuit prévue non travaillée.</p>

      {pays.map((p) => (
        <section key={p.key} className="rounded-[24px] bg-card p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[18px] font-extrabold">{monthLabel(p.key)}</div>
              <div className="text-[13px] font-semibold text-muted">{p.nights} nuit{p.nights > 1 ? 's' : ''}{p.sundays ? `, dont ${p.sundays} dimanche${p.sundays > 1 ? 's' : ''}${p.sundaysAlone ? ` (${p.sundaysAlone} à +50 %)` : ''}` : ''}{p.holidays && !p.real ? `${p.sundays ? ' et' : ', dont'} ${p.holidays} férié${p.holidays > 1 ? 's' : ''}` : ''}{p.real ? ' · bulletin reçu' : ''}</div>
            </div>
            <div className="text-right">
              <div className="num text-[24px] font-extrabold leading-tight">{p.real && !p.last ? '' : '~'}{eur(p.net, 0)}</div>
              <div className="text-[12.5px] font-semibold text-muted">net, versé vers le 10 {monthName(p.payKey).toLowerCase()}{p.payKey === '2027-01' ? ' (le 11 ou 12, le 10 est un dimanche)' : ''}</div>
            </div>
          </div>
          {!p.real && <MonthGrid mission={mission} monthKey={p.key} onToggle={toggle} />}
          {!p.real && p.key !== pays.at(-1).key && (slipFor === p.key
            ? <PayslipForm onCancel={() => setSlipFor(null)} onSave={(v) => { setMission((m) => ({ ...m, actual: { ...(m.actual || {}), [p.key]: v } })); setSlipFor(null); }} />
            : <button onClick={() => setSlipFor(p.key)} className="press mt-3 w-full h-11 rounded-xl border-2 border-dashed border-line2 text-[14px] font-bold text-muted">J'ai reçu mon bulletin : mettre les vrais chiffres</button>)}
          {p.real && p.key !== '2026-11' && (
            <button onClick={() => setMission((m) => { const a = { ...(m.actual || {}) }; delete a[p.key]; return { ...m, actual: a }; })} className="press mt-3 text-[13px] font-bold text-faint underline">Revenir à l'estimation</button>
          )}
          <div className="mt-3 rounded-2xl bg-card2 px-3 py-2.5 text-[13px] num space-y-1">
            <div className="flex justify-between"><span className="text-muted">Brut des nuits</span><span className="font-bold">{eur(p.workBrut, 0)}</span></div>
            {p.peak && <div className="flex justify-between"><span className="text-muted">Prime PEAK {p.peak.count ? '' : '(pas comptée)'}</span><span className={`font-bold ${p.peak.count ? '' : 'text-faint line-through'}`}>+{eur(p.peak.net, 0)} net</span></div>}
            {p.last && <>
              <div className="flex justify-between"><span className="text-muted">Fin de mission (10 %)</span><span className="font-bold">+{eur(p.ifm, 0)}</span></div>
              <div className="flex justify-between"><span className="text-muted">Congés payés (10 %)</span><span className="font-bold">+{eur(p.iccp, 0)}</span></div>
            </>}
            <div className="flex justify-between"><span className="text-muted">{p.real && !p.last ? 'Net du bulletin' : `Net (≈ ${String(Math.round(rules.netRatio * 1000) / 10).replace('.', ',')} % du brut${rules.pas ? `, − ${String(rules.pas).replace('.', ',')} % d'impôt` : ''})`}</span><span className="font-extrabold">{eur(p.net, 0)}</span></div>
          </div>
        </section>
      ))}

      <section className="rounded-[24px] bg-coral p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-[18px] font-extrabold">Prime PEAK</div>
            <div className="text-[13px] font-semibold text-white/80">500 € brut, environ {eur(Math.round((mission.peak?.brut ?? 500) * rules.netRatio * (1 - (rules.pas || 0) / 100)), 0)} net. À confirmer sur ta fiche.</div>
          </div>
          <button role="switch" aria-checked={!!mission.peak?.count} aria-label="Compter la prime PEAK dans mon budget" onClick={() => setPeak({ count: !mission.peak?.count })}
            className={`shrink-0 h-8 w-14 rounded-full p-1 transition-colors ${mission.peak?.count ? 'bg-mint' : 'bg-white/25'}`}>
            <span className={`block h-6 w-6 rounded-full bg-white transition-transform ${mission.peak?.count ? 'translate-x-6' : ''}`} />
          </button>
        </div>
        <div className="mt-2 text-[13px] text-white/80">{mission.peak?.count ? 'Comptée dans ton budget, et dans ta fin de mission et tes congés payés.' : 'Pas comptée : si elle tombe, c\'est du bonus.'}</div>
        {peakMonths.length > 1 && (
          <div className="mt-3">
            <div className="text-[12.5px] font-bold text-white/80 mb-1.5">Versée avec la paie de</div>
            <Segmented options={peakMonths.map((k) => ({ value: k, label: monthName(k) }))} value={mission.peak?.payKey || peakMonths[0]} onChange={(v) => setPeak({ payKey: v })} />
          </div>
        )}
      </section>

      <section className="rounded-[24px] bg-card p-4 space-y-3">
        <div className="text-[18px] font-extrabold">Réglages de paie</div>
        <NumInput key={`pas-${rules.pas}`} label="Prélèvement à la source" suffix="%" value={rules.pas} onChange={(v) => setRule('pas', Math.min(v, 50))} />
        <NumInput key={`net-${rules.netRatio}`} label="Net / brut (avant impôt)" suffix="%" value={Math.round(rules.netRatio * 1000) / 10} onChange={(v) => setRule('netRatio', Math.min(v, 100) / 100)} />
        <NumInput key={`ifm-${rules.ifm}`} label="Fin de mission (IFM)" suffix="%" value={Math.round(rules.ifm * 1000) / 10} onChange={(v) => setRule('ifm', Math.min(v, 30) / 100)} />
        <NumInput key={`iccp-${rules.iccp}`} label="Congés payés (ICCP)" suffix="%" value={Math.round(rules.iccp * 1000) / 10} onChange={(v) => setRule('iccp', Math.min(v, 30) / 100)} />
        <p className="text-[12.5px] text-faint">Ton taux de prélèvement est sur ta fiche de paie (ligne « Impôt sur le revenu prélevé à la source »). À 0 %, rien n'est retiré. Par défaut : {String(Math.round(PAY_RULES.netRatio * 1000) / 10).replace('.', ',')} % de net, IFM 10 %, congés payés 10 %.</p>
        {mission.rules && Object.keys(mission.rules).length > 0 && (
          <button onClick={() => setMission((m) => ({ ...m, rules: {} }))} className="press text-[13px] font-bold text-faint underline">Remettre les réglages du bulletin</button>
        )}
      </section>

      {!inBudget && (
        <button onClick={() => update((s) => ({ ...s, settings: { ...s.settings, salaryChanges: mergePays(s.settings.salaryChanges, s.settings.mission) } }))} className="press h-12 rounded-[16px] bg-mint text-mint-ink font-extrabold text-[15px]">Mettre ces paies dans mon budget</button>
      )}
      <p className="px-1 text-[12.5px] text-faint">Estimation à partir de ton bulletin de novembre. La fin de mission et les congés payés portent sur tout le brut de la mission et arrivent avec la dernière paie. Après la mission, aucune paie n'est prévue : ajoute ta prochaine mission quand tu l'as.</p>
    </div>
  );
}
