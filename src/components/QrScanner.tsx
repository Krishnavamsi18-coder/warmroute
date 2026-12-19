import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

/** Camera QR scanner for blanket batch stickers (html5-qrcode), with manual code entry fallback. */
export function QrScanner({ onCode }: { onCode: (code: string) => void }) {
  const { t } = useTranslation();
  const id = useRef(`qr-${Math.random().toString(36).slice(2)}`);
  const [err, setErr] = useState(false);
  const [manual, setManual] = useState('');
  useEffect(() => {
    let stop: (() => Promise<void>) | null = null;
    let done = false;
    void import('html5-qrcode').then(({ Html5Qrcode }) => {
      const q = new Html5Qrcode(id.current);
      q.start({ facingMode: 'environment' }, { fps: 8, qrbox: 220 }, (text) => {
        if (done) return;
        done = true;
        onCode(text.trim());
        void q.stop().catch(() => undefined);
      }, () => undefined).then(() => { stop = () => q.stop(); }).catch(() => setErr(true));
    });
    return () => { void stop?.().catch(() => undefined); };
  }, [onCode]);
  return (
    <div className="space-y-3">
      <div id={id.current} className="overflow-hidden rounded-xl bg-black min-h-40" />
      {err && <p className="text-sm text-paper/70">{t('qr.noCamera')}</p>}
      <div className="flex gap-2">
        <input className="field" placeholder="WR-B-XXXXXXXX" value={manual} onChange={(e) => setManual(e.target.value.toUpperCase())} aria-label={t('qr.manual')} />
        <button className="btn-primary" disabled={manual.length < 6} onClick={() => onCode(manual.trim())}>{t('qr.use')}</button>
      </div>
    </div>
  );
}
