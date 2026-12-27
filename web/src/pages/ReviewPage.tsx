import { Link, useParams } from "react-router-dom";
import { useSession } from "../session";
import { Card, ErrorBox, fmtDate, pct, useLoad } from "../ui";

export default function ReviewPage() {
  const { attemptId = "" } = useParams();
  const { api } = useSession();
  const r = useLoad(() => api.review(attemptId), [api, attemptId]);

  return (
    <div className="narrow">
      <ErrorBox error={r.error} />
      {r.data && (
        <>
          <h1>Attempt review</h1>
          <p className="muted">
            Submitted {fmtDate(r.data.submitted_at)} ·{" "}
            <Link to={`/quizzes/${r.data.quiz_id}/results`}>My results & rank</Link>
          </p>
          <div className="score">
            <b>
              {r.data.score}/{r.data.total_questions}
            </b>
            <span>{pct(r.data.percentage)}</span>
          </div>
          {[...r.data.questions]
            .sort((a, b) => a.position - b.position)
            .map((q, idx) => (
              <Card key={q.question_id} title={<>{q.is_correct ? "✅" : "❌"} {idx + 1}. {q.question_text}</>}>
                <ul className="opts">
                  {q.options.map((o, i) => (
                    <li
                      key={i}
                      className={[
                        i === q.correct_option_index ? "correct" : "",
                        i === q.selected_option_index && !q.is_correct ? "wrong" : "",
                      ].join(" ")}
                    >
                      {o}
                      {i === q.selected_option_index && <span className="muted small"> ← your answer</span>}
                    </li>
                  ))}
                </ul>
                {q.explanation && <p className="explain">💡 {q.explanation}</p>}
              </Card>
            ))}
        </>
      )}
    </div>
  );
}
