import { ChevronLeft } from 'lucide-react';
import { useApp } from '../lib/store';
import { eur } from '../lib/format';
import { monthLabel, monthName } from '../lib/dates';
import { missionPays, monthDays, salaryChangesFrom } from '../lib/paie';
import { salaryAt } from '../lib/engine';

const WD = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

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
          aria-label={`${d.day} ${monthName(monthKey).toLowerCase()}${d.sunday ? ', dimanche' : ''} : ${d.worked ? 'travaillée' : 'pas travaillée'}`}
          className={`num h-10 rounded-xl text-[14px] font-bold grid place-items-center transition-colors ${
            !d.inMission ? 'text-faint/40' : d.worked ? (d.sunday ? 'bg-gold text-gold-ink' : 'bg-lime text-lime-ink') : d.planned ? 'border-2 border-dashed border-line2 text-muted' : 'bg-card2/60 text-muted'}`}>
          {d.day}
        </button>
      ))}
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
  const pays = missionPays(mission);
  const changes = salaryChangesFrom(mission);
  const inBudget = changes.every((c) => salaryAt(state, c.from) === c.amount);

  const toggle = (d) => update((s) => {
    const m = s.settings.mission;
    const off = new Set(m.off || []);
    const extra = new Set(m.extra || []);
    if (d.planned) { if (off.has(d.date)) off.delete(d.date); else off.add(d.date); } else if (extra.has(d.date)) extra.delete(d.date); else extra.add(d.date);
    const mission2 = { ...m, off: [...off].sort(), extra: [...extra].sort() };
    // Les paies prévues du budget suivent tout de suite
    return { ...s, settings: { ...s.settings, mission: mission2, salaryChanges: salaryChangesFrom(mission2) } };
  });
  return (
    <div className="flex flex-col gap-3 pt-4">
      <header className="flex items-center gap-2.5">
        <button onClick={() => go('home')} aria-label="Retour" className="h-[42px] w-[42px] rounded-full bg-card grid place-items-center"><ChevronLeft size={22} strokeWidth={2.6} /></button>
        <h1 className="text-[30px] leading-[1.05] font-extrabold tracking-tight">Ma paie</h1>
      </header>
      <p className="px-1 text-[14px] text-muted">J'ai prérempli tes nuits (vendredi au lundi, 20h50–6h15) jusqu'au 2 janvier, sans le 25 décembre. Touche une nuit seulement si ça change : tes paies prévues se mettent à jour toutes seules. Ton contrat peut être prolongé jusqu'au 12 janvier : ajoute ces nuits si on te le propose. <span className="text-lime font-bold">Vert</span> : nuit normale, <span className="text-gold font-bold">jaune</span> : dimanche (+100 %), pointillés : nuit prévue non travaillée.</p>

      {pays.map((p) => (
        <section key={p.key} className="rounded-[24px] bg-card p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[18px] font-extrabold">{monthLabel(p.key)}</div>
              <div className="text-[13px] font-semibold text-muted">{p.nights} nuit{p.nights > 1 ? 's' : ''}{p.sundays ? `, dont ${p.sundays} dimanche${p.sundays > 1 ? 's' : ''}` : ''}{p.real ? ' · bulletin reçu' : ''}</div>
            </div>
            <div className="text-right">
              <div className="num text-[24px] font-extrabold leading-tight">{p.real && !p.last ? '' : '~'}{eur(p.net, 0)}</div>
              <div className="text-[12.5px] font-semibold text-muted">net, versé vers le 10 {monthName(p.payKey).toLowerCase()}</div>
            </div>
          </div>
          {!p.real && <MonthGrid mission={mission} monthKey={p.key} onToggle={toggle} />}
          <div className="mt-3 rounded-2xl bg-card2 px-3 py-2.5 text-[13px] num space-y-1">
            <div className="flex justify-between"><span className="text-muted">Brut des nuits</span><span className="font-bold">{eur(p.workBrut, 0)}</span></div>
            {p.last && <>
              <div className="flex justify-between"><span className="text-muted">Fin de mission (10 %)</span><span className="font-bold">+{eur(p.ifm, 0)}</span></div>
              <div className="flex justify-between"><span className="text-muted">Congés payés (10 %)</span><span className="font-bold">+{eur(p.iccp, 0)}</span></div>
            </>}
            <div className="flex justify-between"><span className="text-muted">Net (≈ 78,6 % du brut)</span><span className="font-extrabold">{eur(p.net, 0)}</span></div>
          </div>
        </section>
      ))}

      {!inBudget && (
        <button onClick={() => update((s) => ({ ...s, settings: { ...s.settings, salaryChanges: salaryChangesFrom(s.settings.mission) } }))} className="press h-12 rounded-[16px] bg-lime text-lime-ink font-extrabold text-[15px]">Mettre ces paies dans mon budget</button>
      )}
      <p className="px-1 text-[12.5px] text-faint">Estimation à partir de ton bulletin de novembre. La prime Q4 n'est pas comptée. Après la mission, aucune paie n'est prévue : ajoute ta prochaine mission quand tu l'as.</p>
    </div>
  );
}
