import { useState } from 'react';
import { Footprints, ShieldCheck, Building2, HeartHandshake, Landmark, type LucideIcon } from 'lucide-react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { client } from '../../lib/amplify';
import { useSession } from '../../app/session';

type Choice = 'CITIZEN' | 'OFFICER' | 'SHELTER_MANAGER' | 'DONOR' | 'AUTHORITY';
const CHOICES: Choice[] = ['CITIZEN', 'OFFICER', 'SHELTER_MANAGER', 'DONOR', 'AUTHORITY'];
const ICONS: Record<Choice, LucideIcon> = { CITIZEN: Footprints, OFFICER: ShieldCheck, SHELTER_MANAGER: Building2, DONOR: HeartHandshake, AUTHORITY: Landmark };

export function Onboarding() {
  const { t, i18n } = useTranslation();
  const s = useSession();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next');
  const [choice, setChoice] = useState<Choice>('CITIZEN');
  const [name, setName] = useState(s.name ?? '');
  const [mohalla, setMohalla] = useState('');
  const [invite, setInvite] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  if (!s.loading && !s.signedIn) return <Navigate to="/signin" replace />;

  async function submit() {
    if (!s.userId) return;
    setBusy(true); setMsg(null);
    try {
      const res = await client.mutations.chooseRole({ role: choice, inviteCode: invite || undefined });
      if (res.errors?.length || !res.data) throw new Error(res.errors?.[0]?.message);
      if (res.data.message === 'invalid_invite') { setMsg(t('onboarding.invalidInvite')); setBusy(false); return; }

      const base = {
        displayName: name.trim() || s.name || undefined,
        emergencyContacts: s.email ? [{ name: t('onboarding.selfContact'), email: s.email }] : [],
        preferredLanguage: (i18n.language === 'hi' ? 'hi' : 'en') as 'en' | 'hi',
        mohalla: mohalla.trim() || undefined,
        requestedRole: res.data.status === 'PENDING' ? choice : undefined,
      };
      const existing = await client.models.UserProfile.get({ id: s.userId });
      const write = existing.data
        ? await client.models.UserProfile.update({ id: s.userId, ...base })
        : await client.models.UserProfile.create({ id: s.userId, ...base });
      if (write.errors?.length) throw new Error(write.errors[0].message);

      await s.refresh(true);
      if (res.data.status === 'PENDING') {
        nav(`/apply/${choice === 'OFFICER' ? 'officer' : 'manager'}`, { replace: true });
      } else {
        if (choice !== 'CITIZEN') s.setActiveRole(choice);
        nav(next || '/home', { replace: true });
      }
    } catch {
      setMsg(t('onboarding.error'));
    }
    setBusy(false);
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <h1 className="text-3xl font-semibold">{t('onboarding.title')}</h1>
      <p className="mt-2 text-slate-300">{t('onboarding.subtitle')}</p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="block mb-1 text-sm text-slate-300">{t('onboarding.displayName')}</span>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
        </label>
        <label className="block">
          <span className="block mb-1 text-sm text-slate-300">{t('onboarding.mohalla')}</span>
          <input className="field" value={mohalla} onChange={(e) => setMohalla(e.target.value)} placeholder={t('onboarding.mohallaPlaceholder')} maxLength={60} />
        </label>
      </div>

      <fieldset className="mt-6 grid gap-4">
        <legend className="sr-only">{t('onboarding.title')}</legend>
        {CHOICES.map((c) => (
          <label key={c} className={`card flex gap-4 items-start cursor-pointer transition ${choice === c ? 'border-ember-500 ring-2 ring-ember-500/40' : 'hover:border-white/20'}`}>
            <input type="radio" name="role" value={c} checked={choice === c} onChange={() => setChoice(c)} className="mt-2 h-5 w-5 accent-ember-500" />
            {(() => { const I = ICONS[c]; return <I aria-hidden className="mt-1 h-8 w-8 shrink-0 text-ember-500" strokeWidth={1.75} />; })()}
            <span>
              <span className="block font-bold text-lg">{t(`onboarding.roles.${c}.title`)}</span>
              <span className="block text-slate-300">{t(`onboarding.roles.${c}.body`)}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {choice === 'AUTHORITY' && (
        <label className="block mt-4">
          <span className="block mb-1 text-sm text-slate-300">{t('onboarding.inviteCode')}</span>
          <input className="field" value={invite} onChange={(e) => setInvite(e.target.value)} autoComplete="off" />
          <span className="block mt-1 text-sm text-slate-400">{t('onboarding.inviteCodeHint')}</span>
        </label>
      )}

      {msg && <p role="status" className="mt-4 card border-ember-500/50">{msg}</p>}

      <button className="btn-primary w-full mt-6 text-lg" disabled={busy} onClick={() => void submit()}>
        {busy ? t('onboarding.saving') : t('onboarding.continue')}
      </button>
    </main>
  );
}
