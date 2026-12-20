import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { m } from 'framer-motion';
import { setLang, type Lang } from '../../lib/i18n';
import { Logo } from '../../components/Logo';

export function LanguagePicker() {
  const nav = useNavigate();
  const { t } = useTranslation();
  const choose = (l: Lang) => { setLang(l); nav('/', { replace: true }); };

  return (
    <main className="min-h-dvh flex flex-col items-center justify-center px-6 py-12 bg-[radial-gradient(ellipse_at_bottom,_#2a1a08_0%,_#070B18_60%)]">
      <Logo className="h-20 w-20 mb-4" />
      <h1 className="text-center text-4xl leading-tight">
        <span className="block">Choose your language</span>
        <span className="mt-1 block font-[Tiro_Devanagari_Hindi] text-3xl text-snow/85" lang="hi">अपनी भाषा चुनें</span>
      </h1>
      <div className="mt-8 grid w-full max-w-md gap-4">
        {(['en', 'hi'] as const).map((l, i) => (
          <m.button
            key={l}
            initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08 }}
            onClick={() => choose(l)}
            className="card text-left hover:border-ember-500 focus-visible:outline-3 focus-visible:outline-frost-300 min-h-24"
          >
            <span className={`block text-3xl font-bold ${l === 'hi' ? 'font-[Noto_Sans_Devanagari]' : ''}`}>{t(`lang.${l}`)}</span>
            <span className="block mt-1 text-slate-300">{t(`lang.${l}Hint`)}</span>
          </m.button>
        ))}
      </div>
    </main>
  );
}
