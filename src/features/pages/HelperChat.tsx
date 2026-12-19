import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { client, call } from '../../lib/api';
import { useSession } from '../../app/session';
import { backendConfigured } from '../../lib/amplify';
import { CloseButton, Spinner } from '../../components/ui';

type Msg = { role: 'user' | 'assistant'; text: string };

/** WarmRoute Helper: bilingual help chat (Bedrock agent when enabled; rule-based answers + nearest-shelter tool otherwise). */
export function HelperChat({ inHeader = false }: { inHeader?: boolean }) {
  const { t, i18n } = useTranslation();
  const s = useSession();
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs, open]);
  if (!backendConfigured) return null;

  const send = async (text: string) => {
    if (!text.trim()) return;
    const next: Msg[] = [...msgs, { role: 'user', text: text.trim() }];
    setMsgs(next); setInput(''); setBusy(true);
    try {
      const r = await call<{ reply: string }>(client.mutations.helperChat({ messages: JSON.stringify(next.slice(-8)), lang: i18n.language }, { authMode: s.signedIn ? 'userPool' : 'identityPool' }));
      setMsgs([...next, { role: 'assistant', text: r.reply }]);
    } catch {
      setMsgs([...next, { role: 'assistant', text: t('helper.error') }]);
    }
    setBusy(false);
  };

  return (
    <>
      <button className={inHeader ? 'btn-ghost !min-h-12 !w-12 !p-0 rounded-full' : 'fixed z-40 left-4 bottom-6 h-14 px-4 rounded-full bg-night-700 border border-white/15 shadow-lg flex items-center gap-2 font-semibold'} onClick={() => setOpen(true)} aria-label={t('helper.open')}>
        <svg viewBox="0 0 24 24" className="h-5 w-5 text-ember-400" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M4 5h16v11H9l-5 4z" /></svg>
        {!inHeader && <span className="hidden sm:inline">{t('helper.label')}</span>}
      </button>
      {open && (
        <div className="fixed inset-0 sm:inset-auto sm:right-4 sm:top-20 sm:w-[380px] sm:h-[560px] z-50 text-left bg-night-800 sm:rounded-[20px] border border-white/10 flex flex-col" role="dialog" aria-label={t('helper.title')}>
          <div className="flex items-center justify-between p-4 border-b border-white/8">
            <div><p className="font-bold">{t('helper.title')}</p><p className="text-xs text-paper/60">{t('helper.sub')}</p></div>
            <CloseButton onClick={() => setOpen(false)} />
          </div>
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {msgs.length === 0 && (
              <div className="space-y-2">
                <p className="text-paper/75">{t('helper.hello')}</p>
                {['q1', 'q2', 'q3', 'q4'].map((q) => (
                  <button key={q} className="block w-full text-left rounded-xl border border-white/12 px-3 min-h-12" onClick={() => void send(t(`helper.${q}`))}>{t(`helper.${q}`)}</button>
                ))}
              </div>
            )}
            {msgs.map((m, i) => (
              <div key={i} className={`max-w-[85%] rounded-2xl px-4 py-2.5 whitespace-pre-line ${m.role === 'user' ? 'ml-auto bg-ember-500 text-night-950' : 'bg-night-900 text-paper'}`}>{m.text}</div>
            ))}
            {busy && <Spinner label={t('helper.thinking')} />}
            <div ref={end} />
          </div>
          <form className="p-3 border-t border-white/8 flex gap-2" onSubmit={(e) => { e.preventDefault(); void send(input); }}>
            <input className="field" value={input} onChange={(e) => setInput(e.target.value)} placeholder={t('helper.placeholder')} aria-label={t('helper.placeholder')} />
            <button className="btn-primary" disabled={busy || !input.trim()}>{t('helper.send')}</button>
          </form>
          <p className="px-4 pb-3 text-xs text-paper/50">{t('helper.disclaimer')}</p>
        </div>
      )}
    </>
  );
}
