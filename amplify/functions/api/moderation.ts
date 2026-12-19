import { RekognitionClient, DetectFacesCommand, DetectModerationLabelsCommand } from '@aws-sdk/client-rekognition';
import { bucketName } from '../_lib/aws';
import { aiEnabled, converseJson } from '../_lib/bedrock';
import { classifyText, type ClassifyResult } from '../../../shared/parsers';

const rek = new RekognitionClient({ region: 'us-east-1' });

const isClassify = (v: unknown): v is { sentiment: string; toxic: boolean; reasons: string[] } =>
  !!v && typeof v === 'object' && typeof (v as { toxic?: unknown }).toxic === 'boolean' &&
  ['POSITIVE', 'NEGATIVE', 'NEUTRAL', 'MIXED'].includes(String((v as { sentiment?: unknown }).sentiment));

/**
 * language-tools `classify`. Word lists always run first (cheap, deterministic). With AI_ENABLED, Nova Lite
 * refines sentiment/toxicity; if Bedrock fails the result is marked uncertain → the caller keeps it PENDING.
 */
export async function classifyWithAi(text: string): Promise<ClassifyResult & { source: 'rules' | 'ai' | 'rules_ai_failed' }> {
  const rules = classifyText(text);
  if (!aiEnabled() || rules.toxic) return { ...rules, source: 'rules' };
  try {
    const r = await converseJson({
      system:
        'You moderate posts on WarmRoute, a Delhi app that helps homeless people in winter. Texts may be English, Hindi or Hinglish. ' +
        'Return {"sentiment":"POSITIVE|NEGATIVE|NEUTRAL|MIXED","toxic":boolean,"reasons":[string]}. toxic=true for abuse, slurs, dehumanising language about homeless people, threats, or sharing exact locations or identities of vulnerable people.',
      user: text.slice(0, 2000),
      validate: isClassify,
      maxTokens: 200,
    });
    return { sentiment: r.sentiment as ClassifyResult['sentiment'], toxic: r.toxic, uncertain: rules.uncertain, reasons: r.reasons ?? [], source: 'ai' };
  } catch (e) {
    console.warn('classify via Bedrock failed; holding for review', (e as Error).message);
    return { ...rules, uncertain: true, reasons: [...rules.reasons, 'ai_unavailable'], source: 'rules_ai_failed' };
  }
}

/** Dignity face guard + unsafe-content check (Rekognition). */
export async function moderateImage(key: string): Promise<{ status: 'APPROVED' | 'BLOCKED_FACE' | 'BLOCKED_UNSAFE'; detail?: string }> {
  const image = { S3Object: { Bucket: bucketName(), Name: key } };
  const faces = await rek.send(new DetectFacesCommand({ Image: image, Attributes: ['DEFAULT'] }));
  const realFaces = (faces.FaceDetails ?? []).filter((f) => (f.Confidence ?? 0) >= 80);
  if (realFaces.length) return { status: 'BLOCKED_FACE', detail: `${realFaces.length} face(s)` };
  const mod = await rek.send(new DetectModerationLabelsCommand({ Image: image, MinConfidence: 70 }));
  const labels = (mod.ModerationLabels ?? []).map((l) => l.Name).filter(Boolean);
  if (labels.length) return { status: 'BLOCKED_UNSAFE', detail: labels.join(', ') };
  return { status: 'APPROVED' };
}
