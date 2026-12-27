/**
 * The backend has no GET routes for an admin's quizzes or their questions yet
 * (design.md lists GET /teams/{id}/quizzes, GET /quizzes/{id} and
 * GET /quizzes/{id}/revisions but they are not implemented on `developer`).
 * Until they exist, the admin UI remembers what it created in localStorage,
 * using only the IDs the API returned. Remove this file once those routes land.
 */
import type { QuestionInput } from "./types";

export interface LocalQuestion extends QuestionInput {
  stable_question_id: string;
  position: number;
}

export interface LocalRevision {
  revision_no: number;
  quiz_revision_id: string;
  reason: string;
  at: string;
}

export interface LocalQuiz {
  id: string;
  team_id: string;
  title: string;
  description: string | null;
  max_attempts: 1 | 2;
  status: string;
  starts_at?: string;
  ends_at?: string;
  eligible_users?: number;
  manually_closed_at?: string;
  questions: LocalQuestion[];
  revisions: LocalRevision[];
  created_by: string;
}

const KEY = "sphinx.adminQuizzes";

function all(): LocalQuiz[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as LocalQuiz[];
  } catch {
    return [];
  }
}

function save(list: LocalQuiz[]) {
  localStorage.setItem(KEY, JSON.stringify(list));
}

export const localQuizzes = {
  forTeam: (teamId: string, userId: string) =>
    all().filter((q) => q.team_id === teamId && q.created_by === userId),
  get: (id: string) => all().find((q) => q.id === id) ?? null,
  upsert(q: LocalQuiz) {
    const list = all().filter((x) => x.id !== q.id);
    list.push(q);
    save(list);
  },
  remove(id: string) {
    save(all().filter((q) => q.id !== id));
  },
};
