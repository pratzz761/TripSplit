import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { getSupabase, hasSupabaseConfiguration } from "@/lib/supabase";

type AuthContextValue = {
  available: boolean;
  loading: boolean;
  session: Session | null;
  user: User | null;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(hasSupabaseConfiguration);

  useEffect(() => {
    if (!hasSupabaseConfiguration) return;
    let active = true;
    let unsubscribe: (() => void) | undefined;
    void getSupabase().then(async (client) => {
      if (!active || !client) return;
      const { data: { subscription } } = client.auth.onAuthStateChange((_event, nextSession) => {
        if (active) { setSession(nextSession); setLoading(false); }
      });
      unsubscribe = () => subscription.unsubscribe();
      const { data, error } = await client.auth.getSession();
      if (!active) return;
      setSession(error ? null : data.session);
      setLoading(false);
    }).catch(() => { if (active) setLoading(false); });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    available: hasSupabaseConfiguration,
    loading,
    session,
    user: session?.user ?? null,
    signOut: async () => {
      const client = await getSupabase();
      if (!client) return;
      const { error } = await client.auth.signOut();
      if (error) throw error;
    },
  }), [loading, session]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
