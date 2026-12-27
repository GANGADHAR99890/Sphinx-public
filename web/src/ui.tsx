import { useCallback, useEffect, useState, type ReactNode } from "react";
import { errorText } from "./api";

export function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null;
  return <div className="alert error">{errorText(error)}</div>;
}

export function Card({ title, actions, children }: { title?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="card">
      {(title || actions) && (
        <header className="card-head">
          {title && <h2>{title}</h2>}
          {actions && <div className="row">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export function Badge({ kind, children }: { kind?: string; children: ReactNode }) {
  return <span className={`badge ${kind ?? ""}`}>{children}</span>;
}

export function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="ghost small"
      onClick={() => {
        void navigator.clipboard?.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1200);
      }}
    >
      {done ? "Copied" : "Copy"}
    </button>
  );
}

/** Loads data from an async function; exposes reload. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fn, deps);
  const reload = useCallback(() => {
    setLoading(true);
    setError(null);
    run()
      .then(setData)
      .catch(setError)
      .finally(() => setLoading(false));
  }, [run]);
  useEffect(reload, [reload]);
  return { data, error, loading, reload, setData };
}

export const fmtDate = (s?: string | null) => (s ? new Date(s).toLocaleString() : "—");
export const pct = (n?: number | null) => (n === null || n === undefined ? "—" : `${n.toFixed(1)}%`);

/** datetime-local value -> RFC3339 UTC string accepted by chrono. */
export function localInputToIso(v: string): string | null {
  if (!v) return null;
  return new Date(v).toISOString();
}

export function quizPhase(startsAt?: string, endsAt?: string, closedAt?: string): "draft" | "scheduled" | "open" | "closed" {
  if (closedAt) return "closed";
  if (!startsAt || !endsAt) return "draft";
  const now = Date.now();
  if (now < Date.parse(startsAt)) return "scheduled";
  if (now >= Date.parse(endsAt)) return "closed"; // end is exclusive
  return "open";
}
