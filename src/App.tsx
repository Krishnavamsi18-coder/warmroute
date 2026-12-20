import { Suspense, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { SessionProvider, useSession, type Role } from './app/session';
import { Header, BottomNav } from './components/Header';
import { SosButton } from './components/SosButton';
import { ColdBanner } from './components/ColdBanner';
import { Spinner, ToastProvider } from './components/ui';
import { getStoredLang } from './lib/i18n';
import { LanguagePicker } from './features/onboarding/LanguagePicker';
import { HomeHero } from './features/home/HomeHero';
import { lazyPage } from './lib/lazy';
const HomeRest = lazyPage(() => import('./features/home/HomeRest'));
import { Loader } from './components/shell/Loader';
import { useRouteMeta } from './app/useRouteMeta';
import { FogWipe } from './components/shell/FogWipe';
import { ErrorBoundary } from './components/ErrorBoundary';
import { useSmoothScroll } from './lib/smoothScroll';

const Doorways = lazyPage(() => import('./features/auth/Doorways').then((m) => ({ default: m.Doorways })));
const CitizenDoor = lazyPage(() => import('./features/auth/Doors').then((m) => ({ default: m.CitizenDoor })));
const OfficerDoor = lazyPage(() => import('./features/auth/Doors').then((m) => ({ default: m.OfficerDoor })));
const PartnerDoor = lazyPage(() => import('./features/auth/Doors').then((m) => ({ default: m.PartnerDoor })));
const Onboarding = lazyPage(() => import('./features/onboarding/Onboarding').then((m) => ({ default: m.Onboarding })));
const Home = lazyPage(() => import('./features/onboarding/Home').then((m) => ({ default: m.Home })));
const Apply = lazyPage(() => import('./features/onboarding/Apply').then((m) => ({ default: m.Apply })));
const ReportFlow = lazyPage(() => import('./features/report/ReportFlow').then((m) => ({ default: m.ReportFlow })));
const ReportStatus = lazyPage(() => import('./features/report/ReportStatus').then((m) => ({ default: m.ReportStatus })));
const OfficerConsole = lazyPage(() => import('./features/officer/OfficerConsole').then((m) => ({ default: m.OfficerConsole })));
const ManagerConsole = lazyPage(() => import('./features/manager/ManagerConsole').then((m) => ({ default: m.ManagerConsole })));
const LiveDashboard = lazyPage(() => import('./features/live/LiveDashboard').then((m) => ({ default: m.LiveDashboard })));
const FeedbackPage = lazyPage(() => import('./features/feedback/FeedbackPage').then((m) => ({ default: m.FeedbackPage })));
const SurveyRunner = lazyPage(() => import('./features/survey/SurveyRunner').then((m) => ({ default: m.SurveyRunner })));
const Saath = lazyPage(() => import('./features/saath/Saath').then((m) => ({ default: m.Saath })));
const Quest = lazyPage(() => import('./features/quest/Quest').then((m) => ({ default: m.Quest })));
const VerifyCertificate = lazyPage(() => import('./features/rewards/VerifyCertificate').then((m) => ({ default: m.VerifyCertificate })));
const Donate = lazyPage(() => import('./features/donate/Donate').then((m) => ({ default: m.Donate })));
const Insights = lazyPage(() => import('./features/insights/Insights').then((m) => ({ default: m.Insights })));
const Authority = lazyPage(() => import('./features/insights/Authority').then((m) => ({ default: m.Authority })));
const Admin = lazyPage(() => import('./features/admin/Admin').then((m) => ({ default: m.Admin })));
const Me = lazyPage(() => import('./features/pages/Me').then((m) => ({ default: m.Me })));
const TrustPage = lazyPage(() => import('./features/pages/Trust').then((m) => ({ default: m.TrustPage })));
const Promises = lazyPage(() => import('./features/pages/Promises').then((m) => ({ default: m.Promises })));
const About = lazyPage(() => import('./features/pages/About').then((m) => ({ default: m.About })));

function Root() {
  const s = useSession();
  const loc = useLocation();
  if (!getStoredLang()) return <Navigate to="/language" replace />;
  // Signed-in people land on their dashboard, unless they came for the story film.
  if (s.signedIn && !loc.hash) return <Navigate to={s.profile ? '/home' : '/onboarding'} replace />;
  return (
    <>
      <HomeHero />
      <Suspense fallback={<div className="h-[100svh]" />}><HomeRest /></Suspense>
    </>
  );
}

function Loading() {
  return <div className="p-8 grid place-items-center"><Spinner /></div>;
}

/** Route guard: signed in, onboarded, and (optionally) in one of the groups. */
function Guard({ roles, children }: { roles?: Role[]; children: ReactNode }) {
  const s = useSession();
  const { t } = useTranslation();
  const loc = useLocation();
  if (s.loading) return <Loading />;
  if (!s.signedIn) return <Navigate to={`/signin?next=${encodeURIComponent(loc.pathname)}`} replace />;
  if (!s.profile) return <Navigate to="/onboarding" replace />;
  if (roles && !roles.some((r) => s.groups.includes(r))) {
    return (
      <main className="mx-auto max-w-xl p-6">
        <h1 className="text-2xl font-bold">{t('guard.title')}</h1>
        <p className="mt-2 text-paper/75">{t('guard.body')}</p>
      </main>
    );
  }
  return <>{children}</>;
}

function Shell() {
  const s = useSession();
  const loc = useLocation();
  useRouteMeta();
  useSmoothScroll();
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 btn-primary">Skip</a>
      <Header />
      <FogWipe />
      <ColdBanner />
      {/* Generous bottom room on every page, so the last button (Submit, Sign in) can always be
          scrolled well above the screen edge, a bottom nav, or a taskbar that overlaps the window. */}
      <div id="main" className={loc.pathname === '/' ? '' : 'pb-[max(10rem,30svh)]'}>
        <ErrorBoundary resetKey={loc.pathname}>
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/" element={<Root />} />
            <Route path="/signin" element={<Doorways />} />
            <Route path="/signin/citizen" element={<CitizenDoor />} />
            <Route path="/signin/officer" element={<OfficerDoor />} />
            <Route path="/signin/partner" element={<PartnerDoor />} />
            <Route path="/onboarding" element={<Onboarding />} />
            <Route path="/live" element={<LiveDashboard />} />
            <Route path="/feedback/:shelterId" element={<FeedbackPage />} />
            <Route path="/verify/:certId" element={<VerifyCertificate />} />
            <Route path="/promises" element={<Promises />} />
            <Route path="/about" element={<About />} />
            <Route path="/trust" element={<TrustPage />} />
            <Route path="/home" element={<Guard><Home /></Guard>} />
            <Route path="/apply/:kind" element={<Guard><Apply /></Guard>} />
            <Route path="/report" element={<Guard><ReportFlow /></Guard>} />
            <Route path="/report/:id" element={<Guard><ReportStatus /></Guard>} />
            <Route path="/officer" element={<Guard roles={['OFFICER', 'ADMIN']}><OfficerConsole /></Guard>} />
            <Route path="/survey" element={<Guard roles={['OFFICER', 'ADMIN']}><SurveyRunner /></Guard>} />
            <Route path="/manager" element={<Guard roles={['SHELTER_MANAGER', 'ADMIN']}><ManagerConsole /></Guard>} />
            <Route path="/saath" element={<Guard><Saath /></Guard>} />
            <Route path="/community" element={<Navigate to="/saath" replace />} />
            <Route path="/quest" element={<Guard><Quest /></Guard>} />
            <Route path="/sky" element={<Navigate to="/quest" replace />} />
            <Route path="/donate" element={<Guard><Donate /></Guard>} />
            <Route path="/insights" element={<Guard roles={['AUTHORITY', 'ADMIN']}><Insights /></Guard>} />
            <Route path="/authority" element={<Guard roles={['AUTHORITY', 'ADMIN']}><Authority /></Guard>} />
            <Route path="/admin" element={<Guard roles={['ADMIN']}><Admin /></Guard>} />
            <Route path="/me" element={<Guard><Me /></Guard>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
        </ErrorBoundary>
      </div>
      {s.signedIn && s.profile && <SosButton />}
      <BottomNav />
    </>
  );
}

export default function App() {
  return (
    <SessionProvider>
      <ToastProvider>
      <BrowserRouter>
        <Loader />
        <Routes>
          <Route path="/language" element={<LanguagePicker />} />
          <Route path="*" element={<Shell />} />
        </Routes>
      </BrowserRouter>
      </ToastProvider>
    </SessionProvider>
  );
}
