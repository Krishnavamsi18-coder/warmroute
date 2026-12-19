import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { client, call, type Schema } from '../../lib/api';
import { useSession } from '../../app/session';
import { useOverview } from '../../app/useOverview';
import { custom } from '../../lib/outputs';
import { fmtNum, relMinutes } from '../../lib/format';
import { MicButton, Notice, PageTitle, Ring, Spinner, Stepper, Toggle, useCountdown } from '../../components/ui';
import { freeBeds } from '../../../shared/shelter-match';

type Shelter = Schema['Shelter']['type'];
type Hold = Schema['BedHold']['type'];

export function ManagerConsole() {
  const { t, i18n } = useTranslation();
  const s = useSession();
  const { data } = useOverview();
  const [all, setAll] = useState<{ id: string; nameEn: string; nameHi: string }[]>([]);
  const [shelterId, setShelterId] = useState<string | null>(null);
  const [shelter, setShelter] = useState<Shelter | null>(null);
  const [holds, setHolds] = useState<Hold[]>([]);
  const [occ, setOcc] = useState(0);
  const [blankets, setBlankets] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [parsed, setParsed] = useState<{ bedsOccupied?: number; bedsFree?: number; blanketsInStock?: number; markFull?: boolean } | null>(null);
  const [apiKey, setApiKey] = useState<string | null>(null);
  const saveTimer = useRef<number | null>(null);
  const hi = i18n.language === 'hi';
  const isAdmin = s.groups.includes('ADMIN');

  useEffect(() => {
    if (data?.managedShelter?.id) setShelterId(data.managedShelter.id);
    if (isAdmin) client.models.Shelter.list({ limit: 200 }).then((r) => {
      setAll(r.data.map((x) => ({ id: x.id, nameEn: x.nameEn, nameHi: x.nameHi })));
      if (!data?.managedShelter?.id && r.data[0]) setShelterId((cur) => cur ?? r.data[0].id);
    });
  }, [data?.managedShelter?.id, isAdmin]);

  useEffect(() => {
    if (!shelterId) return;
    const sub = client.models.Shelter.observeQuery({ filter: { id: { eq: shelterId } } }).subscribe({
      next: ({ items }) => {
        const x = items.find((i) => i.id === shelterId) ?? null;
        setShelter(x);
        if (x && !dirty) { setOcc(x.bedsOccupied); setBlankets(x.blanketsInStock); }
      },
    });
    const hs = client.models.BedHold.observeQuery({ filter: { shelterId: { eq: shelterId } } }).subscribe({ next: ({ items }) => setHolds(items) });
    return () => { sub.unsubscribe(); hs.unsubscribe(); };
  }, [shelterId]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (patch: Record<string, unknown> = {}) => {
    if (!shelterId) return;
    setSaving(true);
    const r = await call<{ ok: boolean; pointsAwarded?: boolean }>(client.mutations.managerUpdate({ shelterId, bedsOccupied: occ, blanketsInStock: blankets, source: 'console', ...patch })).catch(() => ({ ok: false }));
    setSaving(false);
    setDirty(false);
    setSaved(r.ok ? ((r as { pointsAwarded?: boolean }).pointsAwarded ? t('manager.savedPoints') : t('manager.saved')) : t('manager.saveFailed'));
  };
  // Optimistic counters: save 1.2 s after the last tap.
  const bump = (fn: () => void) => {
    fn(); setDirty(true); setSaved(null);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => document.getElementById('wr-save')?.click(), 1200);
  };

  if (!data) return <div className="p-8 grid place-items-center"><Spinner /></div>;
  if (!shelterId && !isAdmin) {
    return <main className="mx-auto max-w-xl px-4 py-8"><Notice tone="info">{t('manager.noShelter')}</Notice></main>;
  }
  if (!shelter) return <div className="p-8 grid place-items-center"><Spinner /></div>;

  const active = holds.filter((h) => h.status === 'ACTIVE');
  const free = freeBeds({ bedsTotal: shelter.bedsTotal, bedsOccupied: occ, bedsHeld: shelter.bedsHeld });
  const stale = shelter.lastUpdatedAt && Date.now() - new Date(shelter.lastUpdatedAt).getTime() > 2 * 3600_000;

  return (
    <main className="mx-auto max-w-4xl px-4 py-5 space-y-6">
      <PageTitle title={hi ? shelter.nameHi : shelter.nameEn} sub={`${t(`category.${shelter.category ?? 'men'}`)} · ${t('manager.updated', { when: relMinutes(shelter.lastUpdatedAt, i18n.language) })}`}>
        {isAdmin && all.length > 0 && (
          <select className="field !w-auto" value={shelterId ?? ''} onChange={(e) => setShelterId(e.target.value)} aria-label={t('manager.pickShelter')}>
            {all.map((x) => <option key={x.id} value={x.id}>{hi ? x.nameHi : x.nameEn}</option>)}
          </select>
        )}
      </PageTitle>
      {stale && <Notice tone="warn">{t('manager.stale')}</Notice>}

      {active.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-xl font-bold text-ember-400">{t('manager.incoming', { n: active.length })}</h2>
          {active.map((h) => <IncomingCard key={h.id} hold={h} />)}
        </section>
      )}

      <section className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-[20px] bg-night-800/70 border border-white/10 p-5">
          <p className="font-semibold">{t('manager.occupied')}</p>
          <p className="text-sm text-paper/60">{t('manager.ofTotal', { total: shelter.bedsTotal })}</p>
          <div className="mt-3"><Stepper big value={occ} min={0} max={shelter.bedsTotal} label={t('manager.occupied')} onChange={(v) => bump(() => setOcc(v))} /></div>
          <p className={`mt-3 text-lg font-bold ${free === 0 ? 'text-danger-500' : free < 5 ? 'text-ember-400' : 'text-ok-500'}`}>{t('manager.freeNow', { n: free, held: shelter.bedsHeld })}</p>
        </div>
        <div className="rounded-[20px] bg-night-800/70 border border-white/10 p-5">
          <p className="font-semibold">{t('manager.blankets')}</p>
          <p className="text-sm text-paper/60">{t('manager.inStock')}</p>
          <div className="mt-3"><Stepper big value={blankets} min={0} max={100000} label={t('manager.blankets')} onChange={(v) => bump(() => setBlankets(v))} /></div>
        </div>
      </section>
      <div className="flex flex-wrap gap-3 items-center">
        <button id="wr-save" className="btn-primary" disabled={saving || !dirty} onClick={() => void save()}>{saving ? t('manager.saving') : t('manager.save')}</button>
        <button className="btn-danger" onClick={() => void save({ markFull: true })}>{t('manager.markFull')}</button>
        {saved && <span role="status" className="text-paper/80">{saved}</span>}
      </div>

      <section className="rounded-[20px] border border-white/10 p-5 space-y-3">
        <h2 className="text-xl font-bold">{t('manager.quickUpdate')}</h2>
        <p className="text-paper/70">{t('manager.quickHint')}</p>
        <textarea className="field min-h-20 py-3" value={text} onChange={(e) => { setText(e.target.value); setParsed(null); }} placeholder="aaj 12 bistar khali hain, 30 kambal bache" />
        <div className="flex flex-wrap gap-3 items-center">
          <MicButton onText={(x) => { setText(x); setParsed(null); }} />
          <button className="btn-ghost" disabled={!text.trim()} onClick={async () => {
            const r = await call<{ parsed: typeof parsed }>(client.mutations.parseShelterUpdate({ text })).catch(() => null);
            setParsed(r?.parsed ?? {});
          }}>{t('manager.parse')}</button>
        </div>
        {parsed && (
          <div className="rounded-xl bg-night-900/60 p-4 space-y-2">
            {parsed.bedsFree === undefined && parsed.bedsOccupied === undefined && parsed.blanketsInStock === undefined && !parsed.markFull
              ? <p>{t('manager.parseNothing')}</p>
              : (
                <>
                  <ul className="space-y-1">
                    {parsed.bedsFree !== undefined && <li>{t('manager.parsedFree', { n: parsed.bedsFree })}</li>}
                    {parsed.bedsOccupied !== undefined && <li>{t('manager.parsedOcc', { n: parsed.bedsOccupied })}</li>}
                    {parsed.blanketsInStock !== undefined && <li>{t('manager.parsedBlankets', { n: parsed.blanketsInStock })}</li>}
                    {parsed.markFull && <li>{t('manager.parsedFull')}</li>}
                  </ul>
                  <button className="btn-primary" onClick={async () => {
                    const newOcc = parsed.bedsOccupied ?? (parsed.bedsFree !== undefined ? Math.max(0, shelter.bedsTotal - parsed.bedsFree - shelter.bedsHeld) : occ);
                    const newBl = parsed.blanketsInStock ?? blankets;
                    setOcc(newOcc); setBlankets(newBl);
                    setSaving(true);
                    const r = await call<{ ok: boolean }>(client.mutations.managerUpdate({ shelterId: shelter.id, bedsOccupied: newOcc, blanketsInStock: newBl, markFull: parsed.markFull ?? undefined, source: 'voice_text' })).catch(() => ({ ok: false }));
                    setSaving(false); setParsed(null); setText(''); setSaved(r.ok ? t('manager.saved') : t('manager.saveFailed'));
                  }}>{t('manager.confirmParsed')}</button>
                </>
              )}
          </div>
        )}
      </section>

      <section className="rounded-[20px] border border-white/10 p-5 space-y-1">
        <h2 className="text-xl font-bold mb-2">{t('manager.facilities')}</h2>
        <Toggle label={t('manager.openTonight')} checked={!!shelter.openTonight} onChange={(v) => void save({ openTonight: v })} />
        <Toggle label={t('facility.hotWater')} checked={!!shelter.hasHotWater} onChange={(v) => void save({ hasHotWater: v })} />
        <Toggle label={t('facility.toilet')} checked={!!shelter.hasToilet} onChange={(v) => void save({ hasToilet: v })} />
        <Toggle label={t('facility.womenStaff')} checked={!!shelter.womenStaff} onChange={(v) => void save({ womenStaff: v })} />
        <Toggle label={t('facility.open24h')} checked={!!shelter.open24h} onChange={(v) => void save({ open24h: v })} />
      </section>

      <section className="rounded-[20px] border border-white/10 p-5 space-y-3">
        <h2 className="text-xl font-bold">{t('manager.apiTitle')}</h2>
        <p className="text-paper/70">{t('manager.apiBody')}</p>
        {apiKey ? (
          <>
            <Notice tone="warn">{t('manager.apiOnce')}</Notice>
            <pre className="overflow-x-auto rounded-xl bg-night-950 p-4 text-sm text-frost-100 whitespace-pre-wrap break-all">{`curl -X POST "${custom.occupancyApiUrl ?? ''}shelters/${shelter.id}/occupancy" \\
  -H "x-shelter-key: ${apiKey}" -H "content-type: application/json" \\
  -d '{"bedsOccupied": ${occ}, "blanketsInStock": ${blankets}}'`}</pre>
          </>
        ) : (
          <button className="btn-ghost" onClick={async () => { const r = await call<{ apiKey?: string }>(client.mutations.rotateShelterKey({ shelterId: shelter.id })).catch(() => ({} as { apiKey?: string })); setApiKey(r.apiKey ?? null); }}>{t('manager.apiRotate')}</button>
        )}
        <a className="inline-block text-ember-400 underline min-h-12 py-3" href={`/feedback/${shelter.id}`} target="_blank" rel="noreferrer">{t('manager.feedbackLink')}</a>
      </section>
      <p className="text-sm text-paper/60">{t('manager.quality', { q: fmtNum(shelter.qualityScore, i18n.language, 1), n: shelter.feedbackCount ?? 0 })}</p>
    </main>
  );
}

function IncomingCard({ hold }: { hold: Hold }) {
  const { t } = useTranslation();
  const left = useCountdown(hold.expiresAt);
  const [busy, setBusy] = useState(false);
  return (
    <div className="rounded-[16px] border-2 border-ember-500 bg-ember-500/10 p-4 flex items-center gap-4">
      <Ring seconds={left} total={45 * 60} size={72}><span className="text-sm font-bold tabular-nums">{Math.floor(left / 60)}′</span></Ring>
      <div className="flex-1 min-w-0">
        <p className="text-lg font-bold">{t('manager.incomingPeople', { n: hold.beds })}</p>
        <p className="text-paper/75 truncate">{hold.officerName} · {hold.officerNgo} · {t('manager.from', { place: hold.landmark })}</p>
        {hold.needs?.length ? <p className="text-sm text-paper/65">{hold.needs.filter(Boolean).map((n: string | null) => t(`needs.${n}`)).join(', ')}</p> : null}
      </div>
      <div className="flex flex-col gap-2">
        <button className="btn bg-ok-500 text-night-950" disabled={busy} onClick={async () => { setBusy(true); await call(client.mutations.holdAction({ holdId: hold.id, action: 'ARRIVED' })).catch(() => null); setBusy(false); }}>{t('manager.arrived')}</button>
        <button className="btn-ghost !min-h-12 text-sm" disabled={busy} onClick={async () => { setBusy(true); await call(client.mutations.holdAction({ holdId: hold.id, action: 'NO_SHOW' })).catch(() => null); setBusy(false); }}>{t('manager.noShow')}</button>
      </div>
    </div>
  );
}
