import { client } from './amplify';
import { call } from './api';

let current: HTMLAudioElement | null = null;

/** Amazon Polly read-aloud (Kajal neural, hi-IN / en-IN). Falls back to the browser voice if Polly is unreachable. */
export async function speak(text: string, lang: 'en' | 'hi'): Promise<boolean> {
  current?.pause();
  try {
    const r = await call<{ ok: boolean; audio?: string; contentType?: string }>(client.queries.speak({ text, lang }, { authMode: await authMode() }));
    if (r.ok && r.audio) {
      current = new Audio(`data:${r.contentType ?? 'audio/mpeg'};base64,${r.audio}`);
      await current.play();
      return true;
    }
  } catch { /* fall through */ }
  if ('speechSynthesis' in window) {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang === 'hi' ? 'hi-IN' : 'en-IN';
    window.speechSynthesis.speak(u);
    return true;
  }
  return false;
}

async function authMode(): Promise<'userPool' | 'identityPool'> {
  const { fetchAuthSession } = await import('aws-amplify/auth');
  const s = await fetchAuthSession().catch(() => null);
  return s?.tokens ? 'userPool' : 'identityPool';
}

type SR = { lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number; start: () => void; stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null };

const SRClass = (): (new () => SR) | null => {
  const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

export const voiceInputSupported = () => SRClass() !== null;

/** Browser Web Speech API (no audio leaves the device to WarmRoute). Returns a stop function. */
export function listen(lang: 'en' | 'hi', onText: (text: string, final: boolean) => void, onEnd: (error?: string) => void, maxMs = 15000): () => void {
  const C = SRClass();
  if (!C) { onEnd('unsupported'); return () => undefined; }
  const rec = new C();
  rec.lang = lang === 'hi' ? 'hi-IN' : 'en-IN';
  rec.interimResults = true;
  rec.continuous = true;
  rec.maxAlternatives = 1;
  let finalText = '';
  rec.onresult = (e) => {
    let interim = '';
    finalText = '';
    for (let i = 0; i < e.results.length; i++) {
      const r = e.results[i] as ArrayLike<{ transcript: string }> & { isFinal?: boolean };
      if (r.isFinal) finalText += r[0].transcript; else interim += r[0].transcript;
    }
    onText((finalText + ' ' + interim).trim(), !interim);
  };
  rec.onerror = (e) => onEnd(e.error);
  rec.onend = () => onEnd();
  rec.start();
  const t = setTimeout(() => rec.stop(), maxMs);
  return () => { clearTimeout(t); rec.stop(); };
}
