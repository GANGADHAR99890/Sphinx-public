import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useSession } from "../session";
import { Badge, Card, ErrorBox, useLoad } from "../ui";

export default function TeamsPage() {
  const { api } = useSession();
  const teams = useLoad(() => api.listTeams(), [api]);
  const [name, setName] = useState("");
  const [error, setError] = useState<unknown>(null);

  async function create(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.createTeam(name);
      setName("");
      teams.reload();
    } catch (err) {
      setError(err);
    }
  }

  return (
    <>
      <h1>Your teams</h1>
      <div className="grid2">
        <Card title="Teams">
          <ErrorBox error={teams.error} />
          {teams.loading && <p className="muted">Loading…</p>}
          {teams.data?.length === 0 && <p className="muted">You are not in any team yet.</p>}
          <ul className="list">
            {teams.data?.map((t) => (
              <li key={t.id}>
                <Link to={`/teams/${t.id}`}>{t.name}</Link>
                <Badge kind={t.role}>{t.role}</Badge>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Create a team">
          <p className="muted small">You become the team's admin.</p>
          <form onSubmit={create} className="row">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Team name" required maxLength={100} />
            <button>Create</button>
          </form>
          <ErrorBox error={error} />
        </Card>
      </div>
    </>
  );
}
