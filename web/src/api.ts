import type {
  AddedQuestion,
  AnswerInput,
  AttemptReview,
  AttemptSession,
  AvailableQuiz,
  ClosedQuiz,
  CreatedQuiz,
  LoginResponse,
  MemberAdded,
  MyAttempt,
  MyResults,
  PublicQuestion,
  PublishedQuiz,
  QuestionInput,
  QuizAnalytics,
  SubmitResult,
  Team,
  TeamMember,
  UpdatedQuestion,
  User,
} from "./types";

/**
 * The backend currently returns two error shapes:
 *  - auth / teams / session extractor:   {"error": "message"}
 *  - quiz admin / participation:         {"error": {"code", "message", "request_id"}}
 * ApiError normalises both.
 */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public requestId?: string,
  ) {
    super(message);
  }
}

export interface ApiCallRecord {
  method: string;
  path: string;
  status: number;
  ok: boolean;
  ms: number;
}

type Listener = (rec: ApiCallRecord) => void;
const listeners = new Set<Listener>();
export function onApiCall(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

async function request<T>(
  method: string,
  path: string,
  token: string | null,
  body?: unknown,
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  const started = performance.now();
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (e) {
    listeners.forEach((l) => l({ method, path, status: 0, ok: false, ms: performance.now() - started }));
    throw new ApiError(0, "NETWORK", "Cannot reach the API. Is `cargo run` up on 127.0.0.1:8000?");
  }
  const ms = performance.now() - started;
  listeners.forEach((l) => l({ method, path, status: res.status, ok: res.ok, ms }));

  const text = await res.text();
  let json: unknown = undefined;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
  }

  if (!res.ok) {
    const err = (json as { error?: unknown } | undefined)?.error;
    if (err && typeof err === "object") {
      const e = err as { code?: string; message?: string; request_id?: string };
      throw new ApiError(res.status, e.code ?? "ERROR", e.message ?? res.statusText, e.request_id);
    }
    if (typeof err === "string") throw new ApiError(res.status, statusCode(res.status), err);
    // Axum's default rejections (e.g. 404 route not found, 405) are plain text.
    throw new ApiError(
      res.status,
      statusCode(res.status),
      typeof json === "string" && json ? json : res.statusText || `HTTP ${res.status}`,
    );
  }
  return { status: res.status, data: json as T };
}

function statusCode(status: number): string {
  return (
    {
      400: "BAD_REQUEST",
      401: "UNAUTHENTICATED",
      403: "FORBIDDEN",
      404: "NOT_FOUND",
      405: "METHOD_NOT_ALLOWED",
      409: "CONFLICT",
      413: "PAYLOAD_TOO_LARGE",
      415: "UNSUPPORTED_MEDIA_TYPE",
      422: "VALIDATION_ERROR",
    } as Record<number, string>
  )[status] ?? `HTTP_${status}`;
}

/** Creates a client bound to one token. The connection checker uses two at once. */
export function createClient(getToken: () => string | null) {
  const t = getToken;
  const get = <T>(p: string) => request<T>("GET", p, t()).then((r) => r.data);
  const post = <T>(p: string, b?: unknown) => request<T>("POST", p, t(), b).then((r) => r.data);
  const put = <T>(p: string, b?: unknown) => request<T>("PUT", p, t(), b).then((r) => r.data);

  return {
    raw: request,

    // health
    health: () => request<{ status: string; service: string }>("GET", "/health/live", null).then((r) => r.data),

    // auth (src/auth.rs)
    register: (name: string, email: string, password: string) =>
      post<User>("/api/v1/auth/register", { name, email, password }),
    login: (email: string, password: string) =>
      post<LoginResponse>("/api/v1/auth/login", { email, password }),
    me: () => get<User>("/api/v1/auth/me"),
    logout: () => post<void>("/api/v1/auth/logout"),

    // teams (src/teams.rs)
    createTeam: (name: string) => post<Team>("/api/v1/teams", { name }),
    listTeams: () => get<Team[]>("/api/v1/teams"),
    addMember: (teamId: string, userId: string) =>
      post<MemberAdded>(`/api/v1/teams/${teamId}/members`, { user_id: userId }),
    listMembers: (teamId: string) => get<TeamMember[]>(`/api/v1/teams/${teamId}/members`),

    // quiz management (src/quiz_admin.rs)
    createQuiz: (teamId: string, title: string, description: string | null, maxAttempts: 1 | 2) =>
      post<CreatedQuiz>(`/api/v1/teams/${teamId}/quizzes`, {
        title,
        description,
        max_attempts: maxAttempts,
      }),
    addQuestion: (teamId: string, quizId: string, q: QuestionInput) =>
      post<AddedQuestion>(`/api/v1/teams/${teamId}/quizzes/${quizId}/questions`, q),
    editQuestion: (teamId: string, quizId: string, stableId: string, q: QuestionInput, changeReason?: string) =>
      put<UpdatedQuestion>(`/api/v1/teams/${teamId}/quizzes/${quizId}/questions/${stableId}`, {
        ...q,
        ...(changeReason ? { change_reason: changeReason } : {}),
      }),
    publishQuiz: (quizId: string, startsAt: string | null, durationMinutes: number | null) =>
      post<PublishedQuiz>(`/api/v1/quizzes/${quizId}/publish`, {
        starts_at: startsAt,
        duration_minutes: durationMinutes,
      }),
    closeQuiz: (quizId: string) => post<ClosedQuiz>(`/api/v1/quizzes/${quizId}/close`),
    validateQuestion: (q: QuestionInput) =>
      request<string>("POST", "/questions/validate", null, {
        question_text: q.question_text,
        options: q.options,
        correct_option_index: q.correct_option_index,
      }),

    // participation (src/api/routes.rs)
    availableQuizzes: (teamId: string) =>
      get<{ quizzes: AvailableQuiz[] }>(`/api/v1/teams/${teamId}/quizzes/available`).then((r) => r.quizzes),
    startSession: (quizId: string) => post<AttemptSession>(`/api/v1/quizzes/${quizId}/attempt-sessions`),
    sessionQuestions: (sessionId: string) =>
      get<PublicQuestion[]>(`/api/v1/attempt-sessions/${sessionId}/questions`),
    submit: (sessionId: string, answers: AnswerInput[]) =>
      post<SubmitResult>(`/api/v1/attempt-sessions/${sessionId}/submit`, { answers }),
    myAttempts: (quizId: string) =>
      get<{ attempts: MyAttempt[] }>(`/api/v1/quizzes/${quizId}/my-attempts`).then((r) => r.attempts),
    review: (attemptId: string) => get<AttemptReview>(`/api/v1/attempts/${attemptId}/review`),
    myResults: (quizId: string) => get<MyResults>(`/api/v1/quizzes/${quizId}/my-results`),
    analytics: (quizId: string) => get<QuizAnalytics>(`/api/v1/quizzes/${quizId}/analytics`),
  };
}

export type Client = ReturnType<typeof createClient>;

export function errorText(e: unknown): string {
  if (e instanceof ApiError) return `${e.status} ${e.code}: ${e.message}`;
  if (e instanceof Error) return e.message;
  return String(e);
}
