import { useCallback, useEffect, useState } from 'react';
import { client, call } from '../lib/api';
import { useSession } from './session';

export interface Overview {
  trust?: { trustScore: number; priorityTier?: string | null; badges?: (string | null)[] | null; warmthPoints: number; verifiedTotal: number; verifiedReportStreak: number; falseReportDates?: (string | null)[] | null } | null;
  profile?: Record<string, unknown> | null;
  state?: { coldNightMode?: boolean | null; nightMinTempC?: number | null; quoteOfTheDayId?: number | null; demoRunning?: boolean | null; demoStep?: string | null } | null;
  officer?: Record<string, unknown> & { id: string; onDuty?: boolean | null; blanketsInHand?: number | null; vehicleType?: string | null; activeJobId?: string | null; jobsCompleted?: number | null; coldJobs?: number | null; nightStreak?: number | null; rating?: number | null; verificationStatus?: string | null; displayName?: string | null; ngoName?: string | null; lat?: number | null; lng?: number | null } | null;
  activeOffer?: Record<string, unknown> | null;
  pendingOffers?: Record<string, unknown>[];
  managedShelter?: Record<string, unknown> & { id: string } | null;
  applications?: { id: string; kind: string; status: string; createdAt: string; adminNote?: string | null }[];
  openReports?: { id: string; status: string; landmark?: string | null; createdAt: string }[];
  recentReports?: { id: string; status: string; landmark?: string | null; createdAt: string; verified?: boolean | null; appealed?: boolean | null; falseReason?: string | null }[];
}

export function useOverview(pollMs = 0) {
  const s = useSession();
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState(false);
  const load = useCallback(async () => {
    if (!s.signedIn) return;
    try {
      setData(await call<Overview>(client.queries.myOverview()));
      setError(false);
    } catch {
      setError(true);
    }
  }, [s.signedIn]);
  useEffect(() => {
    void load();
    if (!pollMs) return;
    const id = setInterval(load, pollMs);
    return () => clearInterval(id);
  }, [load, pollMs]);
  return { data, error, reload: load };
}

/** Public system state (cold-night banner) — readable by guests too. */
export function useSystemState() {
  const [state, setState] = useState<{ coldNightMode?: boolean | null; nightMinTempC?: number | null; quoteOfTheDayId?: number | null } | null>(null);
  const s = useSession();
  useEffect(() => {
    if (s.loading) return;
    const sub = client.models.SystemState.observeQuery({ authMode: s.signedIn ? 'userPool' : 'identityPool' }).subscribe({
      next: ({ items }) => setState(items.find((i) => i.id === 'state') ?? null),
      error: () => undefined,
    });
    return () => sub.unsubscribe();
  }, [s.signedIn, s.loading]);
  return state;
}
