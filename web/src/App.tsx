import { useEffect, useState, type ReactNode } from "react";
import { Link, NavLink, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { onApiCall, type ApiCallRecord } from "./api";
import { useSession } from "./session";
import AuthPage from "./pages/AuthPage";
import TeamsPage from "./pages/TeamsPage";
import TeamPage from "./pages/TeamPage";
import QuizAdminPage from "./pages/QuizAdminPage";
import PlayPage from "./pages/PlayPage";
import ReviewPage from "./pages/ReviewPage";
import MyResultsPage from "./pages/MyResultsPage";
import ProfilePage from "./pages/ProfilePage";
import ApiCheckPage from "./pages/ApiCheckPage";

function RequireAuth({ children }: { children: ReactNode }) {
  const { token } = useSession();
  const loc = useLocation();
  if (!token) return <Navigate to="/login" state={{ from: loc.pathname }} replace />;
  return <>{children}</>;
}

function HealthDot() {
  const { api } = useSession();
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    const check = () => api.health().then(() => setOk(true)).catch(() => setOk(false));
    check();
    const id = setInterval(check, 15000);
    return () => clearInterval(id);
  }, [api]);
  return (
    <span className="health" title="GET /health/live every 15s">
      <i className={ok === null ? "" : ok ? "up" : "down"} /> API {ok === null ? "…" : ok ? "live" : "down"}
    </span>
  );
}

/** Bottom strip showing the last API calls — proves the UI is actually wired. */
function CallLog() {
  const [calls, setCalls] = useState<ApiCallRecord[]>([]);
  const [open, setOpen] = useState(false);
  useEffect(
    () =>
      onApiCall((c) => {
        if (c.path === "/health/live") return;
        setCalls((prev) => [c, ...prev].slice(0, 30));
      }),
    [],
  );
  const last = calls[0];
  return (
    <div className={`calllog ${open ? "open" : ""}`}>
      <button className="ghost small" onClick={() => setOpen(!open)}>
        {open ? "▾" : "▴"} API calls ({calls.length})
      </button>
      {!open && last && (
        <span className={`mono ${last.ok ? "ok" : "bad"}`}>
          {last.method} {last.path} → {last.status || "ERR"}
        </span>
      )}
      {open && (
        <ul>
          {calls.map((c, i) => (
            <li key={i} className="mono">
              <span className={c.ok ? "ok" : "bad"}>{c.status || "ERR"}</span> {c.method} {c.path}{" "}
              <span className="muted">{c.ms.toFixed(0)}ms</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function App() {
  const { user, token, signOut } = useSession();
  return (
    <>
      <nav className="topbar">
        <Link to="/" className="brand">
          <span className="sphinx-mark">◬</span> Sphinx
        </Link>
        {token && (
          <>
            <NavLink to="/teams">Teams</NavLink>
            <NavLink to="/profile">Profile</NavLink>
          </>
        )}
        <NavLink to="/api-check">API check</NavLink>
        <div className="spacer" />
        <HealthDot />
        {user && (
          <>
            <span className="muted">{user.name}</span>
            <button className="ghost small" onClick={() => void signOut()}>
              Log out
            </button>
          </>
        )}
      </nav>
      <main className="container">
        <Routes>
          <Route path="/" element={<Navigate to={token ? "/teams" : "/login"} replace />} />
          <Route path="/login" element={<AuthPage mode="login" />} />
          <Route path="/register" element={<AuthPage mode="register" />} />
          <Route path="/api-check" element={<ApiCheckPage />} />
          <Route path="/teams" element={<RequireAuth><TeamsPage /></RequireAuth>} />
          <Route path="/teams/:teamId" element={<RequireAuth><TeamPage /></RequireAuth>} />
          <Route path="/teams/:teamId/quizzes/:quizId/admin" element={<RequireAuth><QuizAdminPage /></RequireAuth>} />
          <Route path="/quizzes/:quizId/play" element={<RequireAuth><PlayPage /></RequireAuth>} />
          <Route path="/quizzes/:quizId/results" element={<RequireAuth><MyResultsPage /></RequireAuth>} />
          <Route path="/attempts/:attemptId/review" element={<RequireAuth><ReviewPage /></RequireAuth>} />
          <Route path="/profile" element={<RequireAuth><ProfilePage /></RequireAuth>} />
          <Route path="*" element={<p>Not found. <Link to="/">Home</Link></p>} />
        </Routes>
      </main>
      <CallLog />
    </>
  );
}
