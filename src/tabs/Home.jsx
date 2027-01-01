import { useState } from 'react';
import { ChevronDown, ChevronRight, ClipboardPaste, ShoppingCart, CloudUpload, Smartphone, X, Lock } from 'lucide-react';
import { useApp } from '../lib/store';
import { eur } from '../lib/format';
import { monthKeyOf, monthName, todayKey } from '../lib/dates';
import { bankNow, canClose, expensesOf, firstOpenMonth, livingMoney, projectsView, salaryAt, spendDetail, spendable, walletNow } from '../lib/engine';
import { isIOS, isStandalone } from '../lib/storage';
import { AnimatedNumber } from '../components/motion';
import { SunsetSky } from '../components/sunset';
import { weekView } from '../lib/plan';
import { usePasteImport } from '../components/bankImport';

export const dayMonth = (d) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });

/** Anneau de progression des cartes projet. */
export function ProjectRing({ pct, size = 64, stroke = 8, color = '#fff0b8', track = '#ffffff33', label }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg aria-hidden="true" width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        {pct > 0 && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={`${Math.min(1, pct) * c} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />}
      </svg>
      <div className="num absolute inset-0 grid place-items-center font-extrabold text-[15px]">{label ?? `${Math.round(pct * 100)}%`}</div>
    </div>
  );
}

export default function Home() {
  const { state, updateMeta, backupNow, openSheet, go } = useApp();
  const now = new Date();
  const sp = spendable(state, now);
  const { paste } = usePasteImport();
  const [showDetail, setShowDetail] = useState(false);
  const detail = sp.protects ? spendDetail(state, now) : null;
  const until = monthName(sp.low.key).toLowerCase();
  const wallet = walletNow(state);
  const next = projectsView(state, now).find((p) => !p.item.maybe);
  const payKey = monthKeyOf(sp.payday);
  const nextPay = salaryAt(state, payKey);
  // Dernière paie prévue (fin de mission) : le dernier changement de salaire après la prochaine paie
  const changes = [...(state.settings.salaryChanges || [])].sort((a, b) => a.from.localeCompare(b.from));
  const lastChange = changes.filter((c) => c.from > payKey && c.amount > 0).at(-1);

  const hour = now.getHours();
  const hello = hour >= 18 || hour < 5 ? 'Bonsoir' : 'Salut';
  const lastBackup = state.meta.lastBackupAt ? new Date(state.meta.lastBackupAt) : null;
  const daysSince = lastBackup ? Math.floor((now - lastBackup) / 86400000) : null;
  const changedSince = !lastBackup || (state.meta.updatedAt && new Date(state.meta.updatedAt) > lastBackup);
  const needBackup = changedSince && state.meta.updatedAt && (daysSince == null || daysSince >= state.settings.remindDays);
  const showInstall = !isStandalone() && isIOS() && !state.meta.installHintDismissed;
  const tKey = todayKey(now);
  const openKey = firstOpenMonth(state);
  const closeSoon = canClose(state, openKey, now);
  const spentMonth = expensesOf(state, tKey).reduce((a, e) => a + e.amount, 0);
  const negative = sp.amount < 0;
  // Avec un budget par semaine, c'est lui la réponse à « combien je peux dépenser ? ». Un manque passe avant.
  const week = negative ? null : weekView(state, now);
  // Argent du compte gardé pour vivre jusqu'à la paie : à dépenser d'ici là, à part de ce qui reste en fin de mois.
  const live = negative ? null : livingMoney(state, now);

  return (
    <div className="flex flex-col gap-3 pt-4">
      {/* La grande question, dans le ciel : combien je peux dépenser ? */}
      <section className="sunset">
        <SunsetSky days={sp.days} />
        <header className="flex items-start justify-between gap-3 px-1">
          <div className="min-w-0">
            <div className="text-[14px] font-semibold text-fg/85 capitalize-first">{now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
            <h1 className="mt-0.5 text-[clamp(26px,8vw,30px)] leading-[1.05] font-extrabold tracking-tight break-words">{hello}{state.settings.firstName ? ` ${state.settings.firstName}` : ''}</h1>
          </div>
          <div className="text-right shrink-0">
            <div className="text-[12px] font-semibold text-fg/85">Paie dans</div>
            <div className="text-[20px] font-extrabold num">{sp.days} jour{sp.days > 1 ? 's' : ''}</div>
          </div>
        </header>
        <div className="px-1 pt-7">
          <div className="text-[16px] font-bold leading-snug">{live != null && live < 0 ? 'Ton compte est dépassé de' : week ? (week.left >= 0 ? 'Encore à dépenser jusqu\'à dimanche' : 'Cette semaine, tu as dépassé de') : negative ? `Fin ${until}, il te manquera` : `Encore à dépenser avant ta paie du ${dayMonth(sp.payday)}`}</div>
          <AnimatedNumber value={Math.abs(live ?? (week ? week.left : sp.amount))} format={(v) => eur(v, 0)} className="num block mt-1 text-[clamp(56px,19vw,76px)] font-extrabold tracking-[-0.04em] leading-none" />
          {/* Colonne étroite : le texte ne passe jamais devant le soleil */}
          <div className="mt-3 min-h-[92px] max-w-[56%]">
            {live != null
              ? <><div className="text-[19px] font-bold">soit {eur(Math.max(0, Math.floor(live / sp.days)), 0)} par jour</div><div className="text-[13.5px] font-semibold mt-0.5">Il te restera {eur(sp.amount, 0)} fin {until}, une fois tout payé</div></>
              : week
              ? <><div className="text-[19px] font-bold">sur {eur(week.amount, 0)} par semaine</div><div className="text-[13.5px] font-semibold mt-0.5">Il te restera {eur(sp.amount, 0)} fin {until}, une fois tout payé</div></>
              : negative
              ? <div className="text-[15px] font-bold leading-snug">une fois tout payé, projets compris. Garde ou gagne cette somme d'ici là, et ça passe.</div>
              : <div className="text-[19px] font-bold">soit {eur(sp.perDay, 0)} par jour</div>}
            {sp.protects && !negative && !week && live == null && <div className="text-[13.5px] font-semibold mt-0.5">Projets déjà mis à part</div>}
          </div>
          <div className="h-[104px] pt-3">
            {detail && (
              <button onClick={() => setShowDetail(!showDetail)} aria-expanded={showDetail} className="min-h-[44px] w-full flex items-center justify-between text-[15px] font-bold">
                {showDetail ? 'Masquer le calcul' : 'Voir le calcul'} <ChevronDown size={18} className={`transition-transform ${showDetail ? 'rotate-180' : ''}`} />
              </button>
            )}
          </div>
        </div>
      </section>

      {detail && showDetail && (
        <dl className="num rounded-[24px] bg-card px-4 py-2.5 text-[15px] font-semibold">
          {[['Ce que tu as aujourd\'hui', detail.have], [`Ce qui rentre d'ici fin ${until}`, detail.income], ...(detail.living > 0 ? [['Pour vivre jusqu\'à ta paie', -detail.living]] : []), ['Factures, dettes et vie courante', -detail.bills], ['Tes projets', -detail.projects]].map(([l, v]) => (
            <div key={l} className="flex justify-between gap-3 py-1.5 border-b border-line"><dt className="text-muted">{l}</dt><dd>{v < 0 ? '−' : ''}{eur(Math.abs(v), 0)}</dd></div>
          ))}
          <div className="flex justify-between gap-3 py-1.5 font-extrabold"><dt>{negative ? 'Il manque' : 'Il reste'}</dt><dd>{eur(Math.abs(detail.amount), 0)}</dd></div>
        </dl>
      )}

      {(showInstall || needBackup || closeSoon) && (
        <div className="space-y-2">
          {closeSoon && (
            <button onClick={() => openSheet('close', { key: openKey })} className="press w-full rounded-[22px] bg-card p-4 flex items-center gap-3 text-left">
              <Lock size={20} className="text-accent shrink-0" />
              <div className="flex-1 text-[14px]"><div className="font-bold">{monthName(openKey)} est terminé</div><div className="text-muted">Clôture le mois pour figer ce que tu as vraiment dépensé.</div></div>
              <ChevronRight size={18} className="text-faint" />
            </button>
          )}
          {showInstall && (
            <div className="rounded-[22px] bg-card p-4 flex gap-3 items-start">
              <Smartphone size={22} className="text-accent shrink-0 mt-0.5" />
              <div className="flex-1 text-[14px]"><div className="font-bold mb-0.5">Installe l'appli</div><div className="text-muted">Safari : Partager, puis « Sur l'écran d'accueil ».</div></div>
              <button onClick={() => updateMeta({ installHintDismissed: true })} className="tap grid place-items-center -mr-2 -mt-2 text-faint" aria-label="Masquer"><X size={18} /></button>
            </div>
          )}
          {needBackup && (
            <button onClick={backupNow} className="w-full rounded-[22px] bg-card p-4 flex gap-3 items-center text-left">
              <CloudUpload size={22} className="text-warn shrink-0" />
              <div className="flex-1 text-[14px]"><div className="font-bold">{lastBackup ? `Dernière sauvegarde il y a ${daysSince} jours` : 'Aucune sauvegarde'}</div><div className="text-muted">Touche pour en enregistrer une dans Fichiers.</div></div>
            </button>
          )}
        </div>
      )}

      {/* Tant qu'aucun plan n'a été collé : relevé ou plan préparé par Claude, en un geste */}
      {!state.planAt && (
        <button onClick={paste} className="press rounded-[24px] bg-mint text-mint-ink px-[18px] py-4 flex items-center gap-3 text-left">
          <span className="h-11 w-11 rounded-[14px] bg-mint-ink text-mint grid place-items-center shrink-0"><ClipboardPaste size={22} /></span>
          <span className="flex-1"><b className="block text-[18px] font-extrabold leading-tight">Coller mon plan</b><span className="text-[13px] font-semibold">Copie le texte de Claude, puis touche ici</span></span>
        </button>
      )}

      {/* Aujourd'hui : l'argent sur le compte et les dépenses du mois en cours */}
      <div className="grid grid-cols-2 gap-3">
        <button onClick={() => openSheet('cash')} className="press rounded-[24px] bg-card p-4 flex flex-col text-left">
          <span className="text-[13px] font-bold text-muted">Sur ton compte</span>
          {state.cash
            ? <><AnimatedNumber value={bankNow(state, now)} format={(v) => eur(v, 0)} className="num text-[26px] font-extrabold tracking-tight leading-tight" />{wallet !== 0 && <span className="num text-[12.5px] font-semibold text-muted">{wallet < 0 ? '−' : '+'} {eur(Math.abs(wallet), 0)} en liquide</span>}<span className="num text-[12.5px] font-semibold text-muted">+ {eur(state.cash.aside, 0)} de côté</span></>
            : <><span className="text-[18px] font-extrabold leading-tight mt-1 text-mint">Mettre mon solde</span><span className="mt-1 text-[12.5px] font-semibold text-muted">Il baissera à chaque dépense</span></>}
        </button>
        <button onClick={() => openSheet('expenses', { month: tKey })} className="press rounded-[24px] bg-card p-4 flex flex-col text-left">
          <span className="text-[13px] font-bold text-muted">Dépensé en {monthName(tKey).toLowerCase()}</span>
          <AnimatedNumber value={spentMonth} format={(v) => eur(v, 0)} className="num text-[26px] font-extrabold tracking-tight leading-tight" />
          <span className="text-[12.5px] font-semibold text-muted">Voir mes dépenses</span>
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <button onClick={() => go(state.settings.mission ? 'paie' : 'budget')} className="press rounded-[24px] bg-amber text-amber-ink p-4 min-h-[150px] flex flex-col text-left">
          <div className="text-[13px] font-bold">Prochaine paie</div>
          <div className="num text-[26px] font-extrabold tracking-tight leading-tight">~{eur(nextPay, 0)}</div>
          <div className="text-[13px] font-bold">le {dayMonth(sp.payday)}</div>
          <div className="mt-auto text-[12.5px] font-semibold leading-snug">Touche pour voir le calcul et cocher tes nuits</div>
        </button>
        {lastChange ? (
          <button onClick={() => go('paie')} className="press rounded-[24px] bg-card p-4 min-h-[150px] flex flex-col text-left">
            <div className="text-[13px] font-bold text-muted">Fin de mission</div>
            <div className="num text-[26px] font-extrabold tracking-tight leading-tight text-warn">~{eur(lastChange.amount, 0)}</div>
            <div className="text-[13px] font-bold text-muted">en {monthName(lastChange.from).toLowerCase()}</div>
            <div className="mt-auto text-[12.5px] font-semibold leading-snug text-muted">Solde de tout compte, avec fin de mission et congés payés</div>
          </button>
        ) : (
          <button onClick={() => go('budget')} className="press rounded-[24px] bg-card p-4 min-h-[150px] flex flex-col text-left">
            <div className="text-[13px] font-bold text-muted">Ce mois-ci</div>
            <div className="text-[18px] font-extrabold leading-tight mt-1">Voir mon budget</div>
            <div className="mt-auto text-[12.5px] font-semibold leading-snug text-muted">Charges, dettes, épargne</div>
          </button>
        )}
      </div>

      <button onClick={() => go('projets')} className="press rounded-[24px] bg-coral text-white px-[18px] py-4 flex items-center gap-3.5 text-left">
        {next ? <ProjectRing pct={next.pct} /> : <ProjectRing pct={0} label="+" />}
        <div className="flex-1 min-w-0">
          <div className="text-[13px] font-bold text-white/85">{next ? 'Prochain projet' : 'Un achat en vue ?'}</div>
          <div className="text-[19px] font-extrabold leading-tight">{next ? `${next.item.name} en ${monthName(next.item.month).toLowerCase()}` : 'Crée ton premier projet'}</div>
          {next && <div className="text-[13px] font-semibold text-white/85 num">{eur(next.funded, 0)} sur {eur(next.item.amount, 0)} déjà prévus</div>}
        </div>
        <ChevronRight size={22} strokeWidth={2.6} />
      </button>

      <button onClick={() => go('acheter')} className="press rounded-[24px] bg-mint text-mint-ink px-[18px] py-4 flex items-center gap-3 text-left">
        <span className="h-11 w-11 rounded-[14px] bg-mint-ink text-mint grid place-items-center shrink-0"><ShoppingCart size={22} /></span>
        <span className="flex-1 text-[18px] font-extrabold">Je peux me l'acheter ?</span>
        <ChevronRight size={22} strokeWidth={2.6} />
      </button>
    </div>
  );
}
