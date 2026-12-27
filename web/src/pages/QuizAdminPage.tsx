import { useId, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { errorText } from "../api";
import { localQuizzes, type LocalQuestion, type LocalQuiz } from "../localQuizzes";
import { useSession } from "../session";
import type { QuestionInput, QuizAnalytics } from "../types";
import { Badge, Card, ErrorBox, fmtDate, localInputToIso, pct, quizPhase, useLoad } from "../ui";

const blank = (): QuestionInput => ({ question_text: "", options: ["", ""], correct_option_index: 0, explanation: "" });

function QuestionEditor({
  initial,
  published,
  onSave,
  onCancel,
}: {
  initial: QuestionInput;
  published: boolean;
  onSave: (q: QuestionInput, reason?: string) => Promise<void>;
  onCancel?: () => void;
}) {
  const { api } = useSession();
  const [q, setQ] = useState<QuestionInput>(initial);
  const radioName = useId();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const setOpt = (i: number, v: string) => setQ({ ...q, options: q.options.map((o, j) => (j === i ? v : o)) });

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSave(q, reason.trim() || undefined);
      if (!onCancel) setQ(blank());
      setReason("");
      setHint(null);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function validate() {
    try {
      const r = await api.validateQuestion(q);
      setHint(`Server says: ${r.data}`);
    } catch (err) {
      setHint(`Server says: ${errorText(err)}`);
    }
  }

  return (
    <form onSubmit={save} className="stack qeditor">
      <label>
        Question
        <textarea value={q.question_text} onChange={(e) => setQ({ ...q, question_text: e.target.value })} rows={2} required />
      </label>
      <div className="stack tight">
        <span className="label">Options (pick the correct one)</span>
        {q.options.map((o, i) => (
          <div className="row" key={i}>
            <input
              type="radio"
              name={radioName}
              checked={q.correct_option_index === i}
              onChange={() => setQ({ ...q, correct_option_index: i })}
              title="Correct answer"
            />
            <input value={o} onChange={(e) => setOpt(i, e.target.value)} placeholder={`Option ${i + 1}`} required />
            {q.options.length > 2 && (
              <button
                type="button"
                className="ghost small"
                onClick={() =>
                  setQ({
                    ...q,
                    options: q.options.filter((_, j) => j !== i),
                    correct_option_index:
                      i < q.correct_option_index ? q.correct_option_index - 1 : i === q.correct_option_index ? 0 : q.correct_option_index,
                  })
                }
              >
                ✕
              </button>
            )}
          </div>
        ))}
        {q.options.length < 6 && (
          <button type="button" className="ghost small" onClick={() => setQ({ ...q, options: [...q.options, ""] })}>
            + option
          </button>
        )}
      </div>
      <label>
        Explanation <span className="muted small">(shown to the member after submitting)</span>
        <textarea value={q.explanation ?? ""} onChange={(e) => setQ({ ...q, explanation: e.target.value })} rows={2} />
      </label>
      {published && (
        <>
          <div className="alert warn">
            This quiz is published. Saving creates a <strong>new immutable revision</strong>. Existing attempts keep
            their original questions and scores; new sessions use the new revision.
          </div>
          <label>
            Change reason (audit)
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. fix typo in option B" />
          </label>
        </>
      )}
      {hint && <div className="muted small">{hint}</div>}
      <ErrorBox error={error} />
      <div className="row">
        <button disabled={busy}>{onCancel ? (published ? "Save as new revision" : "Save") : "Add question"}</button>
        <button type="button" className="ghost" onClick={() => void validate()}>
          Validate
        </button>
        {onCancel && (
          <button type="button" className="ghost" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

function Analytics({ quizId, teamId }: { quizId: string; teamId: string }) {
  const { api } = useSession();
  const a = useLoad<QuizAnalytics>(() => api.analytics(quizId), [api, quizId]);
  const members = useLoad(() => api.listMembers(teamId), [api, teamId]);
  const nameOf = (id: string) => members.data?.find((m) => m.user_id === id)?.name ?? id.slice(0, 8);

  return (
    <Card title="Analytics" actions={<button className="ghost small" onClick={a.reload}>Refresh</button>}>
      <ErrorBox error={a.error} />
      {a.data && (
        <>
          <div className="stats">
            <div><b>{a.data.eligible_members}</b><span>eligible</span></div>
            <div><b>{a.data.unique_participants}</b><span>participants</span></div>
            <div><b>{a.data.total_submissions}</b><span>submissions</span></div>
            <div><b>{pct(a.data.participation_rate)}</b><span>participation</span></div>
            <div><b>{pct(a.data.average_score_percentage)}</b><span>avg score</span></div>
          </div>
          {a.data.participants.length > 0 ? (
            <table>
              <thead>
                <tr><th>Rank</th><th>Member</th><th>Revision</th><th>Best score</th><th>%</th></tr>
              </thead>
              <tbody>
                {[...a.data.participants]
                  .sort((x, y) => x.revision_number - y.revision_number || x.rank - y.rank)
                  .map((p) => (
                    <tr key={`${p.user_id}-${p.revision_number}`}>
                      <td>#{p.rank}</td>
                      <td>{nameOf(p.user_id)}</td>
                      <td>r{p.revision_number}</td>
                      <td>{p.score}/{p.total_questions}</td>
                      <td>{pct(p.percentage)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          ) : (
            <p className="muted">No submissions yet.</p>
          )}
          <p className="muted small">Ranks are competition ranks (1, 1, 3) of each member's best score within a revision.</p>
        </>
      )}
    </Card>
  );
}

export default function QuizAdminPage() {
  const { teamId = "", quizId = "" } = useParams();
  const { api } = useSession();
  const [quiz, setQuiz] = useState<LocalQuiz | null>(() => localQuizzes.get(quizId));
  const [editing, setEditing] = useState<string | null>(null);
  const [startsAt, setStartsAt] = useState("");
  const [duration, setDuration] = useState(15);
  const [error, setError] = useState<unknown>(null);
  const [, tick] = useState(0);

  if (!quiz) {
    return (
      <Card title="Quiz not found in this browser">
        <p>
          This admin view needs data that only this browser remembers, because the API has no GET route for a quiz or its
          questions yet. Publish, close and analytics still work by ID:
        </p>
        <Analytics quizId={quizId} teamId={teamId} />
      </Card>
    );
  }

  const update = (q: LocalQuiz) => {
    localQuizzes.upsert(q);
    setQuiz({ ...q });
  };
  const published = quiz.status !== "draft";
  const phase = quizPhase(quiz.starts_at, quiz.ends_at, quiz.manually_closed_at);

  async function addQuestion(q: QuestionInput) {
    const r = await api.addQuestion(teamId, quizId, q);
    update({ ...quiz!, questions: [...quiz!.questions, { ...q, stable_question_id: r.stable_question_id, position: r.position }] });
  }

  async function editQuestion(old: LocalQuestion, q: QuestionInput, reason?: string) {
    const r = await api.editQuestion(teamId, quizId, old.stable_question_id, q, reason);
    const questions = quiz!.questions.map((x) => (x.stable_question_id === old.stable_question_id ? { ...x, ...q } : x));
    const revisions =
      r.revision_no && r.quiz_revision_id
        ? [...quiz!.revisions, { revision_no: r.revision_no, quiz_revision_id: r.quiz_revision_id, reason: reason ?? "", at: new Date().toISOString() }]
        : quiz!.revisions;
    update({ ...quiz!, questions, revisions });
    setEditing(null);
  }

  async function publish(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const r = await api.publishQuiz(quizId, localInputToIso(startsAt), duration);
      update({
        ...quiz!,
        status: r.status,
        starts_at: r.starts_at,
        ends_at: r.ends_at,
        eligible_users: r.eligible_users,
        revisions: [{ revision_no: r.revision_no, quiz_revision_id: r.quiz_revision_id, reason: "Initial publication", at: new Date().toISOString() }],
      });
    } catch (err) {
      setError(err);
    }
  }

  async function close() {
    if (!confirm("Close this quiz now? Members will no longer be able to submit.")) return;
    setError(null);
    try {
      const r = await api.closeQuiz(quizId);
      update({ ...quiz!, status: r.status, manually_closed_at: r.manually_closed_at });
    } catch (err) {
      setError(err);
    }
  }

  return (
    <>
      <p className="crumbs">
        <Link to="/teams">Teams</Link> / <Link to={`/teams/${teamId}`}>Team</Link> /
      </p>
      <h1>
        {quiz.title} <Badge kind={phase}>{phase}</Badge>
      </h1>
      <p className="muted">
        {quiz.description} · max attempts {quiz.max_attempts}
        {quiz.starts_at && <> · window {fmtDate(quiz.starts_at)} → {fmtDate(quiz.ends_at)}</>}
        {quiz.eligible_users !== undefined && <> · {quiz.eligible_users} eligible</>}
      </p>
      <ErrorBox error={error} />

      <div className="grid2">
        <div className="stack">
          <Card title={`Questions (${quiz.questions.length}/50)`}>
            {quiz.questions.length === 0 && <p className="muted">Add 1–50 questions before publishing.</p>}
            <ol className="qlist">
              {[...quiz.questions]
                .sort((a, b) => a.position - b.position)
                .map((q) =>
                  editing === q.stable_question_id ? (
                    <li key={q.stable_question_id}>
                      <QuestionEditor
                        initial={q}
                        published={published}
                        onSave={(nq, reason) => editQuestion(q, nq, reason)}
                        onCancel={() => setEditing(null)}
                      />
                    </li>
                  ) : (
                    <li key={q.stable_question_id}>
                      <div className="row between">
                        <strong>{q.question_text}</strong>
                        <button className="ghost small" onClick={() => setEditing(q.stable_question_id)}>
                          Edit
                        </button>
                      </div>
                      <ul className="opts">
                        {q.options.map((o, i) => (
                          <li key={i} className={i === q.correct_option_index ? "correct" : ""}>
                            {o}
                          </li>
                        ))}
                      </ul>
                      {q.explanation && <p className="muted small">💡 {q.explanation}</p>}
                    </li>
                  ),
                )}
            </ol>
          </Card>
          {!published && (
            <Card title="Add question">
              <QuestionEditor initial={blank()} published={false} onSave={addQuestion} />
            </Card>
          )}
        </div>

        <div className="stack">
          {!published ? (
            <Card title="Publish">
              <form onSubmit={publish} className="stack">
                <p className="muted small">
                  Publishing freezes revision 1 and snapshots current team members as eligible. Add members first.
                </p>
                <label>
                  Starts at <span className="muted small">(empty = now, server clock)</span>
                  <input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
                </label>
                <label>
                  Duration (minutes)
                  <input type="number" min={1} value={duration} onChange={(e) => setDuration(Number(e.target.value))} />
                </label>
                <button disabled={quiz.questions.length === 0}>Publish</button>
              </form>
            </Card>
          ) : (
            <Card title="Lifecycle">
              <div className="row">
                <button className="danger" onClick={() => void close()} disabled={!!quiz.manually_closed_at}>
                  {quiz.manually_closed_at ? `Closed ${fmtDate(quiz.manually_closed_at)}` : "Close early"}
                </button>
                <Link className="btn ghost" to={`/quizzes/${quizId}/play`}>Open as player</Link>
                <button className="ghost" onClick={() => tick((n) => n + 1)}>Refresh phase</button>
              </div>
            </Card>
          )}

          {quiz.revisions.length > 0 && (
            <Card title="Revision history">
              <p className="muted small">Recorded locally from API responses (no revisions GET route yet).</p>
              <table>
                <thead>
                  <tr><th>Rev</th><th>Reason</th><th>When</th></tr>
                </thead>
                <tbody>
                  {quiz.revisions.map((r) => (
                    <tr key={r.quiz_revision_id}>
                      <td>r{r.revision_no}</td>
                      <td>{r.reason || <span className="muted">—</span>}</td>
                      <td>{fmtDate(r.at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}

          {published && <Analytics quizId={quizId} teamId={teamId} />}
        </div>
      </div>
    </>
  );
}
