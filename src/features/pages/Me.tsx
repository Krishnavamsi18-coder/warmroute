import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { client, call } from '../../lib/api';
import { useSession } from '../../app/session';
import { useOverview } from '../../app/useOverview';
import { setLang } from '../../lib/i18n';
import { fmtNum } from '../../lib/format';
import { Notice, PageTitle, Spinner } from '../../components/ui';
import { downloadCertificate, openCertificateTab } from '../rewards/certificate';

export function Me() {
  const { t, i18n } = useTranslation();
  const s = useSession();
  const { data } = useOverview();
  const [name, setName] = useState('');
  const [mohalla, setMohalla] = useState('');
  const [contacts, setContacts] = useState<{ name: string; email: string }[]>([]);
  const [saved, setSaved] = useState<string | null>(null);
  const [certBusy, setCertBusy] = useState(false);

  useEffect(() => {
    if (!s.profile) return;
    setName((s.profile.displayName as string) ?? '');
    setMohalla((s.profile.mohalla as string) ?? '');
    setContacts(((s.profile.emergencyContacts as { name?: string; email?: string }[]) ?? []).filter(Boolean).map((c) => ({ name: c.name ?? '', email: c.email ?? '' })));
  }, [s.profile]);

  const save = async () => {
    if (!s.userId) return;
    const valid = contacts.filter((c) => /^\S+@\S+\.\S+$/.test(c.email.trim()));
    const r = await client.models.UserProfile.update({ id: s.userId, displayName: name.trim(), mohalla: mohalla.trim() || null, emergencyContacts: valid.map((c) => ({ name: c.name.trim(), email: c.email.trim() })), preferredLanguage: i18n.language === 'hi' ? 'hi' : 'en' });
    setSaved(r.errors?.length ? t('me.saveFailed') : t('me.saved'));
    await s.refresh();
  };

  if (!data) return <div className="p-8 grid place-items-center"><Spinner /></div>;
  const tr = data.trust;
  return (
    <main className="mx-auto max-w-2xl px-4 py-6 space-y-6">
      <PageTitle title={t('me.title')} sub={s.email ?? undefined} />

      {tr && (
        <section className={`rounded-md border p-6 grid grid-cols-3 gap-4 text-center ${tr.priorityTier === 'honor' ? 'border-ember-400 shadow-[0_0_24px_rgba(245,158,11,.25)]' : 'border-white/10'}`}>
          <div><div className="text-3xl font-semibold tabular-nums">{fmtNum(tr.trustScore, i18n.language)}</div><div className="text-sm text-paper/70">{t('me.trust')}</div></div>
          <div><div className="text-3xl font-semibold tabular-nums text-ember-400">{fmtNum(tr.warmthPoints, i18n.language)}</div><div className="text-sm text-paper/70">{t('me.points')}</div></div>
          <div><div className="text-3xl font-semibold">{t(`tier.${tr.priorityTier ?? 'normal'}`)}</div><div className="text-sm text-paper/70">{t('me.tier')}</div></div>
          {(tr.badges ?? []).filter(Boolean).length > 0 && (
            <div className="col-span-3 flex flex-wrap justify-center gap-2">{tr.badges!.filter(Boolean).map((b) => <span key={b} className="rounded-full border border-ember-500/60 px-4 py-1 text-ember-400 font-semibold">{t(`badges.${b}`)}</span>)}</div>
          )}
          <Link to="/trust" className="col-span-3 text-ember-400 underline min-h-12 grid place-items-center">{t('me.howTrust')}</Link>
        </section>
      )}

      <section className="space-y-4">
        <label className="block"><span className="block mb-1 font-semibold">{t('onboarding.displayName')}</span><input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} /></label>
        <label className="block"><span className="block mb-1 font-semibold">{t('onboarding.mohalla')}</span><input className="field" value={mohalla} onChange={(e) => setMohalla(e.target.value)} placeholder={t('onboarding.mohallaPlaceholder')} maxLength={60} /></label>
        <div>
          <p className="font-semibold">{t('me.contacts')}</p>
          <p className="text-sm text-paper/60 mb-2">{t('me.contactsHint')}</p>
          {contacts.map((c, i) => (
            <div key={i} className="grid grid-cols-[1fr_1.4fr_auto] gap-2 mb-2">
              <input className="field" aria-label={t('me.contactName')} placeholder={t('me.contactName')} value={c.name} onChange={(e) => setContacts(contacts.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
              <input className="field" type="email" aria-label={t('me.contactEmail')} placeholder="name@example.com" value={c.email} onChange={(e) => setContacts(contacts.map((x, j) => (j === i ? { ...x, email: e.target.value } : x)))} />
              <button className="btn-ghost !px-4" aria-label={t('me.remove')} onClick={() => setContacts(contacts.filter((_, j) => j !== i))}><X className="h-5 w-5" strokeWidth={1.75} aria-hidden /></button>
            </div>
          ))}
          {contacts.length < 3 && <button className="btn-ghost" onClick={() => setContacts([...contacts, { name: '', email: '' }])}>{t('me.addContact')}</button>}
        </div>
        <button className="btn-primary w-full" onClick={() => void save()}>{t('me.save')}</button>
        {saved && <Notice tone="ok">{saved}</Notice>}
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-bold">{t('me.language')}</h2>
        <div className="grid grid-cols-2 gap-2">
          <button className={`btn ${i18n.language === 'en' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setLang('en')}>English</button>
          <button className={`btn ${i18n.language === 'hi' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setLang('hi')} lang="hi">हिन्दी</button>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-xl font-bold">{t('me.certificate')}</h2>
        <p className="text-paper/70">{t('me.certificateBody')}</p>
        <button className="btn-ghost" disabled={certBusy} onClick={async () => { const tab = openCertificateTab(); setCertBusy(true); const ok = await downloadCertificate(t, i18n.language, tab).catch(() => null); if (!ok) tab?.close(); setCertBusy(false); }}>{certBusy ? t('common.loading') : t('me.downloadCert')}</button>
      </section>

      {!s.groups.includes('OFFICER') && !s.groups.includes('SHELTER_MANAGER') && !data.applications?.some((a) => a.status === 'PENDING') && (
        <section className="space-y-2">
          <h2 className="text-xl font-bold">{t('me.moreRoles')}</h2>
          <div className="flex flex-wrap gap-2">
            <Link className="btn-ghost" to="/apply/officer">{t('me.applyOfficer')}</Link>
            <Link className="btn-ghost" to="/apply/manager">{t('me.applyManager')}</Link>
            {!s.groups.includes('DONOR') && <button className="btn-ghost" onClick={async () => { await call(client.mutations.chooseRole({ role: 'DONOR' }) as never).catch(() => null); await s.refresh(true); }}>{t('me.becomeDonor')}</button>}
          </div>
        </section>
      )}

      <nav className="flex flex-wrap gap-4 text-ember-400">
        <Link to="/about" className="underline min-h-12 grid place-items-center">{t('nav.about')}</Link>
        <Link to="/promises" className="underline min-h-12 grid place-items-center">{t('nav.promises')}</Link>
        <Link to="/saath" className="underline min-h-12 grid place-items-center">{t('nav.community')}</Link>
      </nav>
      <button className="btn-ghost w-full" onClick={() => void s.signOut()}>{t('auth.signOut')}</button>
    </main>
  );
}
