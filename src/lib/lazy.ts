import { lazy, type ComponentType } from 'react';

const KEY = 'warmroute.chunkReload';

/**
 * React.lazy that survives a redeploy. A tab opened before a deploy still references the old
 * hashed chunk names, which no longer exist on the host; the import then fails. We reload once
 * (guarded for 30 s so a genuinely broken chunk can't loop) to pick up the new build.
 */
export function lazyPage<T extends ComponentType<object>>(load: () => Promise<{ default: T }>) {
  return lazy(async () => {
    try {
      const mod = await load();
      sessionStorage.removeItem(KEY);
      return mod;
    } catch (err) {
      const last = Number(sessionStorage.getItem(KEY) ?? 0);
      if (Date.now() - last > 30_000) {
        sessionStorage.setItem(KEY, String(Date.now()));
        window.location.reload();
        return new Promise<never>(() => {});
      }
      throw err;
    }
  });
}
