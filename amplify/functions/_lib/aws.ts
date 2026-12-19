import { GeoRoutesClient, CalculateRouteMatrixCommand } from '@aws-sdk/client-geo-routes';
import { GeoPlacesClient, ReverseGeocodeCommand } from '@aws-sdk/client-geo-places';
import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import { SNSClient, PublishCommand } from '@aws-sdk/client-sns';
import { S3Client, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const region = 'us-east-1';
export const routes = new GeoRoutesClient({ region });
export const places = new GeoPlacesClient({ region });
export const ses = new SESv2Client({ region });
export const sns = new SNSClient({ region });
export const s3 = new S3Client({ region });

export const bucketName = () =>
  process.env.WARMROUTE_FILES_BUCKET_NAME ??
  Object.entries(process.env).find(([k]) => k.endsWith('_BUCKET_NAME'))?.[1] ??
  '';

export type Pt = { lat: number; lng: number };

/** Minutes from each origin to one destination via Amazon Location CalculateRouteMatrix. null entries = no route. */
export async function etaMatrix(origins: Pt[], dest: Pt, mode: 'Car' | 'Pedestrian'): Promise<(number | null)[]> {
  if (!origins.length) return [];
  const res = await routes.send(
    new CalculateRouteMatrixCommand({
      Origins: origins.map((o) => ({ Position: [o.lng, o.lat] })),
      Destinations: [{ Position: [dest.lng, dest.lat] }],
      TravelMode: mode,
      RoutingBoundary: { Unbounded: true },
    }),
  );
  return (res.RouteMatrix ?? []).map((row) => {
    const cell = row?.[0];
    return cell && typeof cell.Duration === 'number' && !cell.Error ? Math.round((cell.Duration / 60) * 10) / 10 : null;
  });
}

/** Minutes from one origin to many destinations. */
export async function etaFromOne(origin: Pt, dests: Pt[], mode: 'Car' | 'Pedestrian'): Promise<(number | null)[]> {
  if (!dests.length) return [];
  const res = await routes.send(
    new CalculateRouteMatrixCommand({
      Origins: [{ Position: [origin.lng, origin.lat] }],
      Destinations: dests.map((d) => ({ Position: [d.lng, d.lat] })),
      TravelMode: mode,
      RoutingBoundary: { Unbounded: true },
    }),
  );
  const row = res.RouteMatrix?.[0] ?? [];
  return dests.map((_, i) => {
    const cell = row[i];
    return cell && typeof cell.Duration === 'number' && !cell.Error ? Math.round((cell.Duration / 60) * 10) / 10 : null;
  });
}

export async function reverseGeocode(p: Pt, lang = 'en'): Promise<string | null> {
  try {
    const r = await places.send(new ReverseGeocodeCommand({ QueryPosition: [p.lng, p.lat], MaxResults: 1, Language: lang }));
    const item = r.ResultItems?.[0];
    if (!item) return null;
    const a = item.Address;
    return [a?.Street ?? item.Title?.split(',')[0], a?.SubDistrict ?? a?.District, a?.Locality].filter(Boolean).slice(0, 2).join(', ') || item.Title || null;
  } catch {
    return null;
  }
}

/** Send via SES. Returns false (never throws) — SES sandbox rejects unverified recipients. */
export async function sendEmail(to: string[], subject: string, html: string, text?: string): Promise<{ ok: boolean; error?: string }> {
  const from = process.env.SES_FROM_EMAIL;
  if (!from || !to.length) return { ok: false, error: 'no_sender_or_recipient' };
  try {
    await ses.send(
      new SendEmailCommand({
        FromEmailAddress: `WarmRoute <${from}>`,
        Destination: { ToAddresses: to },
        Content: {
          Simple: {
            Subject: { Data: subject, Charset: 'UTF-8' },
            Body: { Html: { Data: html, Charset: 'UTF-8' }, Text: { Data: text ?? html.replace(/<[^>]+>/g, ' '), Charset: 'UTF-8' } },
          },
        },
      }),
    );
    return { ok: true };
  } catch (e) {
    console.warn('SES send failed', (e as Error).message);
    return { ok: false, error: (e as Error).name };
  }
}

export async function publishSos(subject: string, message: string): Promise<boolean> {
  const arn = process.env.SOS_TOPIC_ARN;
  if (!arn) return false;
  try {
    await sns.send(new PublishCommand({ TopicArn: arn, Subject: subject.slice(0, 99), Message: message }));
    return true;
  } catch (e) {
    console.warn('SNS publish failed', (e as Error).message);
    return false;
  }
}

export async function presign(key: string, seconds: number): Promise<string> {
  return getSignedUrl(s3, new GetObjectCommand({ Bucket: bucketName(), Key: key }), { expiresIn: seconds });
}

export async function getObjectBytes(key: string): Promise<Uint8Array> {
  const r = await s3.send(new GetObjectCommand({ Bucket: bucketName(), Key: key }));
  return new Uint8Array(await r.Body!.transformToByteArray());
}

export async function deleteObject(key: string) {
  await s3.send(new DeleteObjectCommand({ Bucket: bucketName(), Key: key })).catch(() => undefined);
}

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
