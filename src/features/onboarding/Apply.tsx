import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { uploadData } from 'aws-amplify/storage';
import { client, call } from '../../lib/api';
import { useSession } from '../../app/session';
import { Notice, PageTitle, Spinner } from '../../components/ui';

const DARPAN = /^[A-Z]{2}\/\d{4}\/\d{7}$/;
type Doc = 'idCard' | 'letter' | 'selfie';

export function Apply() {
  const { kind = 'officer' } = useParams();
  const isOfficer = kind !== 'manager';
  const { t, i18n } = useTranslation();
  const s = useSession();
  const nav = useNavigate();
  const [form, setForm] = useState({ displayName: s.name ?? '', ngoName: '', darpanId: '', designation: '', shelterId: '' });
  const [files, setFiles] = useState<Partial<Record<Doc, File>>>({});
  const [shelters, setShelters] = useState<{ id: string; nameEn: string; nameHi: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ checklist?: { labelEn: string; labelHi: string; result: string; detail?: string }[]; faceMatchScore?: number | null } | null>(null);

  useEffect(() => {
    if (!isOfficer) client.models.Shelter.list({ limit: 200 }).then((r) => setShelters(r.data.map((x) => ({ id: x.id, nameEn: x.nameEn, nameHi: x.nameHi }))));
  }, [isOfficer]);

  const docs: Doc[] = isOfficer ? ['idCard', 'letter', 'selfie'] : ['idCard', 'selfie'];
  const darpanOk = !isOfficer || DARPAN.test(form.darpanId.trim().toUpperCase());
  const ready = form.displayName.trim() && (isOfficer ? form.ngoName.trim() && darpanOk : form.shelterId) && docs.every((d) => files[d]);

  async function submit() {
    setBusy(true); setError(null);
    try {
      const keys: Partial<Record<Doc, string>> = {};
      for (const d of docs) {
        const f = files[d]!;
        const ext = f.type === 'image/png' ? 'png' : f.type === 'image/webp' ? 'webp' : 'jpg';
        const r = await uploadData({ path: ({ identityId }) => `verification/${identityId}/${d}-${Date.now()}.${ext}`, data: f, options: { contentType: f.type } }).result;
        keys[d] = r.path;
      }
      const res = await call<{ ok: boolean; error?: string; verification?: { checklist?: never[]; faceMatchScore?: number | null } }>(client.mutations.submitApplication({
        kind: isOfficer ? 'OFFICER' : 'SHELTER_MANAGER', displayName: form.displayName, ngoName: form.ngoName, darpanId: form.darpanId.trim().toUpperCase(),
        designation: form.designation, shelterId: form.shelterId || undefined, idCardKey: keys.idCard, letterKey: keys.letter, selfieKey: keys.selfie,
      }));
      if (!res.ok) throw new Error(res.error);
      setDone(res.verification ?? {});
    } catch (e) {
      setError((e as Error).message === 'already_pending' ? t('apply.alreadyPending') : t('apply.error'));
    }
    setBusy(false);
  }

  if (done) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-8 space-y-5">
        <PageTitle title={t('apply.doneTitle')} sub={t('apply.doneBody')} />
        {done.checklist && (
          <ul className="space-y-2">
            {done.checklist.map((c, i) => (
              <li key={i} className="flex gap-3 rounded-xl bg-night-800/60 px-4 py-3">
                <span className={c.result === 'pass' ? 'text-ok-500' : c.result === 'fail' ? 'text-danger-500' : 'text-frost-300'}>{t(`apply.result.${c.result}`)}</span>
                <span>{i18n.language === 'hi' ? c.labelHi : c.labelEn}</span>
              </li>
            ))}
          </ul>
        )}
        <Notice tone="info">{t('apply.humanReview')}</Notice>
        <button className="btn-primary w-full" onClick={() => nav('/home')}>{t('apply.continueCitizen')}</button>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-8 space-y-6">
      <PageTitle title={isOfficer ? t('apply.officerTitle') : t('apply.managerTitle')} sub={t('apply.sub')} />
      <div className="grid gap-4">
        <Field label={t('apply.name')}><input className="field" value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} maxLength={80} /></Field>
        {isOfficer ? (
          <>
            <Field label={t('apply.ngo')}><input className="field" value={form.ngoName} onChange={(e) => setForm({ ...form, ngoName: e.target.value })} maxLength={120} /></Field>
            <Field label={t('apply.darpan')} hint={t('apply.darpanHint')} error={form.darpanId && !darpanOk ? t('apply.darpanBad') : undefined}>
              <input className="field uppercase" value={form.darpanId} onChange={(e) => setForm({ ...form, darpanId: e.target.value })} placeholder="DL/2019/0234567" maxLength={20} />
            </Field>
            <Field label={t('apply.designation')}><input className="field" value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} maxLength={80} /></Field>
          </>
        ) : (
          <Field label={t('apply.shelter')}>
            <select className="field" value={form.shelterId} onChange={(e) => setForm({ ...form, shelterId: e.target.value })}>
              <option value="">{t('apply.pickShelter')}</option>
              {shelters.map((x) => <option key={x.id} value={x.id}>{i18n.language === 'hi' ? x.nameHi : x.nameEn}</option>)}
            </select>
          </Field>
        )}
        {docs.map((d) => (
          <Field key={d} label={t(`apply.doc.${d}`)} hint={t(`apply.docHint.${d}`)}>
            <input type="file" accept="image/jpeg,image/png,image/webp" {...(d === 'selfie' ? { capture: 'user' as const } : {})}
              className="block w-full text-paper file:mr-3 file:min-h-12 file:rounded-xl file:border-0 file:bg-night-600 file:px-4 file:text-paper"
              onChange={(e) => setFiles({ ...files, [d]: e.target.files?.[0] })} />
          </Field>
        ))}
      </div>
      <Notice tone="info">{t('apply.privacy')}</Notice>
      {error && <Notice tone="error">{error}</Notice>}
      <button className="btn-primary w-full text-lg" disabled={!ready || busy} onClick={() => void submit()}>{busy ? <Spinner label={t('apply.uploading')} /> : t('apply.submit')}</button>
      <button className="btn-ghost w-full" onClick={() => nav('/home')}>{t('apply.later')}</button>
    </main>
  );
}

function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block mb-1 font-semibold">{label}</span>
      {children}
      {hint && <span className="block mt-1 text-sm text-paper/60">{hint}</span>}
      {error && <span className="block mt-1 text-sm text-red-300">{error}</span>}
    </label>
  );
}
