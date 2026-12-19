import type { AppSyncResolverEvent } from 'aws-lambda';

export interface Ctx {
  sub: string | null;
  username: string | null;
  groups: string[];
  isAdmin: boolean;
  args: Record<string, unknown>;
  field: string;
}

export class UserError extends Error {
  constructor(public code: string, message?: string) {
    super(message ?? code);
  }
}

export function ctxFrom(event: AppSyncResolverEvent<Record<string, unknown>>): Ctx {
  const id = (event.identity ?? {}) as { sub?: string; username?: string; groups?: string[] | null; claims?: Record<string, unknown> };
  const groups = (id.groups ?? (id.claims?.['cognito:groups'] as string[] | undefined) ?? []) as string[];
  return {
    sub: id.sub ?? null,
    username: id.username ?? null,
    groups,
    isAdmin: groups.includes('ADMIN'),
    args: event.arguments ?? {},
    // Amplify Gen 2 passes { typeName, fieldName, arguments, identity } (fieldName at the top level).
    field: (event as unknown as { fieldName?: string }).fieldName ?? event.info?.fieldName,
  };
}

export function requireUser(ctx: Ctx): string {
  if (!ctx.sub) throw new UserError('sign_in_required');
  return ctx.sub;
}

export const str = (v: unknown, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
export const int = (v: unknown, min: number, max: number, dflt: number) => {
  const n = typeof v === 'number' ? Math.round(v) : parseInt(String(v ?? ''), 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
};
export const parseJson = <T>(v: unknown, dflt: T): T => {
  if (v == null) return dflt;
  if (typeof v === 'object') return v as T;
  try { return JSON.parse(String(v)) as T; } catch { return dflt; }
};
