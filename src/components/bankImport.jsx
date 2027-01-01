import { useMemo, useRef, useState } from 'react';
import { ClipboardPaste, Landmark, Upload, AlertTriangle, Sparkles, Check } from 'lucide-react';
import { useApp } from '../lib/store';
import { CATS } from '../lib/defaults';
import { packProblem, removedBy } from '../lib/plan';
import { eur, parseAmount, toInput } from '../lib/format';
import { formatDay, monthLabel } from '../lib/dates';
import { asideGuess, bankNow, isEnvelope, walletNow } from '../lib/engine';
import { decodeBytes, importPack, importStatement, prepareImport, readPack, targetsFor } from '../lib/bankImport';
import { Sheet, Field, PrimaryBtn, GhostBtn, Chip } from './ui';

const WHY = { rule: 'appris', name: 'reconnu', shop: 'enseigne', known: 'déjà compté' };

/** Libellé d'une cible dans la liste déroulante. */
function optionLabel(it, credit) {
  if (credit) return `Reçu : ${it.name}`;
  if (isEnvelope(it)) return `Dépense : ${it.name}`;
  return `Payé : ${it.name}`;
}

/**
 * Import d'un relevé bancaire (CSV ou OFX) : l'appli lit le fichier sur l'iPhone, propose une catégorie
 * pour chaque opération, et l'utilisateur corrige avant de valider. Les corrections sont retenues.
 */
export function BankImportSheet() {
  const { state, updateUndoable, sheet, closeSheet } = useApp();
  const open = sheet?.type === 'bank';
  const fileRef = useRef(null);
  const { paste } = usePasteImport();
  const [rows, setRows] = useState(null); // [{ tx, suggested, why, target }]
  const [txs, setTxs] = useState([]); // toutes les opérations du fichier
  const [skipped, setSkipped] = useState(0);
  const [err, setErr] = useState('');
  const [showCredits, setShowCredits] = useState(false);
  const [showKnown, setShowKnown] = useState(false);
  const [balance, setBalance] = useState(null); // solde du compte lu dans le relevé
  const [aside, setAside] = useState('');
  const [subs, setSubs] = useState([]); // abonnements repérés : [{ name, amount, date, on }]

  const close = () => { setRows(null); setErr(''); setSkipped(0); closeSheet(); };

  const onFile = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const text = decodeBytes(await f.arrayBuffer());
      const p = prepareImport(state, text);
      if (!p) { setErr("Aucune opération trouvée. Vérifie que c'est bien un relevé au format CSV ou OFX."); setRows(null); return; }
      setTxs(p.txs);
      setSkipped(p.skipped);
      setRows(p.rows);
      setBalance(p.balance);
      setAside(toInput(asideGuess(state)));
      setSubs(p.subs);
      setShowKnown(false);
      setShowCredits(false);
      setErr('');
    } catch (x) {
      setErr('Impossible de lire ce fichier.');
      setRows(null);
    }
  };

  const setTarget = (id, target) => setRows((rs) => rs.map((r) => (r.tx.id === id ? { ...r, target } : r)));

  const toImport = rows?.filter((r) => r.target !== 'ignore').length ?? 0;
  const isKnown = (r) => r.why === 'known';
  const isIgnoredCredit = (r) => !isKnown(r) && r.tx.credit && r.target === 'ignore';
  const visible = rows?.filter((r) => (isKnown(r) ? showKnown : showCredits || !isIgnoredCredit(r))) ?? [];
  const known = rows?.filter(isKnown).length ?? 0;
  const hiddenCredits = showCredits ? 0 : rows?.filter(isIgnoredCredit).length ?? 0;
  const total = useMemo(() => (rows || []).filter((r) => r.target !== 'ignore' && !r.tx.credit).reduce((a, r) => a + r.tx.amount, 0), [rows]);
  const range = rows?.length ? `du ${formatDay(rows[0].tx.date, { day: 'numeric', month: 'short' })} au ${formatDay(rows.at(-1).tx.date, { day: 'numeric', month: 'short' })}` : '';

  const daily = useMemo(() => (rows ? importStatement(state, { txs, rows, subs }).daily : null), [state, txs, rows, subs]);
  const newSubs = subs.filter((x) => x.on);
  const hasUpdate = !!balance || !!daily || subs.length > 0;

  const confirm = () => {
    updateUndoable((s) => importStatement(s, { txs, rows, subs, balance, aside: parseAmount(aside) }).state, toImport ? `${toImport} opération${toImport > 1 ? 's' : ''} importée${toImport > 1 ? 's' : ''}` : 'Appli à jour', 'good');
    close();
  };

  return (
    <Sheet open={open} onClose={close} title="Importer un relevé" full={!!rows && (rows.length > 0 || hasUpdate)}>
      <input ref={fileRef} id="bank-file" type="file" accept=".csv,.ofx,.qfx,text/csv,text/plain,application/x-ofx" className="hidden" onChange={onFile} />

      {!rows && (
        <>
          <div className="card p-4 mb-4 text-[14px] text-muted space-y-2">
            <div className="flex items-center gap-2 text-fg font-semibold"><Landmark size={18} className="text-accent" /> Comment faire</div>
            <p>1. Dans l'appli ou le site de ta banque, télécharge le relevé de tes opérations au format <b className="text-fg">CSV</b> ou <b className="text-fg">OFX</b> (souvent dans « Comptes » → « Exporter » ou « Télécharger »).</p>
            <p>2. Enregistre-le dans Fichiers, puis choisis-le ici.</p>
            <p>3. Vérifie les catégories proposées, corrige si besoin, et valide. L'appli retient tes corrections pour la prochaine fois.</p>
          </div>
          {err && <div className="mb-4 rounded-2xl border border-bad/40 bg-bad/10 p-4 text-[14px] text-bad flex gap-2"><AlertTriangle size={18} className="shrink-0" />{err}</div>}
          <PrimaryBtn onClick={() => fileRef.current?.click()}><Upload size={18} /> Choisir le relevé</PrimaryBtn>
          <GhostBtn className="mt-3 w-full" onClick={paste}><ClipboardPaste size={18} /> Coller le texte de Claude</GhostBtn>
          <p className="mt-3 text-[12px] text-faint text-center">Le fichier est lu sur ton iPhone et n'est envoyé nulle part. Les opérations déjà importées ne sont jamais ajoutées deux fois.</p>
        </>
      )}

      {rows && !rows.length && !hasUpdate && (
        <>
          <div className="card p-4 mb-4 text-[15px] flex gap-3 items-center"><Check size={20} className="text-good" /> Toutes les opérations de ce relevé ({skipped}) sont déjà importées.</div>
          <GhostBtn className="w-full" onClick={() => setRows(null)}>Choisir un autre fichier</GhostBtn>
        </>
      )}

      {rows && (rows.length > 0 || hasUpdate) && (
        <>
          <p className="text-[14px] text-muted mb-3">
            {!rows.length ? `Les ${skipped} opérations de ce relevé sont déjà importées. Il reste à adapter ton budget.` : <>{rows.length} opération{rows.length > 1 ? 's' : ''} ({range}){skipped ? `, ${skipped} déjà importée${skipped > 1 ? 's' : ''}` : ''}. {known === rows.length ? 'Tout est déjà compté dans ton budget, il n\'y a rien à importer.' : 'Vérifie la catégorie de chacune.'}</>}
          </p>
          {balance && (
            <div className="card p-4 mb-3">
              <div className="flex items-baseline justify-between gap-2 mb-3">
                <span className="text-[14px] text-muted">Sur ton compte le {formatDay(balance.date, { day: 'numeric', month: 'long' })}</span>
                <span className="num text-[18px] font-bold">{eur(balance.amount)}</span>
              </div>
              <Field label="Argent de côté pour tes projets (€)" hint="Ce que tu gardes pour plus tard ailleurs que sur ce compte, sans le liquide à dépenser. Corrige si besoin.">
                <input id="bank-aside" inputMode="decimal" value={aside} onChange={(e) => setAside(e.target.value)} placeholder="0" className="input num w-full font-bold" />
              </Field>
            </div>
          )}
          {(daily || subs.length > 0) && (
            <div className="card p-4 mb-3">
              <div className="text-[16px] font-bold">Ton budget s'adapte à ce relevé</div>
              {daily && (
                <div className="mt-2 mb-1">
                  <div className="flex items-baseline justify-between gap-2 text-[15px]">
                    <span>Dépenses perso par mois</span>
                    <span className="num font-bold whitespace-nowrap">{daily.before > 0 && <span className="text-faint line-through font-medium mr-2">{eur(daily.before)}</span>}{eur(daily.amount)}</span>
                  </div>
                  <div className="text-[13px] text-muted">Tu as dépensé {eur(daily.spent, 0)} en {daily.days} jours : c'est ce rythme sur un mois entier, dès {monthLabel(daily.key).toLowerCase()}. Tu pourras le changer dans Mon budget.</div>
                </div>
              )}
              {subs.length > 0 && <div className="mt-2 text-[13px] text-muted">{newSubs.length ? `Abonnements ajoutés à tes charges : ${eur(newSubs.reduce((a, x) => a + x.amount, 0))} par mois.` : 'Aucun abonnement ajouté.'} Décoche ceux que tu as arrêtés.</div>}
              {subs.map((x) => (
                <label key={x.name} className="flex items-center gap-3 min-h-[44px] text-[15px]">
                  <input type="checkbox" checked={x.on} onChange={() => setSubs((l) => l.map((y) => (y.name === x.name ? { ...y, on: !y.on } : y)))} className="h-5 w-5 accent-[#ffb03a]" />
                  <span className="flex-1">{x.name}</span>
                  <span className="num font-semibold">{eur(x.amount)}</span>
                </label>
              ))}
            </div>
          )}
          {known > 0 && (
            <button onClick={() => setShowKnown(!showKnown)} className="card p-3.5 mb-3 w-full flex items-center gap-3 text-left text-[14px]">
              <Check size={18} className="text-good shrink-0" />
              <span className="flex-1">{known} opération{known > 1 ? 's' : ''} déjà comptée{known > 1 ? 's' : ''} dans ton budget, laissée{known > 1 ? 's' : ''} de côté</span>
              <span className="text-accent font-medium">{showKnown ? 'Masquer' : 'Voir'}</span>
            </button>
          )}
          <div className={`card divide-y divide-line mb-3 ${visible.length ? '' : 'hidden'}`}>
            {visible.map(({ tx, target, why, suggested }) => {
              const closed = !!state.months[tx.date.slice(0, 7)];
              const options = targetsFor(state, tx);
              const it = state.items.find((i) => i.id === target);
              const color = target === 'ignore' ? 'var(--faint)' : target === 'autre' ? CATS.autre.color : CATS[it?.cat]?.color;
              return (
                <div key={tx.id} className={`px-3 py-2.5 ${target === 'ignore' ? 'opacity-60' : ''}`}>
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="min-w-0 text-[14px] font-medium truncate">{tx.name || tx.label}</div>
                    <div className={`num text-[15px] font-semibold whitespace-nowrap ${tx.credit ? 'text-good' : ''}`}>{tx.credit ? '+' : '−'}{eur(tx.amount)}</div>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <span className="text-[12px] text-faint whitespace-nowrap">{formatDay(tx.date, { day: 'numeric', month: 'short' })}</span>
                    {closed ? (
                      <span className="text-[12px] text-faint">Mois clôturé : non importé</span>
                    ) : (
                      <select aria-label={`Catégorie de ${tx.name || tx.label}`} value={target} onChange={(e) => setTarget(tx.id, e.target.value)}
                        className="input !min-h-[36px] !py-1 !text-[13px] flex-1 min-w-0" style={{ borderColor: color }}>
                        <option value="ignore">Ignorer</option>
                        {!tx.credit && <option value="autre">Dépense : Hors budget</option>}
                        {options.map((o) => <option key={o.id} value={o.id}>{optionLabel(o, tx.credit)}</option>)}
                      </select>
                    )}
                    {!closed && WHY[why] && target === suggested && <Chip tone="accent" className="!px-2 !py-0.5"><Sparkles size={11} />{WHY[why]}</Chip>}
                  </div>
                </div>
              );
            })}
          </div>
          {hiddenCredits > 0 && (
            <button onClick={() => setShowCredits(true)} className="mb-3 w-full text-[13px] text-accent">
              Afficher {hiddenCredits} rentrée{hiddenCredits > 1 ? 's' : ''} d'argent ignorée{hiddenCredits > 1 ? 's' : ''} (salaire, virements reçus…)
            </button>
          )}
          {rows.length > 0 && <p className="mb-3 text-[12px] text-faint">Le salaire est déjà compté dans ton budget : laisse-le sur « Ignorer ». Un prélèvement relié à une charge fixe la coche comme payée, au montant réel. Les mois de {[...new Set(rows.map((r) => r.tx.date.slice(0, 7)))].map((k) => monthLabel(k).toLowerCase()).join(', ')} seront mis à jour.</p>}
          <div className="sticky bottom-0 bg-card pt-2 pb-1">
            <PrimaryBtn onClick={confirm} disabled={!toImport && !hasUpdate}>{toImport ? `Importer ${toImport} opération${toImport > 1 ? 's' : ''}${total ? ` · ${eur(total, 0)}` : ''}` : 'Mettre à jour mon budget'}</PrimaryBtn>
          </div>
        </>
      )}
    </Sheet>
  );
}

/**
 * Bouton « Coller » : lit le presse-papiers et fait tout l'import d'un coup. Si l'iPhone refuse l'accès
 * ou si le texte n'est pas le bon, la feuille s'ouvre avec une zone où le coller à la main.
 */
export function usePasteImport() {
  const { state, update, openSheet } = useApp();
  const run = async (text) => {
    const pack = await readPack(text);
    const problem = pack && packProblem(state, pack);
    if (problem) { openSheet('paste', { error: problem }); return; }
    const res = pack && importPack(state, pack);
    if (!res) { openSheet('paste', { error: !!String(text ?? '').trim() }); return; }
    // Pas de message « Annuler » : il couvrirait le bouton « Voir mon budget », et la feuille propose déjà l'annulation.
    update(() => res.state);
    openSheet('paste', { before: state, count: (res.prepared?.rows.filter((r) => r.target !== 'ignore').length ?? 0) + res.added, subs: (res.prepared?.subs ?? []).filter((x) => !pack.plan?.stop?.includes(x.name)), notes: pack.notes, removed: removedBy(state, pack.plan) });
  };
  const paste = async () => {
    let text = '';
    try { text = await navigator.clipboard.readText(); } catch (e) { /* accès refusé : saisie à la main */ }
    await run(text);
  };
  return { paste, run };
}

const PASTE_ERRORS = {
  true: "Ce n'est pas le bon texte. Copie celui préparé par Claude en entier, de BUDGET1 à FIN.",
  old: "Ce texte est plus ancien que le plan déjà dans l'appli. Rien n'a changé. Copie le dernier texte de Claude.",
  update: "L'appli n'est pas encore à jour. Rien n'a changé. Ferme-la complètement, rouvre-la avec internet, attends 10 secondes et recolle.",
};

export function PasteSheet() {
  const { state, sheet, closeSheet, replaceState, notify, go } = useApp();
  const { run } = usePasteImport();
  const [text, setText] = useState('');
  const open = sheet?.type === 'paste';
  if (!open) return null;
  const { before, count, subs, notes, removed, error } = sheet.data;
  const close = () => { setText(''); closeSheet(); };

  if (before) {
    const lines = [
      state.planRev && ['Plan', `${formatDay(state.planRev.slice(0, 10))} à ${state.planRev.slice(11)}`],
      count > 0 && ['Dépenses ajoutées', count],
      state.cash && ['Sur ton compte', eur(bankNow(state))],
      state.cash && walletNow(state) !== 0 && ['En liquide', eur(walletNow(state))],
      state.cash && ['De côté pour tes projets', eur(state.cash.aside)],
      ...(notes || []),
      removed?.length > 0 && ['Lignes retirées', removed.join(', ')],
      !notes && state.autoDaily != null && ['Dépenses perso par mois', eur(state.autoDaily)],
      subs.length > 0 && ['Abonnements ajoutés', subs.map((x) => x.name).join(', ')],
    ].filter(Boolean);
    return (
      <Sheet open onClose={close} title="C'est fait">
        <dl className="card divide-y divide-line mb-4 text-[15px]">
          {lines.map(([l, v]) => <div key={l} className="flex justify-between gap-3 px-4 py-3"><dt className="text-muted">{l}</dt><dd className="num font-semibold text-right">{v}</dd></div>)}
        </dl>
        <PrimaryBtn onClick={() => { close(); go('home'); }}><Check size={18} /> Voir mon budget</PrimaryBtn>
        <GhostBtn className="mt-3 w-full" onClick={() => { replaceState(before); close(); notify('Import annulé'); }}>Annuler cet import</GhostBtn>
      </Sheet>
    );
  }
  return (
    <Sheet open onClose={close} title="Coller le texte de Claude">
      {error && <div className="mb-4 rounded-2xl border border-bad/40 bg-bad/10 p-4 text-[14px] text-bad flex gap-2"><AlertTriangle size={18} className="shrink-0" />{PASTE_ERRORS[error] || PASTE_ERRORS.true}</div>}
      <Field label="Le texte préparé par Claude" hint="Appuie longtemps dans la case, puis choisis Coller.">
        <textarea id="paste-text" value={text} onChange={(e) => setText(e.target.value)} rows={5} placeholder="BUDGET1…" className="input w-full !text-[16px]" />
      </Field>
      <PrimaryBtn onClick={() => run(text)} disabled={!text.trim()}>Importer</PrimaryBtn>
    </Sheet>
  );
}
