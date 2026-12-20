import { useEffect, useState } from 'react';
import { Angry, Frown, Meh, Smile, Laugh } from 'lucide-react';
import { FoldedHandsIcon } from '../../components/icons';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { client, call } from '../../lib/api';
import { useSession } from '../../app/session';
import { MicButton, Notice, ReadAloud, Spinner } from '../../components/ui';
import { RATING_KEYS } from '../../../shared/quality';

const FACES = [Angry, Frown, Meh, Smile, Laugh];

/** Shelter feedback — opens from the printed QR poster, works without login. */
export function FeedbackPage() {
  const { shelterId = '' } = useParams();
  const { t, i18n } = useTranslation();
  const s = useSession();
  const [shelter, setShelter] = useState<{ nameEn: string; nameHi: string; area?: string } | null | undefined>(undefined);
  const [ratings, setRatings] = useState<Record<string, number>>({});
  const [comment, setComment] = useState('');
  const [assisted, setAssisted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ qualityScore?: number | null } | null>(null);
  const [err, setErr] = useState(false);
  const authMode = s.signedIn ? 'userPool' : 'identityPool';
  const hi = i18n.language === 'hi';

  useEffect(() => {
    if (s.loading) return;
    call<{ ok: boolean; shelter?: { nameEn: string; nameHi: string; area?: string } }>(client.queries.shelterPublic({ shelterId }, { authMode }))
      .then((r) => setShelter(r.ok ? r.shelter ?? null : null)).catch(() => setShelter(null));
  }, [shelterId, s.loading]); // eslint-disable-line react-hooks/exhaustive-deps

  if (shelter === undefined) return <div className="p-8 grid place-items-center"><Spinner /></div>;
  if (shelter === null) return <main className="mx-auto max-w-xl p-6"><Notice tone="error">{t('feedback.notFound')}</Notice></main>;

  if (done) {
    return (
      <main className="mx-auto max-w-xl px-4 py-12 space-y-4 text-center">
        <FoldedHandsIcon className="h-16 w-16 text-ember-500" />
        <h1 className="text-2xl font-bold">{t('feedback.thanks')}</h1>
        <p className="text-paper/75">{t('feedback.thanksBody')}</p>
        <button className="btn-ghost" onClick={() => { setDone(null); setRatings({}); setComment(''); }}>{t('feedback.another')}</button>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-6 space-y-6">
      <div>
        <p className="text-ember-400 font-semibold">{t('feedback.kicker')}</p>
        <h1 className="text-[1.8rem] font-semibold leading-tight">{hi ? shelter.nameHi : shelter.nameEn}</h1>
        <p className="text-paper/70">{t('feedback.sub')}</p>
      </div>
      <ReadAloud text={t('feedback.readAloud')} />
      {s.groups.includes('OFFICER') && (
        <label className="flex items-center gap-4 min-h-12"><input type="checkbox" className="h-5 w-5 accent-ember-500" checked={assisted} onChange={(e) => setAssisted(e.target.checked)} />{t('feedback.assisted')}</label>
      )}
      {RATING_KEYS.map((k) => (
        <fieldset key={k}>
          <legend className="font-semibold mb-2">{t(`rating.${k}`)}</legend>
          <div className="grid grid-cols-5 gap-2">
            {FACES.map((f, i) => (
              <button key={i} type="button" aria-pressed={ratings[k] === i + 1} aria-label={`${t(`rating.${k}`)}: ${i + 1}/5`}
                className={`grid min-h-16 place-items-center rounded-sm border-2 ${ratings[k] === i + 1 ? 'border-ember-500 bg-ember-500/15 text-ember-400' : 'border-white/10 bg-night-800/60 text-snow/80'}`}
                onClick={() => setRatings({ ...ratings, [k]: i + 1 })}>{(() => { const F = f; return <F className="h-8 w-8" strokeWidth={1.5} aria-hidden />; })()}</button>
            ))}
          </div>
        </fieldset>
      ))}
      <label className="block">
        <span className="block font-semibold mb-1">{t('feedback.comment')}</span>
        <textarea className="field min-h-24 py-4" value={comment} onChange={(e) => setComment(e.target.value.slice(0, 600))} placeholder={t('feedback.commentPh')} />
      </label>
      <MicButton onText={(x) => setComment(x.slice(0, 600))} />
      {err && <Notice tone="error">{t('feedback.error')}</Notice>}
      <button className="btn-primary w-full text-lg" disabled={busy || Object.keys(ratings).length === 0} onClick={async () => {
        setBusy(true); setErr(false);
        try {
          const r = await call<{ ok: boolean; qualityScore?: number | null }>(client.mutations.submitFeedback({
            subjectType: 'shelter', subjectId: shelterId, ratings: JSON.stringify(ratings), comment, language: i18n.language, collectedBy: assisted ? 'officer_assisted' : s.signedIn ? 'self' : 'qr',
          }, { authMode }));
          if (!r.ok) throw new Error();
          setDone(r);
        } catch { setErr(true); }
        setBusy(false);
      }}>{busy ? t('common.sending') : t('feedback.send')}</button>
      <p className="text-xs text-paper/50">{t('feedback.privacy')}</p>
    </main>
  );
}
