import { useEffect, useRef, useState } from 'react';
import { Send, Sparkles, Undo2, KeyRound, WifiOff, Trash2 } from 'lucide-react';
import { useApp } from '../lib/store';
import { uid } from '../lib/format';
import { loadApiKey, loadChat, loadModel, saveChat } from '../lib/storage';
import { runAssistant } from '../lib/assistant';
import { PrimaryBtn, Sheet } from './ui';

const SUGGESTIONS = [
  "J'ai prévu d'acheter un téléphone à 600 € en 4 fois",
  'Je dois peut-être payer le dentiste en janvier, environ 150 €',
  'Je pourrais recevoir 200 € en février, mais rien de sûr',
];

export function AssistantSheet() {
  const { state, sheet, closeSheet, updateUndoable, replaceState, notify, go } = useApp();
  const open = sheet?.type === 'assistant';
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [apiKey, setApiKey] = useState(null); // null = pas encore lu
  const [model, setModel] = useState('');
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const snaps = useRef(new Map()); // état d'avant chaque réponse qui a modifié le budget (session en cours)
  const note = useRef('');
  const loaded = useRef(false);
  const endRef = useRef(null);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  useEffect(() => {
    if (!open) return;
    loadApiKey().then(setApiKey);
    loadModel().then(setModel);
    if (!loaded.current) loadChat().then((m) => { setMsgs(m); loaded.current = true; });
  }, [open]);

  useEffect(() => {
    if (loaded.current) saveChat(msgs.filter((m) => m.role !== 'error').slice(-40));
  }, [msgs]);

  useEffect(() => { if (open) endRef.current?.scrollIntoView({ block: 'end' }); }, [open, msgs, busy]);

  const lastChange = [...msgs].reverse().find((m) => m.role === 'assistant' && m.changes?.length);

  const send = async (raw) => {
    const t = (raw ?? text).trim();
    if (!t || busy || !apiKey || !online) return;
    const userMsg = { id: uid(), role: 'user', text: t };
    const history = msgs.filter((m) => m.role === 'user' || m.role === 'assistant').slice(-12);
    while (history.length && history[0].role !== 'user') history.shift();
    setText('');
    setBusy(true);
    setMsgs((m) => [...m.filter((x) => x.role !== 'error'), userMsg]);
    const prefix = note.current;
    note.current = '';
    try {
      const r = await runAssistant({ apiKey, model, history, userText: prefix ? `${prefix}\n\n${t}` : t, state });
      const id = uid();
      if (r.changed) {
        snaps.current.set(id, state);
        updateUndoable(() => r.state, `Assistant : ${r.changes.length} modification${r.changes.length > 1 ? 's' : ''}`, 'good');
      }
      setMsgs((m) => [...m, {
        id, role: 'assistant', text: r.text, changes: r.changes,
        apiText: r.changes.length ? `${r.text}\n[Modifications effectuées : ${r.changes.join(' ; ')}]` : r.text,
      }]);
    } catch (e) {
      note.current = prefix;
      setMsgs((m) => [...m.filter((x) => x.id !== userMsg.id), { id: uid(), role: 'error', text: e.message || "L'assistant n'a pas répondu." }]);
      setText(t);
    } finally {
      setBusy(false);
    }
  };

  const undo = (m) => {
    const before = snaps.current.get(m.id);
    if (!before) return;
    replaceState(before);
    snaps.current.delete(m.id);
    note.current = `[Note : l'utilisateur a annulé ces modifications : ${m.changes.join(' ; ')}]`;
    setMsgs((all) => all.map((x) => (x.id === m.id ? { ...x, undone: true } : x)));
    notify('Modifications annulées');
  };

  const clear = () => { setMsgs([]); saveChat([]); snaps.current.clear(); note.current = ''; };

  return (
    <Sheet open={open} onClose={closeSheet} title="Assistant" full>
      {apiKey === '' ? (
        <div className="card p-4 space-y-3">
          <div className="flex items-start gap-3">
            <KeyRound size={20} className="text-accent shrink-0 mt-0.5" />
            <div className="text-[14px]">
              <div className="font-semibold">Ajoute ta clé Gemini pour commencer</div>
              <div className="text-muted">Une clé gratuite de Google AI Studio suffit. Elle reste sur cet appareil et n'est jamais dans tes sauvegardes.</div>
            </div>
          </div>
          <PrimaryBtn onClick={() => { closeSheet(); go('settings'); }}>Ouvrir les Réglages</PrimaryBtn>
        </div>
      ) : (
        <div className="flex flex-col">
          <div className="min-h-[46vh] space-y-3 pb-3">
            {msgs.length === 0 && (
              <div className="pt-2">
                <div className="flex items-center gap-2 text-accent mb-2"><Sparkles size={18} /><span className="text-[15px] font-semibold">Dis-moi ce qui t'attend</span></div>
                <p className="text-[14px] text-muted mb-3">Une dépense prévue, une facture incertaine, un achat en plusieurs fois… Je te pose les questions qu'il faut et j'adapte le budget.</p>
                <div className="flex flex-col gap-2">
                  {SUGGESTIONS.map((s) => (
                    <button key={s} onClick={() => setText(s)} className="press text-left min-h-[44px] rounded-2xl bg-card2 border border-line px-3 py-2 text-[14px] text-muted">{s}</button>
                  ))}
                </div>
              </div>
            )}

            {msgs.map((m) => (
              <div key={m.id} className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
                <div className={`max-w-[88%] ${m.role === 'user' ? '' : 'w-full'}`}>
                  <div className={`rounded-2xl px-3.5 py-2.5 text-[15px] whitespace-pre-wrap break-words ${m.role === 'user' ? 'bg-accent text-accent-ink' : m.role === 'error' ? 'bg-bad/10 border border-bad/40 text-bad' : 'bg-card2 border border-line'}`}>{m.text}</div>
                  {m.changes?.length > 0 && (
                    <div className="mt-1.5 space-y-1">
                      {m.changes.map((c, i) => <div key={i} className={`text-[12px] px-1 ${m.undone ? 'text-faint line-through' : 'text-good'}`}>✓ {c}</div>)}
                      {m.undone ? <div className="text-[12px] text-faint px-1">Annulé</div>
                        : m === lastChange && snaps.current.has(m.id) && (
                          <button onClick={() => undo(m)} className="press mt-1 min-h-[36px] px-3 rounded-full bg-card2 border border-line text-[13px] font-semibold text-accent flex items-center gap-1.5"><Undo2 size={14} /> Annuler</button>
                        )}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {busy && (
              <div className="flex justify-start" aria-live="polite">
                <div className="rounded-2xl px-4 py-3 bg-card2 border border-line text-muted text-[15px]">Je regarde ton budget…</div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {msgs.length > 0 && !busy && (
            <button onClick={clear} className="mb-2 mx-auto text-[12px] text-faint flex items-center gap-1.5 min-h-[36px]"><Trash2 size={13} /> Effacer la conversation</button>
          )}

          <div className="sticky bottom-0 bg-card pt-2">
            {!online && <div className="mb-2 flex items-center gap-2 text-[13px] text-warn"><WifiOff size={15} /> Pas de connexion : l'assistant a besoin d'internet.</div>}
            <div className="flex items-end gap-2">
              <textarea id="assistant-input" rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Écris ici…" disabled={busy || apiKey === null}
                className="input flex-1 resize-none" />
              <button onClick={() => send()} disabled={!text.trim() || busy || !online || !apiKey} aria-label="Envoyer"
                className="press h-[52px] w-[52px] shrink-0 rounded-2xl bg-accent text-accent-ink grid place-items-center disabled:opacity-40"><Send size={20} /></button>
            </div>
          </div>
        </div>
      )}
    </Sheet>
  );
}
