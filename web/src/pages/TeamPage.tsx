import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { localQuizzes } from "../localQuizzes";
import { useSession } from "../session";
import { Badge, Card, ErrorBox, fmtDate, quizPhase, useLoad } from "../ui";

export default function TeamPage() {
  const { teamId = "" } = useParams();
  const { api, user } = useSession();
  const nav = useNavigate();

  const teams = useLoad(() => api.listTeams(), [api]);
  const members = useLoad(() => api.listMembers(teamId), [api, teamId]);
  const available = useLoad(() => api.availableQuizzes(teamId), [api, teamId]);

  const team = teams.data?.find((t) => t.id === teamId);
  const isAdmin = team?.role === "admin";
  const myQuizzes = user ? localQuizzes.forTeam(teamId, user.id) : [];

  const [newUserId, setNewUserId] = useState("");
  const [memberErr, setMemberErr] = useState<unknown>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [maxAttempts, setMaxAttempts] = useState<1 | 2>(1);
  const [quizErr, setQuizErr] = useState<unknown>(null);

  async function addMember(e: FormEvent) {
    e.preventDefault();
    setMemberErr(null);
    try {
      await api.addMember(teamId, newUserId.trim());
      setNewUserId("");
      members.reload();
    } catch (err) {
      setMemberErr(err);
    }
  }

  async function createQuiz(e: FormEvent) {
    e.preventDefault();
    setQuizErr(null);
    try {
      const q = await api.createQuiz(teamId, title, description.trim() || null, maxAttempts);
      localQuizzes.upsert({
        id: q.id,
        team_id: teamId,
        title,
        description: description.trim() || null,
        max_attempts: maxAttempts,
        status: q.status,
        questions: [],
        revisions: [],
        created_by: user!.id,
      });
      nav(`/teams/${teamId}/quizzes/${q.id}/admin`);
    } catch (err) {
      setQuizErr(err);
    }
  }

  return (
    <>
      <p className="crumbs">
        <Link to="/teams">Teams</Link> /
      </p>
      <h1>
        {team?.name ?? "Team"} {team && <Badge kind={team.role}>{team.role}</Badge>}
      </h1>
      <ErrorBox error={teams.error} />

      <div className="grid2">
        <Card title="Open quizzes for you" actions={<button className="ghost small" onClick={available.reload}>Refresh</button>}>
          <p className="muted small">
            Open quizzes you are eligible for (membership is snapshotted at publish) with attempts left.
          </p>
          <ErrorBox error={available.error} />
          {available.data?.length === 0 && <p className="muted">Nothing open right now.</p>}
          <ul className="list">
            {available.data?.map((q) => (
              <li key={q.id}>
                <div>
                  <strong>{q.title}</strong>
                  <div className="muted small">
                    {fmtDate(q.starts_at)} → {fmtDate(q.ends_at)}
                  </div>
                </div>
                <div className="row">
                  <Link className="btn small ghost" to={`/quizzes/${q.id}/results`}>Results</Link>
                  <Link className="btn small" to={`/quizzes/${q.id}/play`}>Start</Link>
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Members">
          <ErrorBox error={members.error} />
          <ul className="list">
            {members.data?.map((m) => (
              <li key={m.user_id}>
                <span>
                  {m.name} {m.user_id === user?.id && <span className="muted">(you)</span>}
                </span>
                <Badge kind={m.role}>{m.role}</Badge>
              </li>
            ))}
          </ul>
          {isAdmin && (
            <form onSubmit={addMember} className="stack">
              <label>
                Add member by user ID
                <span className="muted small">The API takes a user UUID; people can copy theirs from their Profile page.</span>
                <div className="row">
                  <input value={newUserId} onChange={(e) => setNewUserId(e.target.value)} placeholder="00000000-0000-…" required />
                  <button>Add</button>
                </div>
              </label>
              <ErrorBox error={memberErr} />
            </form>
          )}
        </Card>
      </div>

      {isAdmin && (
        <div className="grid2">
          <Card title="Create quiz (draft)">
            <form onSubmit={createQuiz} className="stack">
              <label>
                Title
                <input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={150} />
              </label>
              <label>
                Description <span className="muted small">(optional)</span>
                <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
              </label>
              <label>
                Max attempts
                <select value={maxAttempts} onChange={(e) => setMaxAttempts(Number(e.target.value) as 1 | 2)}>
                  <option value={1}>1</option>
                  <option value={2}>2</option>
                </select>
              </label>
              <ErrorBox error={quizErr} />
              <button>Create draft</button>
            </form>
          </Card>
          <Card title="Quizzes you manage">
            <p className="muted small">
              Stored in this browser — the API has no "list team quizzes" route yet.
            </p>
            {myQuizzes.length === 0 && <p className="muted">None yet.</p>}
            <ul className="list">
              {myQuizzes.map((q) => {
                const phase = quizPhase(q.starts_at, q.ends_at, q.manually_closed_at);
                return (
                  <li key={q.id}>
                    <Link to={`/teams/${teamId}/quizzes/${q.id}/admin`}>{q.title}</Link>
                    <span className="row">
                      <span className="muted small">{q.questions.length} Q</span>
                      <Badge kind={phase}>{phase}</Badge>
                    </span>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      )}
    </>
  );
}
