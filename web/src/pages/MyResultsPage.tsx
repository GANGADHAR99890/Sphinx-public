import { Link, useParams } from "react-router-dom";
import { useSession } from "../session";
import { Card, ErrorBox, fmtDate, pct, useLoad } from "../ui";

export default function MyResultsPage() {
  const { quizId = "" } = useParams();
  const { api } = useSession();
  const r = useLoad(() => api.myResults(quizId), [api, quizId]);
  // my-attempts is a separate route; load it too so both are exercised.
  const attempts = useLoad(() => api.myAttempts(quizId), [api, quizId]);

  return (
    <div className="narrow">
      <h1>My results</h1>
      <p className="muted small">Only your own attempts are shown. Rank compares best scores within the same revision.</p>
      <ErrorBox error={r.error} />
      {r.data && (
        <>
          <div className="stats">
            <div><b>{r.data.rank !== null ? `#${r.data.rank}` : "—"}</b><span>rank</span></div>
            <div><b>{r.data.best_score ?? "—"}</b><span>best score</span></div>
            <div><b>{pct(r.data.best_percentage)}</b><span>best %</span></div>
            <div><b>{r.data.revision_number !== null ? `r${r.data.revision_number}` : "—"}</b><span>revision</span></div>
          </div>
          {r.data.revision_results && r.data.revision_results.length > 0 && (
            <Card title="Rank per revision">
              <table>
                <thead><tr><th>Revision</th><th>Best %</th><th>Rank</th></tr></thead>
                <tbody>
                  {r.data.revision_results.map((rr) => (
                    <tr key={rr.quiz_revision_id}>
                      <td>r{rr.quiz_revision_number}</td>
                      <td>{pct(rr.best_percentage)}</td>
                      <td>#{rr.rank}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </>
      )}
      <Card title="Attempts">
        <ErrorBox error={attempts.error} />
        {attempts.data?.length === 0 && <p className="muted">No submitted attempts yet.</p>}
        {attempts.data && attempts.data.length > 0 && (
          <table>
            <thead><tr><th>#</th><th>Score</th><th>%</th><th>Submitted</th><th /></tr></thead>
            <tbody>
              {attempts.data.map((a) => (
                <tr key={a.attempt_id}>
                  <td>{a.attempt_number}</td>
                  <td>{a.score}/{a.total_questions}</td>
                  <td>{pct(a.percentage)}</td>
                  <td>{fmtDate(a.submitted_at)}</td>
                  <td><Link to={`/attempts/${a.attempt_id}/review`}>Review</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
