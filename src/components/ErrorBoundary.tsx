import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Logo } from './Logo';

interface State { error: Error | null }

/**
 * Last line of defence against white screens. Text is deliberately bilingual and hard-coded:
 * if the crash came from i18n or a lazy chunk, translations may not be available.
 */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State { return { error }; }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[WarmRoute] screen crashed', error, info.componentStack);
  }

  componentDidUpdate(prev: { resetKey?: string }) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center gap-6 px-6 py-12 text-center">
        <Logo className="h-12 w-12" />
        <div>
          <h1 className="text-2xl font-bold">Something went wrong</h1>
          <p className="mt-1 text-xl font-bold" lang="hi">कुछ गड़बड़ हुई</p>
          <p className="mt-4 text-paper/75">This screen didn't load. Your reports and data are safe.</p>
          <p className="mt-1 text-paper/75" lang="hi">यह स्क्रीन नहीं खुली। आपकी रिपोर्ट और डेटा सुरक्षित हैं।</p>
        </div>
        <div className="flex w-full flex-col gap-3">
          <button type="button" className="btn-primary w-full" onClick={() => window.location.reload()}>
            Try again · फिर से कोशिश करें
          </button>
          <a className="btn-ghost w-full" href="tel:112">Emergency? Call 112 · आपातकाल? 112 पर कॉल करें</a>
        </div>
      </main>
    );
  }
}
