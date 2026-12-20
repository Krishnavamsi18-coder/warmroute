import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion } from 'framer-motion';
import '@fontsource-variable/inter/wght.css';
import '@fontsource-variable/bricolage-grotesque/wght.css';
import '@fontsource-variable/noto-sans-devanagari/wght.css';
import '@fontsource/tiro-devanagari-hindi/devanagari-400.css';
import '@fontsource/tiro-devanagari-hindi/latin-400.css';
import 'lenis/dist/lenis.css';
import './index.css';
import './lib/i18n';
import './lib/amplify';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';

// The animation engine loads after first paint; `m` components render statically until then.
const motionFeatures = () => import('./lib/motion-features').then((r) => r.default);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LazyMotion features={motionFeatures} strict>
      <ErrorBoundary><App /></ErrorBoundary>
    </LazyMotion>
  </StrictMode>,
);

// PWA: register the service worker in production builds (offline page keeps 112 + cached shelters).
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js'));
}
