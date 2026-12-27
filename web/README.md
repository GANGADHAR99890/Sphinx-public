# Sphinx web

Thin React + TypeScript UI for the Sphinx API (roadmap Member 4 scope). It covers
login, the quiz list and create form, quiz play with a countdown, review after
submit, admin edit/revise and close, admin analytics, and member results/rank.

It also has an **API check** page (`/api-check`) that runs the whole flow against
the live API with three fresh users. Use it instead of Postman.

## Run

```bash
# 1. backend (repo root)
docker compose up -d --wait db
cargo run                      # http://127.0.0.1:8000

# 2. frontend
cd web
npm ci
npm run dev                    # http://localhost:5173
```

The Axum app has no CORS layer, so Vite proxies `/api`, `/health` and
`/questions` to `127.0.0.1:8000`. Set `SPHINX_API=http://host:port` to point the
proxy elsewhere.

`npm run build` type-checks and builds into `dist/`.

## Pages

| Path | What it does | API routes used |
| --- | --- | --- |
| `/login`, `/register` | Account creation and sign-in | `auth/register`, `auth/login` |
| `/teams` | Your teams; create a team | `GET/POST /teams` |
| `/teams/:id` | Members, add member, open quizzes, create quiz | `teams/{id}/members`, `teams/{id}/quizzes/available`, `POST teams/{id}/quizzes` |
| `/teams/:t/quizzes/:q/admin` | Draft questions, publish, edit as a new revision, close, analytics | `…/questions`, `PUT …/questions/{id}`, `publish`, `close`, `analytics`, `/questions/validate` |
| `/quizzes/:id/play` | Start/resume a session, countdown, submit | `attempt-sessions`, `submit` |
| `/attempts/:id/review` | Score, correct answer, explanation | `attempts/{id}/review` |
| `/quizzes/:id/results` | Own attempts, best score, rank | `my-results`, `my-attempts` |
| `/profile` | Shows your user ID so an admin can add you | `auth/me` |
| `/api-check` | Automated end-to-end check plus design coverage table | all of the above |

A footer strip shows every API call the UI makes and its status, so you can see
what is wired and what fails.

## Backend gaps the UI works around

These routes are in `sphinx_design.md` §5 but are not on `developer` yet:

- `GET /teams/{id}/quizzes`, `GET /quizzes/{id}` and `GET /quizzes/{id}/revisions`.
  The admin view keeps the quizzes, questions and revisions it created in
  `localStorage` (`src/localQuizzes.ts`). If you open a quiz in another browser,
  you lose the question editor, but publish, close and analytics still work.
- Add member takes a `user_id` only, with no email lookup. Users copy their ID
  from `/profile`.
- Analytics `participants` contain only `user_id`. The UI joins them with the
  team members list to show names.
- Two error envelopes exist: auth/teams use `{"error":"msg"}`; everything else
  uses `{"error":{code,message,request_id}}`. `src/api.ts` handles both.
- `revision_results` on `my-results` exists only on `feat/insights`. The UI
  shows it when it is present.
