// Mirrors the Rust DTOs on the `developer` branch.
// Source files are noted next to each group so drift is easy to spot.

// ---- src/auth.rs -------------------------------------------------------
export interface User {
  id: string;
  name: string;
  email: string;
}

export interface LoginResponse {
  token: string;
  token_type: "Bearer";
  expires_in: number;
  user: User;
}

// ---- src/teams.rs ------------------------------------------------------
export type Role = "admin" | "member";

export interface Team {
  id: string;
  name: string;
  role: Role;
}

export interface MemberAdded {
  team_id: string;
  user_id: string;
  role: Role;
}

export interface TeamMember {
  user_id: string;
  name: string;
  role: Role;
}

// ---- src/quiz_admin.rs -------------------------------------------------
export interface CreatedQuiz {
  id: string;
  status: string;
}

export interface QuestionInput {
  question_text: string;
  options: string[];
  correct_option_index: number;
  explanation?: string;
}

export interface AddedQuestion {
  stable_question_id: string;
  position: number;
}

export interface UpdatedQuestion {
  stable_question_id: string;
  position: number;
  quiz_revision_id?: string;
  revision_no?: number;
}

export interface PublishedQuiz {
  quiz_id: string;
  quiz_revision_id: string;
  revision_no: number;
  status: string;
  starts_at: string;
  ends_at: string;
  eligible_users: number;
}

export interface ClosedQuiz {
  quiz_id: string;
  status: string;
  manually_closed_at: string;
}

// ---- src/api/dto.rs (participation) -----------------------------------
export interface AvailableQuiz {
  id: string;
  team_id: string;
  title: string;
  starts_at: string;
  ends_at: string;
}

export interface PublicQuestion {
  question_id: string;
  position: number;
  question_text: string;
  options: string[];
}

export interface AttemptSession {
  session_id: string;
  quiz_id: string;
  quiz_revision_id: string;
  started_at: string;
  deadline: string;
  attempt_number: number;
  max_attempts: number;
  remaining_attempts: number;
  questions: PublicQuestion[];
}

export interface AnswerInput {
  question_id: string;
  selected_option_index: number;
}

export interface SubmitResult {
  attempt_id: string;
  quiz_id: string;
  attempt_number: number;
  max_attempts: number;
  remaining_attempts: number;
  score: number;
  total_questions: number;
  percentage: number;
  submitted_at: string;
  idempotent_replay: boolean;
}

export interface MyAttempt {
  attempt_id: string;
  quiz_id: string;
  attempt_number: number;
  score: number;
  total_questions: number;
  percentage: number;
  submitted_at: string;
}

export interface QuestionReview {
  question_id: string;
  position: number;
  question_text: string;
  options: string[];
  selected_option_index: number;
  correct_option_index: number;
  is_correct: boolean;
  explanation: string;
}

export interface AttemptReview {
  attempt_id: string;
  quiz_id: string;
  score: number;
  total_questions: number;
  percentage: number;
  submitted_at: string;
  questions: QuestionReview[];
}

// `revision_results` only exists on feat/insights; optional so both branches work.
export interface RevisionResult {
  quiz_revision_id: string;
  quiz_revision_number: number;
  best_percentage: number;
  rank: number;
}

export interface MyResults {
  quiz_id: string;
  best_score: number | null;
  best_percentage: number | null;
  revision_number: number | null;
  rank: number | null;
  attempts: MyAttempt[];
  revision_results?: RevisionResult[];
}

export interface ParticipantAnalytics {
  user_id: string;
  revision_number: number;
  score: number;
  total_questions: number;
  percentage: number;
  rank: number;
}

export interface QuizAnalytics {
  quiz_id: string;
  eligible_members: number;
  unique_participants: number;
  total_submissions: number;
  participation_rate: number | null;
  average_score_percentage: number | null;
  participants: ParticipantAnalytics[];
}
