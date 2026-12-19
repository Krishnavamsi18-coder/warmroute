import { client } from './amplify';

type Res = { data?: unknown; errors?: readonly { message: string }[] | null };

/** Unwrap an Amplify custom-operation result (AWSJSON → object). Throws on GraphQL errors. */
export async function call<T = Record<string, unknown>>(p: Promise<Res>): Promise<T> {
  const r = await p;
  if (r.errors?.length) throw new Error(r.errors[0].message);
  let d = r.data;
  if (typeof d === 'string') {
    try { d = JSON.parse(d); } catch { /* keep string */ }
  }
  if (typeof d === 'string') {
    try { d = JSON.parse(d); } catch { /* keep string */ }
  }
  return (d ?? {}) as T;
}

export const json = (v: unknown) => JSON.stringify(v);
export { client };
export type { Schema } from './amplify';
