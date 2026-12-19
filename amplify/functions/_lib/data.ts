import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import type { Schema } from '../../data/resource';

export type { Schema };
export type DB = ReturnType<typeof generateClient<Schema>>;
export type M<K extends keyof Schema> = Schema[K]['type'];

let client: DB | null = null;

/** Amplify Data client authorised with the function's IAM role (schema-level allow.resource). */
export async function db(): Promise<DB> {
  if (client) return client;
  const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(process.env as never);
  Amplify.configure(resourceConfig, libraryOptions);
  client = generateClient<Schema>();
  return client;
}

type Res<T> = { data: T; errors?: readonly { message: string }[] | null };

/** Throw if a data call returned GraphQL errors; return its data otherwise. */
export function must<T>(res: Res<T>, what = 'data'): T {
  if (res.errors && res.errors.length) throw new Error(`${what}: ${res.errors.map((e) => e.message).join('; ')}`);
  return res.data;
}

/** Page through a list call until exhausted (demo scale: thousands of rows at most). */
export async function listAll<T>(
  fetchPage: (nextToken?: string | null) => Promise<{ data: T[]; nextToken?: string | null; errors?: readonly { message: string }[] | null }>,
  max = 20000,
): Promise<T[]> {
  const out: T[] = [];
  let token: string | null | undefined = undefined;
  do {
    const page = await fetchPage(token);
    if (page.errors?.length) throw new Error(page.errors.map((e) => e.message).join('; '));
    out.push(...page.data.filter(Boolean));
    token = page.nextToken;
  } while (token && out.length < max);
  return out;
}

export const nowIso = () => new Date().toISOString();
export const ttlIn = (seconds: number) => Math.floor(Date.now() / 1000) + seconds;
export const minutesBetween = (a?: string | null, b?: string | null) =>
  a && b ? Math.round(((new Date(b).getTime() - new Date(a).getTime()) / 60000) * 10) / 10 : null;

/** Hour of night in IST (0–23). */
export const istHour = (iso: string) => (new Date(iso).getUTCHours() + 5 + (new Date(iso).getUTCMinutes() + 30 >= 60 ? 1 : 0)) % 24;
/** IST calendar date "YYYY-MM-DD" of the night an event belongs to (before 12:00 counts as the previous night). */
export function nightOf(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 5.5 * 3600_000 - 12 * 3600_000);
  return d.toISOString().slice(0, 10);
}
