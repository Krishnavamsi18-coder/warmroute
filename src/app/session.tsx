import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Hub } from 'aws-amplify/utils';
import { fetchAuthSession, getCurrentUser, fetchUserAttributes, signOut as amplifySignOut } from 'aws-amplify/auth';
import { backendConfigured, client, type Schema } from '../lib/amplify';

export type Role = 'CITIZEN' | 'OFFICER' | 'SHELTER_MANAGER' | 'DONOR' | 'AUTHORITY' | 'ADMIN';
type Profile = Schema['UserProfile']['type'];

interface SessionState {
  loading: boolean;
  signedIn: boolean;
  userId: string | null;
  email: string | null;
  name: string | null;
  groups: Role[];
  profile: Profile | null;
  activeRole: Role;
  setActiveRole: (r: Role) => void;
  refresh: (force?: boolean) => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<SessionState | null>(null);
const ACTIVE_KEY = 'warmroute.activeRole';
const ROLE_PRIORITY: Role[] = ['ADMIN', 'AUTHORITY', 'OFFICER', 'SHELTER_MANAGER', 'DONOR', 'CITIZEN'];

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Omit<SessionState, 'setActiveRole' | 'refresh' | 'signOut' | 'activeRole'>>({
    loading: true, signedIn: false, userId: null, email: null, name: null, groups: [], profile: null,
  });
  const [activeRole, setActive] = useState<Role>((localStorage.getItem(ACTIVE_KEY) as Role) || 'CITIZEN');

  const refresh = useCallback(async (force = false) => {
    if (!backendConfigured) return setState((s) => ({ ...s, loading: false }));
    try {
      const user = await getCurrentUser();
      const session = await fetchAuthSession({ forceRefresh: force });
      const groups = ((session.tokens?.accessToken.payload['cognito:groups'] as string[]) ?? []) as Role[];
      const attrs = await fetchUserAttributes().catch(() => ({} as Record<string, string>));
      const { data: profile } = await client.models.UserProfile.get({ id: user.userId });
      setState({
        loading: false, signedIn: true, userId: user.userId,
        email: attrs.email ?? null, name: profile?.displayName ?? attrs.name ?? attrs.email?.split('@')[0] ?? null,
        groups, profile: profile ?? null,
      });
      setActive((cur) => {
        // Respect an explicit choice; otherwise default to the most specific role the user holds.
        const stored = localStorage.getItem(ACTIVE_KEY) as Role | null;
        if (stored && groups.includes(stored) && stored === cur) return cur;
        return ROLE_PRIORITY.find((r) => groups.includes(r)) ?? 'CITIZEN';
      });
    } catch {
      setState({ loading: false, signedIn: false, userId: null, email: null, name: null, groups: [], profile: null });
    }
  }, []);

  useEffect(() => {
    void refresh();
    return Hub.listen('auth', ({ payload }) => {
      if (['signedIn', 'signedOut', 'signInWithRedirect', 'tokenRefresh'].includes(payload.event)) void refresh();
    });
  }, [refresh]);

  const setActiveRole = (r: Role) => { localStorage.setItem(ACTIVE_KEY, r); setActive(r); };
  const signOut = async () => { await amplifySignOut(); localStorage.removeItem(ACTIVE_KEY); await refresh(); };

  return <Ctx.Provider value={{ ...state, activeRole, setActiveRole, refresh, signOut }}>{children}</Ctx.Provider>;
}

export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession outside provider');
  return v;
}
