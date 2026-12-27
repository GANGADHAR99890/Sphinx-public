import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useSession } from "../session";
import type { AttemptSession, SubmitResult } from "../types";
import { Card, ErrorBox, pct } from "../ui";

function useCountdown(deadline?: string) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  if (!deadline) return { ms: Infinity, label: "" };
  const ms = Math.max(0, Date.parse(deadline) - now);
  const s = Math.ceil(ms / 1000);
  const label = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  return { ms, label };
}

export default function PlayPage() {
  const { quizId = "" } = useParams();
  const { api } = useSession();
  const [session, setSession] = useState<AttemptSession | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const { ms, label } = useCountdown(session?.deadline);
  const timeUp = session !== null && ms <= 0;

  // Keep in-progress answers across reloads; POST attempt-sessions resumes the active session.
  const storeKey = session ? `sphinx.answers.${session.session_id}` : null;
  useEffect(() => {
    if (storeKey) setAnswers(JSON.parse(sessionStorage.getItem(storeKey) ?? "{}"));
  }, [storeKey]);
  useEffect(() => {
    if (storeKey) sessionStorage.setItem(storeKey, JSON.stringify(answers));
  }, [storeKey, answers]);

  async function start() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setSession(await api.startSession(quizId));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (!session) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.submit(
        session.session_id,
        session.questions.map((q) => ({ question_id: q.question_id, selected_option_index: answers[q.question_id] })),
      );
      setResult(r);
      if (storeKey) sessionStorage.removeItem(storeKey);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    return (
      <div className="narrow">
        <Card title="Submitted">
          <div className="score">
            <b>
              {result.score}/{result.total_questions}
            </b>
            <span>{pct(result.percentage)}</span>
          </div>
          <p>
            Attempt {result.attempt_number} of {result.max_attempts} · {result.remaining_attempts} remaining
            {result.idempotent_replay && <span className="muted"> · (already saved, replayed)</span>}
          </p>
          <div className="row">
            <Link className="btn" to={`/attempts/${result.attempt_id}/review`}>Review answers</Link>
            <Link className="btn ghost" to={`/quizzes/${quizId}/results`}>My results & rank</Link>
            {result.remaining_attempts > 0 && (
              <button className="ghost" onClick={() => { setSession(null); setResult(null); }}>
                Try again
              </button>
            )}
          </div>
        </Card>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="narrow">
        <Card title="Ready?">
          <p>
            Starting creates an attempt session pinned to the current quiz revision. The attempt only counts once you
            submit. If you already have a session in progress, you'll pick up where you left off.
          </p>
          <ErrorBox error={error} />
          <button onClick={() => void start()} disabled={busy}>
            {busy ? "Starting…" : "Start quiz"}
          </button>
        </Card>
      </div>
    );
  }

  const answered = session.questions.filter((q) => answers[q.question_id] !== undefined).length;
  const complete = answered === session.questions.length;

  return (
    <div className="narrow">
      <div className={`timerbar ${ms < 60000 ? "urgent" : ""}`}>
        <span>
          Attempt {session.attempt_number}/{session.max_attempts}
        </span>
        <span>
          {answered}/{session.questions.length} answered
        </span>
        <span className="timer">{timeUp ? "Time's up" : label}</span>
      </div>

      {[...session.questions]
        .sort((a, b) => a.position - b.position)
        .map((q, idx) => (
          <Card key={q.question_id} title={`${idx + 1}. ${q.question_text}`}>
            <div className="choices">
              {q.options.map((o, i) => (
                <label key={i} className={`choice ${answers[q.question_id] === i ? "picked" : ""}`}>
                  <input
                    type="radio"
                    name={q.question_id}
                    disabled={timeUp || busy}
                    checked={answers[q.question_id] === i}
                    onChange={() => setAnswers({ ...answers, [q.question_id]: i })}
                  />
                  {o}
                </label>
              ))}
            </div>
          </Card>
        ))}

      <ErrorBox error={error} />
      <div className="row">
        <button onClick={() => void submit()} disabled={!complete || timeUp || busy}>
          {busy ? "Submitting…" : "Submit"}
        </button>
        {!complete && <span className="muted small">Every question needs an answer.</span>}
        {timeUp && <span className="muted small">The window has ended; the server will reject late submissions.</span>}
      </div>
    </div>
  );
}
