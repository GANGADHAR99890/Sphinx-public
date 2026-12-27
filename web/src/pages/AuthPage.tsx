import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useSession } from "../session";
import { Card, ErrorBox } from "../ui";

export default function AuthPage({ mode }: { mode: "login" | "register" }) {
  const { api, signIn } = useSession();
  const nav = useNavigate();
  const loc = useLocation();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "register") await api.register(name, email, password);
      const res = await api.login(email, password);
      signIn(res.token, res.user, res.expires_in);
      const from = (loc.state as { from?: string } | null)?.from;
      nav(from ?? "/teams", { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="narrow">
      <h1>{mode === "login" ? "Sign in" : "Create account"}</h1>
      <p className="muted">Team quizzes with timed windows, immutable revisions and fair ranks.</p>
      <Card>
        <form onSubmit={submit} className="stack">
          {mode === "register" && (
            <label>
              Name
              <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} />
            </label>
          )}
          <label>
            Email
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label>
            Password <span className="muted small">(8–128 characters)</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              maxLength={128}
              required
            />
          </label>
          <ErrorBox error={error} />
          <button disabled={busy}>{busy ? "…" : mode === "login" ? "Sign in" : "Register & sign in"}</button>
        </form>
      </Card>
      <p className="muted">
        {mode === "login" ? (
          <>
            No account? <Link to="/register">Register</Link>
          </>
        ) : (
          <>
            Have an account? <Link to="/login">Sign in</Link>
          </>
        )}
      </p>
    </div>
  );
}
