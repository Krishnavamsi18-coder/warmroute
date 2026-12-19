import { describe, it, expect } from 'vitest';
import en from '../src/locales/en.json';
import hi from '../src/locales/hi.json';

function keys(obj: unknown, prefix = ''): string[] {
  if (obj === null || typeof obj !== 'object') return [prefix];
  return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

describe('locales', () => {
  it('en.json and hi.json have identical key sets', () => {
    expect(keys(hi).sort()).toEqual(keys(en).sort());
  });
  it('no empty Hindi strings', () => {
    const flat = (o: unknown): string[] => (typeof o === 'string' ? [o] : Object.values(o as object).flatMap(flat));
    expect(flat(hi).filter((s) => s.trim() === '')).toEqual([]);
  });
});
