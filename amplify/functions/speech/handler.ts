import type { AppSyncResolverEvent } from 'aws-lambda';
import { PollyClient, SynthesizeSpeechCommand } from '@aws-sdk/client-polly';

const polly = new PollyClient({ region: 'us-east-1' });
const cache = new Map<string, string>();

/** Amazon Polly read-aloud: neural Kajal (hi-IN for Hindi, en-IN for English). Returns base64 MP3. */
export const handler = async (event: AppSyncResolverEvent<{ text: string; lang: string }>) => {
  const text = String(event.arguments.text ?? '').slice(0, 600);
  const hindi = event.arguments.lang === 'hi';
  const key = `${hindi ? 'hi' : 'en'}|${text}`;
  if (!text) return { ok: false, error: 'empty' };
  if (cache.has(key)) return { ok: true, audio: cache.get(key), contentType: 'audio/mpeg' };
  try {
    const r = await polly.send(
      new SynthesizeSpeechCommand({ Text: text, OutputFormat: 'mp3', VoiceId: 'Kajal', Engine: 'neural', LanguageCode: hindi ? 'hi-IN' : 'en-IN' }),
    );
    const audio = Buffer.from(await r.AudioStream!.transformToByteArray()).toString('base64');
    if (cache.size > 200) cache.clear();
    cache.set(key, audio);
    return { ok: true, audio, contentType: 'audio/mpeg' };
  } catch (e) {
    console.error('polly', e);
    return { ok: false, error: 'speech_unavailable' };
  }
};
