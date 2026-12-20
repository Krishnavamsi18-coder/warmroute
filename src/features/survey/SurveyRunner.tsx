import { useEffect, useState } from 'react';
import { Angry, Frown, Meh, Smile, Laugh } from 'lucide-react';
import { FoldedHandsIcon } from '../../components/icons';
import { useTranslation } from 'react-i18next';
import { client, call, type Schema } from '../../lib/api';
import { getPosition } from '../../lib/geolocation';
import { speak } from '../../lib/speech';
import { MicButton, Notice, PageTitle, ReadAloud, Spinner } from '../../components/ui';

type Survey = Schema['Survey']['type'];
const FACES = [Angry, Frown, Meh, Smile, Laugh];

export function SurveyRunner() {
  const { t, i18n } = useTranslation();
  const [survey, setSurvey] = useState<Survey | null | undefined>(undefined);
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [done, setDone] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const hi = i18n.language === 'hi';

  useEffect(() => {
    client.models.Survey.list({ limit: 20 }).then((r) => setSurvey(r.data.find((x) => x.active) ?? null)).catch(() => setSurvey(null));
  }, []);
  const qs = (survey?.questions ?? []).filter(Boolean) as { id: string; textEn: string; textHi: string; type: string; choices?: string | null }[];
  const q = qs[step];
  useEffect(() => { if (q) void speak(q.textHi, 'hi'); }, [step, q?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (survey === undefined) return <div className="p-8 grid place-items-center"><Spinner /></div>;
  if (!survey) return <main className="mx-auto max-w-xl p-6"><Notice tone="info">{t('survey.none')}</Notice></main>;
  if (done !== null) {
    return (
      <main className="mx-auto max-w-xl px-4 py-12 space-y-4 text-center">
        <FoldedHandsIcon className="h-16 w-16 text-ember-500" />
        <h1 className="text-2xl font-bold">{t('survey.thanks')}</h1>
        {done > 0 && <p className="text-ember-400 font-semibold">+{done} {t('sky.points')}</p>}
        <button className="btn-primary" onClick={() => { setDone(null); setStep(0); setAnswers({}); }}>{t('survey.another')}</button>
      </main>
    );
  }
  const set = (v: unknown) => setAnswers({ ...answers, [q.id]: v });
  const choices = q?.choices ? (JSON.parse(q.choices) as [string, string, string][]) : [];

  return (
    <main className="mx-auto max-w-xl px-4 py-6 space-y-6">
      <PageTitle title={hi ? survey.titleHi ?? '' : survey.titleEn ?? ''} sub={t('survey.sub')} />
      <Notice tone="info">{t('survey.consent')}</Notice>
      <p className="text-sm text-paper/60">{t('survey.progress', { n: step + 1, total: qs.length })}</p>
      <section className="rounded-md border border-white/10 bg-night-800/60 p-6 space-y-6">
        <h2 className="text-2xl font-bold leading-snug">{hi ? q.textHi : q.textEn}</h2>
        <p className="text-paper/70" lang="hi">{q.textHi}</p>
        <ReadAloud lang="hi" text={q.textHi} label={t('survey.readHi')} />
        {q.type === 'rating' && (
          <div className="grid grid-cols-5 gap-2">
            {FACES.map((f, i) => (
              <button key={i} aria-pressed={answers[q.id] === i + 1} aria-label={`${i + 1}/5`} className={`grid min-h-20 place-items-center rounded-md border-2 ${answers[q.id] === i + 1 ? 'border-ember-500 bg-ember-500/15 text-ember-400' : 'border-white/10 text-snow/80'}`} onClick={() => set(i + 1)}>{(() => { const F = f; return <F className="h-10 w-10" strokeWidth={1.5} aria-hidden />; })()}</button>
            ))}
          </div>
        )}
        {q.type === 'choice' && (
          <div className="grid gap-2">
            {choices.map(([v, en, h]) => (
              <button key={v} aria-pressed={answers[q.id] === v} className={`min-h-14 rounded-md border-2 text-lg font-semibold ${answers[q.id] === v ? 'border-ember-500 bg-ember-500/15' : 'border-white/10'}`} onClick={() => { set(v); void speak(h, 'hi'); }}>{hi ? h : en}</button>
            ))}
          </div>
        )}
        {(q.type === 'voice' || q.type === 'text') && (
          <div className="space-y-2">
            <textarea className="field min-h-24 py-4" value={(answers[q.id] as string) ?? ''} onChange={(e) => set(e.target.value)} placeholder={t('survey.typeOrSpeak')} />
            <MicButton onText={(x) => set(x)} />
          </div>
        )}
      </section>
      <div className="grid grid-cols-2 gap-4">
        <button className="btn-ghost" disabled={step === 0} onClick={() => setStep(step - 1)}>{t('common.back')}</button>
        {step < qs.length - 1 ? (
          <button className="btn-primary" onClick={() => setStep(step + 1)}>{answers[q.id] === undefined ? t('survey.skip') : t('survey.next')}</button>
        ) : (
          <button className="btn-primary" disabled={busy} onClick={async () => {
            setBusy(true);
            const p = await getPosition(5000);
            const r = await call<{ ok: boolean; points?: number }>(client.mutations.submitSurvey({ surveyId: survey.id, respondentType: 'homeless_person', answers: JSON.stringify(answers), ...(p.ok ? { lat: p.lat, lng: p.lng } : {}) })).catch(() => ({ ok: false }));
            setBusy(false);
            if (r.ok) setDone((r as { points?: number }).points ?? 0);
          }}>{t('survey.submit')}</button>
        )}
      </div>
    </main>
  );
}
