import { useEffect, useRef, useState } from 'react';
import { CloudUpload, Upload, FileText, Landmark, RotateCcw, ShieldCheck, Smartphone, AlertTriangle, HardDrive, SlidersHorizontal, Moon, PiggyBank, PieChart, FlaskConical, Wand2 } from 'lucide-react';
import { useApp } from '../lib/store';
import { defaultState, realItems, realSettings, realPaid, realExpenses, LIVRET_A_RATE, LIVRET_A_UNTIL, REGULATED_KINDS } from '../lib/defaults';
import { eur, parseAmount, toInput } from '../lib/format';
import { addMonths, monthLabel, monthRange, todayKey } from '../lib/dates';
import { backupFilename, parseBackup, shareOrDownload, toCSV } from '../lib/backup';
import { isIOS, isStandalone, requestPersistence, storageInfo } from '../lib/storage';
import { DangerBtn, Field, GhostBtn, PageTitle, PrimaryBtn, Sheet } from '../components/ui';

const ago = (iso) => {
  if (!iso) return 'jamais';
  const d = Math.floor((Date.now() - new Date(iso)) / 86400000);
  return d === 0 ? "aujourd'hui" : d === 1 ? 'hier' : `il y a ${d} jours`;
};

function Row({ icon: I, label, sub, onClick, danger }) {
  return (
    <button onClick={onClick} className="w-full min-h-[64px] flex items-center gap-3 px-4 text-left active:bg-card2">
      <div className={`h-9 w-9 rounded-xl grid place-items-center shrink-0 ${danger ? 'bg-bad/15 text-bad' : 'bg-line text-fg'}`}><I size={18} /></div>
      <div className="flex-1 min-w-0"><div className={`text-[15px] font-medium ${danger ? 'text-bad' : ''}`}>{label}</div>{sub && <div className="text-[12px] text-faint">{sub}</div>}</div>
    </button>
  );
}

export default function Settings() {
  const { state, update, updateUndoable, notify, backupNow, replaceState, saveMode, go, openSheet } = useApp();
  const [info, setInfo] = useState(null);
  const [panel, setPanel] = useState(null);
  const [preview, setPreview] = useState(null);
  const [err, setErr] = useState('');
  const fileRef = useRef(null);
  const standalone = isStandalone();

  useEffect(() => { storageInfo().then(setInfo); }, []);

  const setSetting = (k, v) => update((s) => ({ ...s, settings: { ...s.settings, [k]: v } }));
  /** Nouveau taux du Livret A / LDDS : enregistré et appliqué aux comptes de ce type. */
  const setLivretRate = (rate) => {
    const n = state.accounts.filter((a) => REGULATED_KINDS.includes(a.kind)).length;
    update((s) => ({
      ...s,
      settings: { ...s.settings, livretRate: rate },
      accounts: s.accounts.map((a) => (REGULATED_KINDS.includes(a.kind) ? { ...a, rate } : a)),
    }));
    notify(n ? `Taux mis à jour sur ${n} compte${n > 1 ? 's' : ''}` : 'Taux mis à jour', 'good');
  };
  const askPersist = async () => { const ok = await requestPersistence(); setInfo(await storageInfo()); notify(ok ? 'Stockage protégé' : 'iOS décide seul : installe l’appli pour le protéger'); };

  const exportCSV = async () => {
    try { await shareOrDownload(backupFilename('csv'), toCSV(state), 'text/csv'); notify('Export CSV prêt'); }
    catch (e) { if (e?.name !== 'AbortError') notify('Export impossible'); }
  };
  const onFile = (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try { setPreview(parseBackup(String(r.result))); setErr(''); setPanel('import'); }
      catch (x) { setErr("Ce fichier n'est pas une sauvegarde de cette appli."); setPanel('import'); setPreview(null); }
    };
    r.readAsText(f);
  };

  const startMonths = monthRange(addMonths(state.settings.startMonth, -6), 13);
  // Fins de période possibles : janvier et juillet, sur les deux prochaines années (et la valeur actuelle).
  const livretMonths = [...new Set([state.settings.livretRateUntil ?? LIVRET_A_UNTIL, ...monthRange(todayKey(), 25).filter((m) => m.endsWith('-01') || m.endsWith('-07'))])].sort();

  return (
    <div>
      <PageTitle eyebrow="Outils & réglages" title="Moi" />

      {/* Outils */}
      <section className="card divide-y divide-line overflow-hidden mb-2">
        <Row icon={Moon} label="Ma paie" sub="Coche tes nuits, l'appli calcule ta paie" onClick={() => go('paie')} />
        <Row icon={SlidersHorizontal} label="Mon budget détaillé" sub="Salaire, charges, dettes, virement épargne" onClick={() => go('budget')} />
        <Row icon={PieChart} label="Analyses" sub="Où part ton argent, mois par mois" onClick={() => go('analyses')} />
        <Row icon={PiggyBank} label="Épargne" sub="Comptes, objectifs et projection" onClick={() => go('savings')} />
        <Row icon={FlaskConical} label="Comparer des scénarios" sub="Et si je gagnais plus, ou dépensais moins ?" onClick={() => go('simulate')} />
        <Row icon={Wand2} label="Mettre à jour avec mes comptes du 17 décembre" sub="Plan, scooter, ce qui est payé et tes dépenses BoursoBank (annulable)" onClick={() => {
          updateUndoable((s) => {
            const ex = realExpenses();
            const ids = new Set(ex.map((e) => e.id));
            return { ...s, items: realItems(), settings: { ...s.settings, ...realSettings() }, paid: { ...s.paid, ...realPaid() }, expenses: [...s.expenses.filter((e) => !ids.has(e.id)), ...ex] };
          }, 'Comptes du 17 décembre chargés');
        }} />
      </section>
      <p className="mb-5 px-1 text-[12px] text-faint">Tes dépenses déjà saisies sont gardées. Le budget, les paies prévues et ce qui est payé en décembre sont mis à jour.</p>

      {/* État du stockage */}
      <section className="card p-4 mb-5 space-y-3">
        <div className="flex items-start gap-3">
          <HardDrive size={20} className={saveMode === null ? 'text-bad' : 'text-good'} />
          <div className="text-[14px]">
            <div className="font-semibold">{saveMode === 'idb' ? 'Enregistré sur cet appareil' : saveMode === 'local' ? 'Enregistré (mode secours)' : saveMode === null ? "Échec de l'enregistrement : sauvegarde dans Fichiers" : 'Enregistrement automatique'}</div>
            <div className="text-muted">Chaque modification est écrite tout de suite dans le stockage de l'appli, sans connexion.</div>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <ShieldCheck size={20} className={info?.persisted ? 'text-good' : 'text-warn'} />
          <div className="text-[14px] flex-1">
            <div className="font-semibold">{info?.persisted ? 'Stockage protégé' : 'Stockage non protégé'}</div>
            <div className="text-muted">{info?.persisted ? "iOS ne supprimera pas ces données pour faire de la place." : "iOS peut effacer les données d'un site peu utilisé. Installer l'appli réduit ce risque."}</div>
            {!info?.persisted && <button onClick={askPersist} className="mt-2 tap px-3 rounded-xl bg-card2 border border-line text-[14px]">Demander la protection</button>}
          </div>
        </div>
        <div className="flex items-start gap-3">
          <Smartphone size={20} className={standalone ? 'text-good' : 'text-warn'} />
          <div className="text-[14px]">
            <div className="font-semibold">{standalone ? "Installée sur l'écran d'accueil" : 'Ouverte dans le navigateur'}</div>
            <div className="text-muted">{standalone ? 'Les données vivent dans l’appli. Supprimer l’icône les efface : sauvegarde avant.' : isIOS() ? "Safari → Partager → « Sur l'écran d'accueil ». Les données saisies ici dans Safari ne suivent pas : exporte-les puis importe-les dans l'appli installée." : "Utilise le menu du navigateur pour installer l'appli."}</div>
          </div>
        </div>
        {info?.usage != null && <div className="text-[12px] text-faint num">Espace utilisé : {(info.usage / 1024).toFixed(0)} Ko</div>}
      </section>

      {/* Banque */}
      <div className="label mb-2 px-1">Banque</div>
      <section className="card divide-y divide-line overflow-hidden mb-2">
        <Row icon={Landmark} label="Importer un relevé bancaire" sub={`Fichier CSV ou OFX de ta banque${Object.keys(state.importRules || {}).length ? ` · ${Object.keys(state.importRules).length} règle${Object.keys(state.importRules).length > 1 ? 's' : ''} apprise${Object.keys(state.importRules).length > 1 ? 's' : ''}` : ''}`} onClick={() => openSheet('bank')} />
      </section>
      <p className="mb-5 px-1 text-[12px] text-faint">Tes dépenses sont rangées automatiquement dans tes enveloppes, et tes prélèvements cochent les charges fixes. Rien n'est envoyé à un serveur.</p>

      {/* Sauvegarde */}
      <div className="label mb-2 px-1">Sauvegarde</div>
      <section className="card divide-y divide-line overflow-hidden mb-2">
        <Row icon={CloudUpload} label="Sauvegarder dans Fichiers" sub={`Dernière sauvegarde : ${ago(state.meta.lastBackupAt)}`} onClick={backupNow} />
        <Row icon={Upload} label="Restaurer une sauvegarde" sub="Fichier .json (aussi celles de l'ancienne version)" onClick={() => fileRef.current?.click()} />
        <Row icon={FileText} label="Exporter en CSV" sub="Pour Numbers ou Excel" onClick={exportCSV} />
      </section>
      <input ref={fileRef} id="import-file" type="file" accept="application/json,.json,text/plain" className="hidden" onChange={onFile} />
      <p className="mb-5 px-1 text-[12px] text-faint">Dans la feuille de partage, choisis « Enregistrer dans Fichiers » puis iCloud Drive. Un rappel apparaît sur l'accueil après {state.settings.remindDays} jours sans sauvegarde.</p>

      {/* Paramètres */}
      <div className="label mb-2 px-1">Paramètres</div>
      <section className="card p-4 mb-5">
        <Field label="Prénom (pour le bonjour de l'accueil)">
          <input id="set-name" key={`name-${state.settings.firstName}`} defaultValue={state.settings.firstName || ''} onBlur={(e) => { const v = e.target.value.trim(); if (v !== (state.settings.firstName || '')) setSetting('firstName', v); }} className="input w-full" autoComplete="given-name" />
        </Field>
        <Field label="Paie du premier mois (€)" hint="Les paies suivantes se règlent dans ton budget détaillé.">
          <input id="set-salary" key={`sal-${state.settings.salary}`} inputMode="decimal" defaultValue={toInput(state.settings.salary)} onBlur={(e) => { const v = parseAmount(e.target.value); if (v !== state.settings.salary) { setSetting('salary', v); notify('Salaire mis à jour'); } }} className="input num w-full" />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Taux Livret A / LDDS (%)">
            <input id="set-livret" key={`livret-${state.settings.livretRate}`} inputMode="decimal" defaultValue={toInput(state.settings.livretRate ?? LIVRET_A_RATE)} onBlur={(e) => { const v = parseAmount(e.target.value); if (v !== (state.settings.livretRate ?? LIVRET_A_RATE)) setLivretRate(v); }} className="input num w-full" />
          </Field>
          <Field label="Valable jusqu'à">
            <select id="set-livret-until" value={state.settings.livretRateUntil ?? LIVRET_A_UNTIL} onChange={(e) => setSetting('livretRateUntil', e.target.value)} className="input w-full">
              {livretMonths.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
            </select>
          </Field>
        </div>
        <p className="-mt-1 mb-3 text-[12px] text-faint">Le taux change en général au 1er février et au 1er août. Le modifier ici met à jour tes comptes Livret A et LDDS.</p>
        <Field label="Premier mois suivi" hint="Les soldes des comptes sont ceux du début de ce mois.">
          <select id="set-month" value={state.settings.startMonth} disabled={Object.keys(state.months).length > 0} onChange={(e) => setSetting('startMonth', e.target.value)} className="input w-full disabled:opacity-50">
            {startMonths.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
        </Field>
        <Field label="Rappel de sauvegarde">
          <select id="set-remind" value={state.settings.remindDays} onChange={(e) => setSetting('remindDays', Number(e.target.value))} className="input w-full">
            {[3, 7, 14, 30].map((d) => <option key={d} value={d}>Tous les {d} jours</option>)}
          </select>
        </Field>
      </section>

      <section className="card overflow-hidden mb-5">
        <Row icon={RotateCcw} label="Réinitialiser" sub="Revenir aux données de départ" danger onClick={() => setPanel('reset')} />
      </section>
      <p className="px-1 text-[12px] text-faint">Budget · version 4.3 · fonctionne hors connexion, aucune donnée ne quitte ton iPhone.</p>

      <Sheet open={panel === 'import'} onClose={() => setPanel(null)} title="Restaurer">
        {err ? (
          <div className="rounded-2xl border border-bad/40 bg-bad/10 p-4 text-[14px] text-bad flex gap-2"><AlertTriangle size={18} className="shrink-0" />{err}</div>
        ) : preview && (
          <>
            <div className="card divide-y divide-line mb-4 text-[15px]">
              <div className="flex justify-between px-4 py-3"><span className="text-muted">Lignes de budget</span><span className="num font-semibold">{preview.items.length}</span></div>
              <div className="flex justify-between px-4 py-3"><span className="text-muted">Dépenses saisies</span><span className="num font-semibold">{preview.expenses.length}</span></div>
              <div className="flex justify-between px-4 py-3"><span className="text-muted">Mois clôturés</span><span className="num font-semibold">{Object.keys(preview.months).length}</span></div>
              <div className="flex justify-between px-4 py-3"><span className="text-muted">Comptes</span><span className="num font-semibold">{eur(preview.accounts.reduce((a, x) => a + x.balance, 0))}</span></div>
            </div>
            <p className="text-[14px] text-muted mb-4">Ces données remplaceront tout ce qui est dans l'appli.</p>
            <PrimaryBtn onClick={() => { replaceState(preview); setPanel(null); notify('Sauvegarde restaurée'); }}>Restaurer</PrimaryBtn>
          </>
        )}
      </Sheet>

      <Sheet open={panel === 'reset'} onClose={() => setPanel(null)} title="Réinitialiser ?">
        <p className="text-[15px] text-muted mb-4">Tes modifications, dépenses, échéances cochées et mois clôturés seront remplacés par les données de départ. Sauvegarde avant si tu veux les garder.</p>
        <GhostBtn className="w-full mb-2" onClick={backupNow}><CloudUpload size={18} /> Sauvegarder d'abord</GhostBtn>
        <div className="grid grid-cols-2 gap-2">
          <GhostBtn onClick={() => setPanel(null)}>Annuler</GhostBtn>
          <DangerBtn onClick={() => { replaceState({ ...defaultState(), meta: { ...defaultState().meta, lastBackupAt: state.meta.lastBackupAt, installHintDismissed: state.meta.installHintDismissed } }); setPanel(null); notify('Données réinitialisées'); }}>Réinitialiser</DangerBtn>
        </div>
      </Sheet>
    </div>
  );
}
