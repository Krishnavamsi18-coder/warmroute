import { useEffect, useState } from 'react';
import { client, call } from '../lib/api';
import { useSession } from './session';

export interface PublicStats {
  bedsFree: number;
  blanketsInStock: number;
  sheltersOpen: number;
  officersOnDuty: number;
  peopleHelpedWeek: number;
  peopleHelpedTonight?: number;
  blanketsWeek: number;
  bedsFilledWeek?: number;
  medianArrivalMinutes: number | null;
  coldNightMode?: boolean | null;
  nightMinTempC?: number | null;
}

// One poller shared by every component that shows tonight's numbers (header dot, menu, home).
let cache: PublicStats | null = null;
let version = 0;
const listeners = new Set<() => void>();
let timer: number | null = null;
let mode: 'userPool' | 'identityPool' = 'identityPool';

async function load() {
  try {
    const next = await call<PublicStats>(client.queries.publicStats({ authMode: mode }));
    if (cache && next.bedsFree === cache.bedsFree && next.officersOnDuty === cache.officersOnDuty && next.peopleHelpedTonight === cache.peopleHelpedTonight) return;
    cache = next;
    version++;
    listeners.forEach((l) => l());
  } catch { /* keep the last good numbers */ }
}

/** Live public numbers; `version` increments only when a number actually changes. */
export function usePublicStats() {
  const s = useSession();
  const [, force] = useState(0);
  useEffect(() => {
    if (s.loading) return;
    mode = s.signedIn ? 'userPool' : 'identityPool';
    const l = () => force((x) => x + 1);
    listeners.add(l);
    if (!timer) { void load(); timer = window.setInterval(load, 30_000); }
    return () => {
      listeners.delete(l);
      if (!listeners.size && timer) { clearInterval(timer); timer = null; }
    };
  }, [s.loading, s.signedIn]);
  return { stats: cache, version };
}
