import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { createClient, type Client } from "./api";
import type { User } from "./types";

interface Session {
  token: string | null;
  user: User | null;
  expiresAt: number | null;
}

interface Ctx extends Session {
  api: Client;
  signIn: (token: string, user: User, expiresIn: number) => void;
  signOut: () => Promise<void>;
}

const KEY = "sphinx.session";
const SessionContext = createContext<Ctx | null>(null);

function load(): Session {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Session | null;
    if (s && s.expiresAt && s.expiresAt > Date.now()) return s;
  } catch {
    /* ignore */
  }
  return { token: null, user: null, expiresAt: null };
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>(load);

  const value = useMemo<Ctx>(() => {
    const api = createClient(() => session.token);
    return {
      ...session,
      api,
      signIn(token, user, expiresIn) {
        const s = { token, user, expiresAt: Date.now() + expiresIn * 1000 };
        localStorage.setItem(KEY, JSON.stringify(s));
        setSession(s);
      },
      async signOut() {
        try {
          if (session.token) await api.logout();
        } catch {
          /* session may already be expired server-side */
        }
        localStorage.removeItem(KEY);
        setSession({ token: null, user: null, expiresAt: null });
      },
    };
  }, [session]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Ctx {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession outside SessionProvider");
  return ctx;
}
