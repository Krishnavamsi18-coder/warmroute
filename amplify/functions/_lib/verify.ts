import { RekognitionClient, CompareFacesCommand } from '@aws-sdk/client-rekognition';
import { db, must } from './data';
import { bucketName, getObjectBytes } from './aws';
import { aiEnabled, converseJson, MODEL_LITE } from './bedrock';

const rek = new RekognitionClient({ region: 'us-east-1' });
export const DARPAN_RE = /^[A-Z]{2}\/\d{4}\/\d{7}$/;

interface Extraction { personName?: string | null; ngoName?: string | null; darpanId?: string | null; designation?: string | null; issueDate?: string | null }
const isExtraction = (v: unknown): v is Extraction => !!v && typeof v === 'object';

const norm = (s?: string | null) => (s ?? '').toLowerCase().replace(/[^a-z0-9\u0900-\u097F]+/g, ' ').trim();
const similar = (a?: string | null, b?: string | null) => {
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return false;
  if (x.includes(y) || y.includes(x)) return true;
  const ta = new Set(x.split(' '));
  const tb = y.split(' ');
  return tb.filter((t) => ta.has(t)).length / Math.max(tb.length, 1) >= 0.6;
};

/** Nova Lite multimodal extraction (Converse image block) — only with AI_ENABLED. */
async function extract(key: string): Promise<Extraction> {
  const bytes = await getObjectBytes(key);
  const lower = key.toLowerCase();
  const format = lower.endsWith('.png') ? 'png' : lower.endsWith('.webp') ? 'webp' : lower.endsWith('.gif') ? 'gif' : 'jpeg';
  return converseJson({
    model: MODEL_LITE(),
    system:
      'You read Indian NGO identity cards and authorization letters. Extract fields exactly as printed. ' +
      'Return {"personName":string|null,"ngoName":string|null,"darpanId":string|null,"designation":string|null,"issueDate":string|null}. Use null when absent.',
    user: [{ image: { format, source: { bytes } } }, { text: 'Extract the fields.' }],
    validate: isExtraction,
    maxTokens: 300,
  });
}

/**
 * Verification Assistant: Rekognition CompareFaces (always), deterministic checks, and AI extraction when enabled.
 * The output is a checklist for the admin. It never approves anything.
 */
export async function runVerification(applicationId: string) {
  const c = await db();
  const app = must(await c.models.Application.get({ id: applicationId }));
  if (!app) throw new Error('not_found');

  let faceMatchScore: number | null = null;
  let faceError: string | null = null;
  if (app.selfieKey && app.idCardKey) {
    try {
      const r = await rek.send(
        new CompareFacesCommand({
          SourceImage: { S3Object: { Bucket: bucketName(), Name: app.selfieKey } },
          TargetImage: { S3Object: { Bucket: bucketName(), Name: app.idCardKey } },
          SimilarityThreshold: 0,
        }),
      );
      faceMatchScore = Math.round((r.FaceMatches?.[0]?.Similarity ?? 0) * 10) / 10;
    } catch (e) {
      faceError = (e as Error).name;
    }
  }

  let ai: { card?: Extraction; letter?: Extraction; error?: string; used: boolean } = { used: false };
  if (aiEnabled()) {
    try {
      ai = { used: true, card: app.idCardKey ? await extract(app.idCardKey) : undefined, letter: app.letterKey ? await extract(app.letterKey) : undefined };
    } catch (e) {
      ai = { used: false, error: `${(e as Error).name}` };
    }
  }

  const darpan = (app.darpanId ?? '').trim().toUpperCase();
  const checklist: { id: string; labelEn: string; labelHi: string; result: 'pass' | 'fail' | 'manual'; detail?: string }[] = [
    {
      id: 'darpan_format', labelEn: 'NGO Darpan ID format (XX/YYYY/NNNNNNN)', labelHi: 'NGO दर्पण ID का प्रारूप (XX/YYYY/NNNNNNN)',
      result: DARPAN_RE.test(darpan) ? 'pass' : 'fail', detail: darpan || '—',
    },
    {
      id: 'face_match', labelEn: 'Selfie matches ID card photo (Rekognition)', labelHi: 'सेल्फ़ी ID कार्ड की फ़ोटो से मिलती है (Rekognition)',
      result: faceMatchScore === null ? 'manual' : faceMatchScore >= 90 ? 'pass' : 'fail',
      detail: faceMatchScore === null ? `not available${faceError ? ` (${faceError})` : ''}` : `${faceMatchScore}% similarity`,
    },
    {
      id: 'docs_present', labelEn: 'ID card, letter and selfie uploaded', labelHi: 'ID कार्ड, पत्र और सेल्फ़ी अपलोड',
      result: app.idCardKey && app.letterKey && app.selfieKey ? 'pass' : 'fail',
    },
  ];
  if (ai.used) {
    const card = ai.card ?? {};
    const letter = ai.letter ?? {};
    checklist.push(
      { id: 'ngo_name_match', labelEn: 'NGO name on documents matches the typed name', labelHi: 'दस्तावेज़ों पर NGO का नाम लिखे गए नाम से मेल खाता है', result: similar(card.ngoName ?? letter.ngoName, app.ngoName) ? 'pass' : 'fail', detail: card.ngoName ?? letter.ngoName ?? '—' },
      { id: 'darpan_match', labelEn: 'Darpan ID on documents matches', labelHi: 'दस्तावेज़ों पर दर्पण ID मेल खाती है', result: norm(card.darpanId ?? letter.darpanId) === norm(darpan) ? 'pass' : 'fail', detail: card.darpanId ?? letter.darpanId ?? '—' },
      { id: 'letter_names_applicant', labelEn: "Letter mentions the applicant's name", labelHi: 'पत्र में आवेदक का नाम है', result: similar(letter.personName, app.displayName) ? 'pass' : 'fail', detail: letter.personName ?? '—' },
    );
  } else {
    checklist.push(
      { id: 'ngo_name_match', labelEn: 'Check: NGO name on ID card and letter matches the typed name', labelHi: 'जाँचें: ID कार्ड और पत्र पर NGO का नाम लिखे गए नाम से मेल खाता है', result: 'manual', detail: app.ngoName ?? '' },
      { id: 'letter_names_applicant', labelEn: "Check: the letter names the applicant and is signed", labelHi: 'जाँचें: पत्र में आवेदक का नाम है और हस्ताक्षर हैं', result: 'manual', detail: app.displayName ?? '' },
      { id: 'dates_valid', labelEn: 'Check: ID card and letter are not expired', labelHi: 'जाँचें: ID कार्ड और पत्र की तारीख़ वैध है', result: 'manual' },
    );
  }

  must(
    await c.models.Application.update({
      id: app.id, faceMatchScore, checklist: JSON.stringify(checklist),
      aiExtraction: JSON.stringify(ai.used ? { card: ai.card, letter: ai.letter } : { disabled: true, error: ai.error ?? null }),
    }),
  );
  return { faceMatchScore, checklist, aiUsed: ai.used };
}
