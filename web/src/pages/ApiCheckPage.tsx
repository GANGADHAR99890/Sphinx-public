/**
 * End-to-end connection check — replaces manual Postman testing.
 *
 * Creates three throwaway users (admin, member, outsider) and drives every route
 * on `developer` through the same client the UI uses, including the negative
 * cases the roadmap's Day 2/3 gates call out (auth, team isolation, answer-key
 * leaks, idempotent retry, revision pinning, attempt limits, early close).
 *
 * It writes real rows to whatever database the API is connected to. Use a dev DB.
 */
import { useRef, useState } from "react";
import { ApiError, createClient, errorText, type Client } from "../api";
import type { AttemptReview, AttemptSession, PublicQuestion } from "../types";
import { Badge, Card } from "../ui";

type Status = "pending" | "running" | "pass" | "fail" | "skip";

interface Ctx {
  admin: Client;
  member: Client;
  outsider: Client;
  anon: Client;
  tokens: { admin: string | null; member: string | null; outsider: string | null };
  ids: Record<string, string>;
  session1?: AttemptSession;
  session2?: AttemptSession;
  review1?: AttemptReview;
}

interface Step {
  group: string;
  name: string;
  route: string;
  run: (c: Ctx) => Promise<string>;
}

class CheckFailed extends Error {}
const assert = (cond: unknown, msg: string) => {
  if (!cond) throw new CheckFailed(msg);
};

/** Expect the call to fail with one of the given HTTP statuses (and optionally error code). */
async function expectError(p: Promise<unknown>, statuses: number[], code?: string): Promise<string> {
  try {
    await p;
  } catch (e) {
    if (e instanceof ApiError) {
      assert(statuses.includes(e.status), `expected ${statuses.join("/")} but got ${errorText(e)}`);
      if (code) assert(e.code === code, `expected code ${code} but got ${e.code}`);
      return `rejected as expected → ${e.status} ${e.code}`;
    }
    throw e;
  }
  throw new CheckFailed(`expected ${statuses.join("/")} but the call succeeded`);
}

const FORBIDDEN_KEYS = ["correct_option_index", "is_correct", "explanation"];
function assertNoAnswerKey(obj: unknown, where: string) {
  const json = JSON.stringify(obj);
  for (const k of FORBIDDEN_KEYS) assert(!json.includes(`"${k}"`), `${where} leaks "${k}" before submission`);
}

const Q1 = {
  question_text: "Which HTTP status means Created?",
  options: ["200 OK", "201 Created", "204 No Content"],
  correct_option_index: 1,
  explanation: "201 signals a new resource was created.",
};
const Q2 = {
  question_text: "Quiz window end is…",
  options: ["inclusive", "exclusive"],
  correct_option_index: 1,
  explanation: "starts_at <= now < ends_at",
};

function answerAll(qs: PublicQuestion[], pick: (q: PublicQuestion) => number) {
  return qs.map((q) => ({ question_id: q.question_id, selected_option_index: pick(q) }));
}
const correctFor = (q: PublicQuestion) =>
  q.question_text.startsWith("Which HTTP") ? 1 : q.question_text.startsWith("Quiz window") ? 1 : 0;

const PASSWORD = "sphinx-check-123";

function buildSteps(): Step[] {
  const stamp = Date.now().toString(36);
  const email = (who: string) => `${who}.${stamp}@sphinx-check.dev`;

  return [
    // ---------------- health / auth ----------------
    { group: "Health", name: "Service is live", route: "GET /health/live", run: async (c) => {
      const h = await c.anon.health();
      assert(h.status === "ok", "status != ok");
      return JSON.stringify(h);
    } },
    { group: "Auth", name: "Register admin, member, outsider", route: "POST /api/v1/auth/register", run: async (c) => {
      for (const who of ["admin", "member", "outsider"]) {
        const u = await c.anon.register(`Check ${who}`, email(who), PASSWORD);
        c.ids[`${who}User`] = u.id;
      }
      return "3 users created";
    } },
    { group: "Auth", name: "Duplicate email rejected", route: "POST /api/v1/auth/register", run: (c) =>
      expectError(c.anon.register("Dup", email("admin"), PASSWORD), [409]) },
    { group: "Auth", name: "Wrong password rejected", route: "POST /api/v1/auth/login", run: (c) =>
      expectError(c.anon.login(email("admin"), "not-the-password"), [401]) },
    { group: "Auth", name: "Log in all three", route: "POST /api/v1/auth/login", run: async (c) => {
      for (const who of ["admin", "member", "outsider"] as const) {
        const r = await c.anon.login(email(who), PASSWORD);
        assert(r.token_type === "Bearer" && r.token, "missing bearer token");
        c.tokens[who] = r.token;
      }
      return "3 bearer tokens";
    } },
    { group: "Auth", name: "Current user", route: "GET /api/v1/auth/me", run: async (c) => {
      const me = await c.admin.me();
      assert(me.id === c.ids.adminUser, "me.id mismatch");
      return me.email;
    } },
    { group: "Auth", name: "No token → 401", route: "GET /api/v1/teams", run: (c) => expectError(c.anon.listTeams(), [401]) },

    // ---------------- teams ----------------
    { group: "Teams", name: "Admin creates team", route: "POST /api/v1/teams", run: async (c) => {
      const t = await c.admin.createTeam(`Check team ${stamp}`);
      assert(t.role === "admin", "creator should be admin");
      c.ids.team = t.id;
      return `${t.name} (${t.role})`;
    } },
    { group: "Teams", name: "Team appears in admin's list", route: "GET /api/v1/teams", run: async (c) => {
      const ts = await c.admin.listTeams();
      assert(ts.some((t) => t.id === c.ids.team), "team missing");
      return `${ts.length} team(s)`;
    } },
    { group: "Teams", name: "Admin adds member", route: "POST /api/v1/teams/{id}/members", run: async (c) => {
      const m = await c.admin.addMember(c.ids.team, c.ids.memberUser);
      assert(m.role === "member", "role should be member");
      return `added as ${m.role}`;
    } },
    { group: "Teams", name: "Adding same member twice → 409", route: "POST /api/v1/teams/{id}/members", run: (c) =>
      expectError(c.admin.addMember(c.ids.team, c.ids.memberUser), [409]) },
    { group: "Teams", name: "Member cannot add members → 403", route: "POST /api/v1/teams/{id}/members", run: (c) =>
      expectError(c.member.addMember(c.ids.team, c.ids.outsiderUser), [403]) },
    { group: "Teams", name: "Members list", route: "GET /api/v1/teams/{id}/members", run: async (c) => {
      const ms = await c.member.listMembers(c.ids.team);
      assert(ms.length === 2, `expected 2 members, got ${ms.length}`);
      return ms.map((m) => `${m.name}:${m.role}`).join(", ");
    } },
    { group: "Teams", name: "Outsider cannot list members", route: "GET /api/v1/teams/{id}/members", run: (c) =>
      expectError(c.outsider.listMembers(c.ids.team), [403, 404]) },

    // ---------------- quiz management ----------------
    { group: "Quiz admin", name: "Member cannot create quiz → 403", route: "POST /api/v1/teams/{id}/quizzes", run: (c) =>
      expectError(c.member.createQuiz(c.ids.team, "nope", null, 1), [403]) },
    { group: "Quiz admin", name: "Invalid max_attempts rejected", route: "POST /api/v1/teams/{id}/quizzes", run: (c) =>
      expectError(c.admin.createQuiz(c.ids.team, "bad", null, 3 as 1), [400, 422]) },
    { group: "Quiz admin", name: "Admin creates draft (2 attempts)", route: "POST /api/v1/teams/{id}/quizzes", run: async (c) => {
      const q = await c.admin.createQuiz(c.ids.team, `Check quiz ${stamp}`, "automated", 2);
      assert(q.status === "draft", `status ${q.status}`);
      c.ids.quiz = q.id;
      return `quiz ${q.id.slice(0, 8)} ${q.status}`;
    } },
    { group: "Quiz admin", name: "Validate endpoint rejects bad question", route: "POST /questions/validate", run: async (c) => {
      try {
        await c.anon.validateQuestion({ question_text: "x", options: ["only one"], correct_option_index: 0 });
      } catch (e) {
        if (e instanceof ApiError && e.status === 422) return `422: ${e.message}`;
        throw e;
      }
      throw new CheckFailed("expected 422");
    } },
    { group: "Quiz admin", name: "Add two draft questions", route: "POST /api/v1/teams/{t}/quizzes/{q}/questions", run: async (c) => {
      const a = await c.admin.addQuestion(c.ids.team, c.ids.quiz, Q1);
      const b = await c.admin.addQuestion(c.ids.team, c.ids.quiz, Q2);
      c.ids.q1 = a.stable_question_id;
      return `positions ${a.position}, ${b.position}`;
    } },
    { group: "Quiz admin", name: "Draft edit (no revision)", route: "PUT /api/v1/teams/{t}/quizzes/{q}/questions/{id}", run: async (c) => {
      const r = await c.admin.editQuestion(c.ids.team, c.ids.quiz, c.ids.q1, Q1);
      assert(r.revision_no === undefined, "draft edit should not create a revision");
      return "edited in place";
    } },
    { group: "Quiz admin", name: "Member cannot publish → 403", route: "POST /api/v1/quizzes/{id}/publish", run: (c) =>
      expectError(c.member.publishQuiz(c.ids.quiz, null, 15), [403]) },
    { group: "Quiz admin", name: "Publish start in the past → 422", route: "POST /api/v1/quizzes/{id}/publish", run: (c) =>
      expectError(c.admin.publishQuiz(c.ids.quiz, new Date(Date.now() - 3600_000).toISOString(), 15), [422]) },
    { group: "Quiz admin", name: "Publish now for 15 minutes", route: "POST /api/v1/quizzes/{id}/publish", run: async (c) => {
      const p = await c.admin.publishQuiz(c.ids.quiz, null, 15);
      assert(p.revision_no === 1, `revision ${p.revision_no}`);
      assert(p.eligible_users === 2, `eligible ${p.eligible_users} (expected admin + member)`);
      const mins = (Date.parse(p.ends_at) - Date.parse(p.starts_at)) / 60000;
      assert(Math.abs(mins - 15) < 0.01, `window ${mins} min`);
      c.ids.rev1 = p.quiz_revision_id;
      return `r1, ${p.eligible_users} eligible, ${p.status}`;
    } },
    { group: "Quiz admin", name: "Cannot add draft question after publish", route: "POST /api/v1/teams/{t}/quizzes/{q}/questions", run: (c) =>
      expectError(c.admin.addQuestion(c.ids.team, c.ids.quiz, Q2), [409, 422]) },

    // ---------------- participation ----------------
    { group: "Participation", name: "Member sees quiz as available", route: "GET /api/v1/teams/{id}/quizzes/available", run: async (c) => {
      const qs = await c.member.availableQuizzes(c.ids.team);
      assert(qs.some((q) => q.id === c.ids.quiz), "quiz not listed");
      return `${qs.length} available`;
    } },
    { group: "Participation", name: "Outsider sees nothing", route: "GET /api/v1/teams/{id}/quizzes/available", run: async (c) => {
      try {
        const qs = await c.outsider.availableQuizzes(c.ids.team);
        assert(!qs.some((q) => q.id === c.ids.quiz), "outsider can see quiz");
        return "empty list";
      } catch (e) {
        if (e instanceof ApiError && [403, 404].includes(e.status)) return `rejected → ${e.status}`;
        throw e;
      }
    } },
    { group: "Participation", name: "Outsider cannot start → 403/404", route: "POST /api/v1/quizzes/{id}/attempt-sessions", run: (c) =>
      expectError(c.outsider.startSession(c.ids.quiz), [403, 404]) },
    { group: "Participation", name: "Member starts session (no answer key)", route: "POST /api/v1/quizzes/{id}/attempt-sessions", run: async (c) => {
      const s = await c.member.startSession(c.ids.quiz);
      assertNoAnswerKey(s, "start-session response");
      assert(s.quiz_revision_id === c.ids.rev1, "session not pinned to r1");
      assert(s.questions.length === 2, `${s.questions.length} questions`);
      c.session1 = s;
      return `attempt ${s.attempt_number}/${s.max_attempts}, deadline ${new Date(s.deadline).toLocaleTimeString()}`;
    } },
    { group: "Participation", name: "Starting again resumes same session", route: "POST /api/v1/quizzes/{id}/attempt-sessions", run: async (c) => {
      const s = await c.member.startSession(c.ids.quiz);
      assert(s.session_id === c.session1!.session_id, "a second active session was created");
      return "same session_id";
    } },
    { group: "Participation", name: "Session questions (owner, no key)", route: "GET /api/v1/attempt-sessions/{id}/questions", run: async (c) => {
      const qs = await c.member.sessionQuestions(c.session1!.session_id);
      assertNoAnswerKey(qs, "session questions");
      return `${qs.length} questions`;
    } },
    { group: "Participation", name: "Other users cannot read session", route: "GET /api/v1/attempt-sessions/{id}/questions", run: (c) =>
      expectError(c.admin.sessionQuestions(c.session1!.session_id), [403, 404]) },
    { group: "Participation", name: "Incomplete answers → 422", route: "POST /api/v1/attempt-sessions/{id}/submit", run: (c) =>
      expectError(
        c.member.submit(c.session1!.session_id, answerAll(c.session1!.questions.slice(0, 1), () => 0)),
        [422],
        "INVALID_ANSWER_SET",
      ) },
    { group: "Participation", name: "Out-of-range option → 422", route: "POST /api/v1/attempt-sessions/{id}/submit", run: (c) =>
      expectError(c.member.submit(c.session1!.session_id, answerAll(c.session1!.questions, () => 9)), [422]) },
    { group: "Participation", name: "Submit attempt 1 (1 of 2 right)", route: "POST /api/v1/attempt-sessions/{id}/submit", run: async (c) => {
      const s = c.session1!;
      // Q1 right, Q2 wrong
      const ans = answerAll(s.questions, (q) => (q.question_text.startsWith("Which HTTP") ? 1 : 0));
      const r = await c.member.submit(s.session_id, ans);
      assert(r.score === 1 && r.total_questions === 2, `score ${r.score}/${r.total_questions}`);
      assert(r.attempt_number === 1 && r.remaining_attempts === 1, `attempt ${r.attempt_number}, remaining ${r.remaining_attempts}`);
      c.ids.attempt1 = r.attempt_id;
      return `${r.score}/${r.total_questions} (${r.percentage}%), ${r.remaining_attempts} left`;
    } },
    { group: "Participation", name: "Identical retry is idempotent", route: "POST /api/v1/attempt-sessions/{id}/submit", run: async (c) => {
      const s = c.session1!;
      const ans = answerAll(s.questions, (q) => (q.question_text.startsWith("Which HTTP") ? 1 : 0)).reverse();
      const r = await c.member.submit(s.session_id, ans);
      assert(r.idempotent_replay === true, "idempotent_replay not true");
      assert(r.attempt_id === c.ids.attempt1, "different attempt id");
      return "replayed, same attempt";
    } },
    { group: "Participation", name: "Changed retry → 409", route: "POST /api/v1/attempt-sessions/{id}/submit", run: (c) =>
      expectError(c.member.submit(c.session1!.session_id, answerAll(c.session1!.questions, correctFor)), [409], "SESSION_ALREADY_SUBMITTED") },

    // ---------------- review / results ----------------
    { group: "Review", name: "Owner sees answers + explanations", route: "GET /api/v1/attempts/{id}/review", run: async (c) => {
      const r = await c.member.review(c.ids.attempt1);
      const q1 = r.questions.find((q) => q.question_text === Q1.question_text);
      assert(q1 && q1.correct_option_index === 1 && q1.is_correct, "Q1 review wrong");
      assert(q1!.explanation === Q1.explanation, "explanation missing");
      c.review1 = r;
      return `${r.score}/${r.total_questions}, explanations present`;
    } },
    { group: "Review", name: "Team admin can review", route: "GET /api/v1/attempts/{id}/review", run: async (c) => {
      const r = await c.admin.review(c.ids.attempt1);
      return `${r.questions.length} questions`;
    } },
    { group: "Review", name: "Outsider cannot review → 403/404", route: "GET /api/v1/attempts/{id}/review", run: (c) =>
      expectError(c.outsider.review(c.ids.attempt1), [403, 404]) },
    { group: "Review", name: "My attempts", route: "GET /api/v1/quizzes/{id}/my-attempts", run: async (c) => {
      const a = await c.member.myAttempts(c.ids.quiz);
      assert(a.length === 1, `${a.length} attempts`);
      return `${a.length} attempt`;
    } },
    { group: "Review", name: "My results + rank", route: "GET /api/v1/quizzes/{id}/my-results", run: async (c) => {
      const r = await c.member.myResults(c.ids.quiz);
      assert(r.rank === 1, `rank ${r.rank}`);
      return `best ${r.best_percentage}% rank #${r.rank} r${r.revision_number}${r.revision_results ? " (+revision_results)" : ""}`;
    } },

    // ---------------- revisions ----------------
    { group: "Revisions", name: "Edit after submit creates revision 2", route: "PUT /api/v1/teams/{t}/quizzes/{q}/questions/{id}", run: async (c) => {
      const r = await c.admin.editQuestion(
        c.ids.team, c.ids.quiz, c.ids.q1,
        { ...Q1, question_text: "Which HTTP status means Created? (edited)" },
        "Automated check edit",
      );
      assert(r.revision_no === 2, `revision_no ${r.revision_no}`);
      c.ids.rev2 = r.quiz_revision_id!;
      return `r${r.revision_no}`;
    } },
    { group: "Revisions", name: "Old review unchanged (pinned to r1)", route: "GET /api/v1/attempts/{id}/review", run: async (c) => {
      const r = await c.member.review(c.ids.attempt1);
      assert(r.score === c.review1!.score, "score changed retroactively");
      assert(r.questions.some((q) => q.question_text === Q1.question_text), "old question text was rewritten");
      return "score and text intact";
    } },
    { group: "Revisions", name: "New session uses revision 2", route: "POST /api/v1/quizzes/{id}/attempt-sessions", run: async (c) => {
      const s = await c.member.startSession(c.ids.quiz);
      assert(s.quiz_revision_id === c.ids.rev2, "not pinned to r2");
      assert(s.attempt_number === 2, `attempt ${s.attempt_number}`);
      assert(s.questions.some((q) => q.question_text.endsWith("(edited)")), "edited text missing");
      c.session2 = s;
      return `attempt 2 on r2`;
    } },
    { group: "Revisions", name: "Submit attempt 2 (all right)", route: "POST /api/v1/attempt-sessions/{id}/submit", run: async (c) => {
      const r = await c.member.submit(c.session2!.session_id, answerAll(c.session2!.questions, correctFor));
      assert(r.score === 2 && r.remaining_attempts === 0, `score ${r.score}, remaining ${r.remaining_attempts}`);
      return `${r.score}/${r.total_questions}, 0 left`;
    } },
    { group: "Revisions", name: "Third attempt → 409", route: "POST /api/v1/quizzes/{id}/attempt-sessions", run: (c) =>
      expectError(c.member.startSession(c.ids.quiz), [409], "ATTEMPT_LIMIT_REACHED") },
    { group: "Revisions", name: "Exhausted quiz leaves available list", route: "GET /api/v1/teams/{id}/quizzes/available", run: async (c) => {
      const qs = await c.member.availableQuizzes(c.ids.team);
      assert(!qs.some((q) => q.id === c.ids.quiz), "still listed");
      return "not listed";
    } },

    // ---------------- analytics / close ----------------
    { group: "Analytics", name: "Member cannot see analytics → 403", route: "GET /api/v1/quizzes/{id}/analytics", run: (c) =>
      expectError(c.member.analytics(c.ids.quiz), [403]) },
    { group: "Analytics", name: "Admin analytics", route: "GET /api/v1/quizzes/{id}/analytics", run: async (c) => {
      const a = await c.admin.analytics(c.ids.quiz);
      assert(a.total_submissions === 2, `submissions ${a.total_submissions}`);
      assert(a.unique_participants === 1, `participants ${a.unique_participants}`);
      assert(a.eligible_members === 2, `eligible ${a.eligible_members}`);
      return `${a.total_submissions} subs, ${a.unique_participants} participant, ${a.participation_rate}% participation`;
    } },
    { group: "Close", name: "Member cannot close → 403", route: "POST /api/v1/quizzes/{id}/close", run: (c) =>
      expectError(c.member.closeQuiz(c.ids.quiz), [403]) },
    { group: "Close", name: "Admin closes early", route: "POST /api/v1/quizzes/{id}/close", run: async (c) => {
      const r = await c.admin.closeQuiz(c.ids.quiz);
      assert(r.status === "closed", `status ${r.status}`);
      return `closed at ${new Date(r.manually_closed_at).toLocaleTimeString()}`;
    } },
    { group: "Close", name: "Start after close → 409", route: "POST /api/v1/quizzes/{id}/attempt-sessions", run: (c) =>
      expectError(c.admin.startSession(c.ids.quiz), [409], "QUIZ_NOT_AVAILABLE") },
    { group: "Close", name: "Committed retry still readable after close", route: "POST /api/v1/attempt-sessions/{id}/submit", run: async (c) => {
      const s = c.session1!;
      const r = await c.member.submit(s.session_id, answerAll(s.questions, (q) => (q.question_text.startsWith("Which HTTP") ? 1 : 0)));
      assert(r.idempotent_replay, "not a replay");
      return "replayed after close";
    } },

    // ---------------- logout ----------------
    { group: "Auth", name: "Logout revokes token", route: "POST /api/v1/auth/logout", run: async (c) => {
      await c.outsider.logout();
      await expectError(c.outsider.me(), [401]);
      return "token rejected after logout";
    } },
  ];
}

/** Routes from sphinx_design.md §5 vs what `developer` actually serves. */
const COVERAGE: { route: string; status: "ok" | "differs" | "missing"; note?: string }[] = [
  { route: "POST /auth/register", status: "ok" },
  { route: "POST /auth/login", status: "ok" },
  { route: "GET /me", status: "differs", note: "served at /auth/me" },
  { route: "POST /auth/logout", status: "ok", note: "extra, not in design" },
  { route: "POST /teams · GET /teams", status: "ok" },
  { route: "POST /teams/{id}/members", status: "ok", note: "takes user_id only (no lookup by email)" },
  { route: "GET /teams/{id}/members", status: "ok", note: "extra, not in design" },
  { route: "POST /teams/{id}/quizzes", status: "ok", note: "window is set at publish, not create" },
  { route: "POST /quizzes/{id}/questions", status: "differs", note: "served at /teams/{t}/quizzes/{q}/questions" },
  { route: "PATCH /quizzes/{id}/questions/{qid}", status: "differs", note: "PUT /teams/{t}/quizzes/{q}/questions/{qid}" },
  { route: "POST /quizzes/{id}/publish", status: "ok" },
  { route: "POST /quizzes/{id}/close", status: "ok" },
  { route: "GET /quizzes/{id}/revisions", status: "missing", note: "UI keeps a local history" },
  { route: "GET /teams/{id}/quizzes", status: "missing", note: "only /quizzes/available exists; admin list kept locally" },
  { route: "GET /quizzes/{id}", status: "missing", note: "no way to reload a draft's questions" },
  { route: "POST /quizzes/{id}/attempt-sessions", status: "ok" },
  { route: "GET /attempt-sessions/{id}/questions", status: "ok" },
  { route: "POST /attempt-sessions/{id}/submit", status: "ok" },
  { route: "GET /attempts/{id}/review", status: "ok" },
  { route: "GET /quizzes/{id}/my-attempts", status: "ok", note: "extra, not in design" },
  { route: "GET /quizzes/{id}/my-results", status: "ok", note: "revision_results only on feat/insights" },
  { route: "GET /quizzes/{id}/analytics", status: "ok", note: "participants carry user_id only; UI joins with members" },
  { route: "GET /teams/{id}/analytics", status: "missing" },
  { route: "GET /teams/{id}/knowledge", status: "missing", note: "stretch goal" },
  { route: "GET /health/live", status: "ok" },
  { route: "GET /health/ready", status: "missing" },
];

export default function ApiCheckPage() {
  const [steps] = useState(buildSteps);
  const [results, setResults] = useState<{ status: Status; detail?: string; ms?: number }[]>(() =>
    steps.map(() => ({ status: "pending" })),
  );
  const [running, setRunning] = useState(false);
  const stopRef = useRef(false);

  async function runAll() {
    // Fresh users each run so the check is repeatable.
    const fresh = buildSteps();
    steps.splice(0, steps.length, ...fresh);
    const tokens: Ctx["tokens"] = { admin: null, member: null, outsider: null };
    const ctx: Ctx = {
      tokens,
      admin: createClient(() => tokens.admin),
      member: createClient(() => tokens.member),
      outsider: createClient(() => tokens.outsider),
      anon: createClient(() => null),
      ids: {},
    };
    setRunning(true);
    stopRef.current = false;
    const res = steps.map(() => ({ status: "pending" as Status }) as { status: Status; detail?: string; ms?: number });
    setResults([...res]);
    let broken = false;
    for (let i = 0; i < steps.length; i++) {
      if (stopRef.current || broken) {
        res[i] = { status: "skip", detail: broken ? "skipped: an earlier setup step failed" : "stopped" };
        setResults([...res]);
        continue;
      }
      res[i] = { status: "running" };
      setResults([...res]);
      const t0 = performance.now();
      try {
        const detail = await steps[i].run(ctx);
        res[i] = { status: "pass", detail, ms: performance.now() - t0 };
      } catch (e) {
        res[i] = { status: "fail", detail: errorText(e), ms: performance.now() - t0 };
        // Steps that create state the rest depends on: stop the chain if they fail.
        if (/Register|Log in|creates team|creates draft|Add two|Publish now|starts session|Submit attempt 1/.test(steps[i].name)) {
          broken = true;
        }
        if (e instanceof ApiError && e.status === 0) broken = true;
      }
      setResults([...res]);
    }
    setRunning(false);
  }

  const pass = results.filter((r) => r.status === "pass").length;
  const fail = results.filter((r) => r.status === "fail").length;
  let lastGroup = "";

  return (
    <>
      <h1>API connection check</h1>
      <p className="muted">
        Runs the full Sphinx flow against the live API with three fresh users (admin, member, outsider), covering every
        route on <code>developer</code> and the negative cases from the roadmap gates. It writes real data, so point it
        at a dev database.
      </p>
      <div className="row">
        <button onClick={() => void runAll()} disabled={running}>
          {running ? "Running…" : "Run all checks"}
        </button>
        {running && (
          <button className="ghost" onClick={() => (stopRef.current = true)}>
            Stop
          </button>
        )}
        <span>
          <Badge kind="pass">{pass} passed</Badge> <Badge kind="fail">{fail} failed</Badge>{" "}
          <span className="muted small">of {steps.length}</span>
        </span>
      </div>

      <Card>
        <table className="checks">
          <tbody>
            {steps.map((s, i) => {
              const r = results[i];
              const header = s.group !== lastGroup;
              lastGroup = s.group;
              return [
                header && (
                  <tr key={`g${i}`} className="group">
                    <td colSpan={4}>{s.group}</td>
                  </tr>
                ),
                <tr key={i} className={r.status}>
                  <td className="st">
                    {{ pending: "·", running: "⏳", pass: "✔", fail: "✘", skip: "–" }[r.status]}
                  </td>
                  <td>{s.name}</td>
                  <td className="mono muted small">{s.route}</td>
                  <td className="small">
                    {r.detail}
                    {r.ms !== undefined && <span className="muted"> · {r.ms.toFixed(0)}ms</span>}
                  </td>
                </tr>,
              ];
            })}
          </tbody>
        </table>
      </Card>

      <Card title="Design contract coverage (sphinx_design.md §5 vs developer)">
        <table>
          <thead>
            <tr><th>Design route (/api/v1)</th><th>Status</th><th>Note</th></tr>
          </thead>
          <tbody>
            {COVERAGE.map((c) => (
              <tr key={c.route}>
                <td className="mono small">{c.route}</td>
                <td><Badge kind={c.status === "ok" ? "pass" : c.status === "missing" ? "fail" : "warn"}>{c.status}</Badge></td>
                <td className="small muted">{c.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}
