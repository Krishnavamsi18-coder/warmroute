import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { SessionProvider, useSession } from './app/session';
import { Header } from './components/Header';
import { getStoredLang } from './lib/i18n';
import { LanguagePicker } from './features/onboarding/LanguagePicker';
import { Landing } from './features/onboarding/Landing';
import { SignIn } from './features/auth/SignIn';
import { Onboarding } from './features/onboarding/Onboarding';
import { Home } from './features/onboarding/Home';

function Root() {
  const s = useSession();
  if (!getStoredLang()) return <Navigate to="/language" replace />;
  if (s.signedIn) return <Navigate to={s.profile ? '/home' : '/onboarding'} replace />;
  return <Landing />;
}

export default function App() {
  return (
    <SessionProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/language" element={<LanguagePicker />} />
          <Route
            path="*"
            element={
              <>
                <Header />
                <Routes>
                  <Route path="/" element={<Root />} />
                  <Route path="/signin" element={<SignIn />} />
                  <Route path="/onboarding" element={<Onboarding />} />
                  <Route path="/home" element={<Home />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </>
            }
          />
        </Routes>
      </BrowserRouter>
    </SessionProvider>
  );
}
