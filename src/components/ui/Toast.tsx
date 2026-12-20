import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { CheckCircle2, AlertTriangle, Info } from 'lucide-react';

type Tone = 'ok' | 'error' | 'info';
interface ToastItem { id: number; tone: Tone; text: string }
const Ctx = createContext<(text: string, tone?: Tone) => void>(() => {});

/** Bottom toasts, announced politely; errors assertively. Auto-dismiss after 4 s. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((text: string, tone: Tone = 'ok') => {
    const id = Date.now() + Math.random();
    setItems((xs) => [...xs.slice(-2), { id, tone, text }]);
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), 4000);
  }, []);
  const ICON = { ok: CheckCircle2, error: AlertTriangle, info: Info };
  const COLOR = { ok: 'text-jade-500', error: 'text-danger-500', info: 'text-frost-300' };
  return (
    <Ctx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex flex-col items-center gap-2 px-4">
        {items.map((x) => { const I = ICON[x.tone]; return (
          <div key={x.id} role={x.tone === 'error' ? 'alert' : 'status'} className="toast-in pointer-events-auto flex max-w-md items-center gap-2 rounded-md border border-white/12 bg-night-700 px-4 py-2 shadow-1">
            <I className={`h-5 w-5 shrink-0 ${COLOR[x.tone]}`} strokeWidth={1.75} aria-hidden />
            <span>{x.text}</span>
          </div>
        ); })}
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
