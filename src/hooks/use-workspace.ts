"use client";

import { useEffect, useReducer, useState } from "react";
import { createBatch, DEFAULT_CONFIG, randomSeed } from "@/lib/exam/batch";
import type { SavedExam } from "@/lib/exam/cloud";
import { blankQuestion, chosenQuestions, problemsOf, toSnapshot } from "@/lib/exam/draft";
import { cleanImages } from "@/lib/exam/images";
import type { Batch, DraftQuestion, ExamDraft, QuestionPick, ShuffleConfig } from "@/lib/exam/types";
import { ShuffleError } from "@/lib/shuffle";

export type Step = 1 | 2 | 3;

// Liên hệ giữa đề đang làm và bản đã lưu trên tài khoản.
export interface SavedState {
  examId: string;
  // null là chưa lưu lên tài khoản lần nào.
  updatedAt: string | null;
  // Có thay đổi chưa lưu lên tài khoản.
  dirty: boolean;
}

export interface Workspace {
  step: Step;
  draft: ExamDraft | null;
  config: ShuffleConfig;
  batch: Batch | null;
  shuffleError: string | null;
  saved: SavedState;
}

export type Action =
  | { type: "restore"; workspace: Workspace }
  | { type: "go"; step: Step }
  | { type: "load"; draft: ExamDraft }
  | { type: "open"; examId: string; exam: SavedExam }
  // from là examId lúc bấm lưu, draft và batch là nội dung đã gửi đi.
  | { type: "saved"; from: string; examId: string; updatedAt: string; draft: ExamDraft; batch: Batch | null }
  | { type: "details"; patch: Partial<Pick<ExamDraft, "title" | "school" | "durationMinutes">> }
  | { type: "dismissNotes" }
  | { type: "question"; id: string; update: (question: DraftQuestion) => DraftQuestion }
  | { type: "questions"; questions: DraftQuestion[] }
  | { type: "draft"; update: (draft: ExamDraft) => ExamDraft }
  | { type: "pick"; pick: QuestionPick | null }
  | { type: "add" }
  | { type: "remove"; id: string }
  | { type: "insert"; question: DraftQuestion; index: number }
  | { type: "config"; patch: Partial<ShuffleConfig> }
  | { type: "reshuffle"; seed: string };

const newSaved = (): SavedState => ({ examId: crypto.randomUUID(), updatedAt: null, dirty: true });

const initial: Workspace = {
  step: 1,
  draft: null,
  config: { ...DEFAULT_CONFIG, seed: "" },
  batch: null,
  shuffleError: null,
  saved: { examId: "", updatedAt: null, dirty: true },
};

function shuffle(state: Workspace, config: ShuffleConfig, snapshot: Batch["snapshot"]): Workspace {
  try {
    return { ...state, config, batch: createBatch(snapshot, config), shuffleError: null };
  } catch (error) {
    if (!(error instanceof ShuffleError)) throw error;
    return { ...state, config, shuffleError: error.message };
  }
}

function isReady(draft: ExamDraft): boolean {
  const questions = chosenQuestions(draft);
  return questions.length > 0 && questions.every((q) => problemsOf(q).length === 0);
}

function withQuestions(
  state: Workspace,
  update: (questions: DraftQuestion[]) => DraftQuestion[],
): Workspace {
  if (!state.draft) return state;
  return { ...state, draft: { ...state.draft, questions: update(state.draft.questions) } };
}

export function reducer(state: Workspace, action: Action): Workspace {
  const next = update(state, action);
  const edited =
    next.saved === state.saved && (next.draft !== state.draft || next.batch !== state.batch) && !next.saved.dirty;
  return edited ? { ...next, saved: { ...next.saved, dirty: true } } : next;
}

function update(state: Workspace, action: Action): Workspace {
  switch (action.type) {
    case "restore":
      return action.workspace;
    case "go": {
      if (action.step !== 1 && !state.draft) return state;
      const next = { ...state, step: action.step };
      // Lần đầu mở bước 3 thì trộn luôn. Những lần sau giữ nguyên bộ mã đã có.
      if (action.step === 3 && !state.batch && isReady(state.draft!)) {
        return shuffle(next, state.config, toSnapshot(state.draft!));
      }
      return next;
    }
    case "load":
      return {
        ...state,
        step: 2,
        // Tên trường thường giống nhau giữa các đề nên giữ lại.
        draft: { ...action.draft, school: action.draft.school || (state.draft?.school ?? "") },
        config: { ...state.config, seed: randomSeed() },
        batch: null,
        shuffleError: null,
        saved: newSaved(),
      };
    case "open": {
      const { draft, batch, updatedAt } = action.exam;
      return {
        ...state,
        step: 2,
        draft: withDefaults(draft),
        config: batch?.config ?? { ...state.config, seed: randomSeed() },
        batch,
        shuffleError: null,
        saved: { examId: action.examId, updatedAt, dirty: false },
      };
    }
    case "saved": {
      // Trong lúc lưu, giáo viên có thể đã chuyển sang đề khác hoặc sửa tiếp.
      if (state.saved.examId !== action.from) return state;
      const dirty = state.draft !== action.draft || state.batch !== action.batch;
      return { ...state, saved: { examId: action.examId, updatedAt: action.updatedAt, dirty } };
    }
    case "details":
      return state.draft ? { ...state, draft: { ...state.draft, ...action.patch } } : state;
    case "dismissNotes":
      return state.draft ? { ...state, draft: { ...state.draft, notes: [] } } : state;
    case "question":
      return withQuestions(state, (all) =>
        all.map((q) => (q.id === action.id ? action.update(q) : q)),
      );
    case "questions":
      return withQuestions(state, () => action.questions);
    case "draft":
      return state.draft ? { ...state, draft: action.update(state.draft) } : state;
    case "pick": {
      if (!state.draft) return state;
      const draft = { ...state.draft, pick: action.pick };
      const next = { ...state, draft, batch: null, shuffleError: null };
      // Đổi câu ngay ở bước 3 thì trộn luôn để thấy đề mới.
      return state.step === 3 && isReady(draft) ? shuffle(next, state.config, toSnapshot(draft)) : next;
    }
    case "add":
      return withQuestions(state, (all) => [...all, blankQuestion(all)]);
    case "remove":
      return withQuestions(state, (all) => all.filter((q) => q.id !== action.id));
    case "insert":
      return withQuestions(state, (all) => [
        ...all.slice(0, action.index),
        action.question,
        ...all.slice(action.index),
      ]);
    case "config": {
      const config = { ...state.config, ...action.patch };
      if (!state.batch && !(state.draft && isReady(state.draft))) return { ...state, config };
      // Đổi cấu hình thì trộn lại từ bản chụp cũ. Câu vừa sửa chỉ được dùng khi bấm trộn lại.
      const snapshot = state.batch?.snapshot ?? toSnapshot(state.draft ?? { questions: [], groups: [], pick: null });
      return shuffle(state, config, snapshot);
    }
    case "reshuffle":
      if (!state.draft || !isReady(state.draft)) return state;
      return shuffle(state, { ...state.config, seed: action.seed }, toSnapshot(state.draft));
  }
}

const STORAGE_KEY = "tron-de/workspace";
// Tăng lên khi đổi cấu trúc Workspace, để không đọc nhầm dữ liệu cũ.
const STORAGE_VERSION = 1;

// Đề lưu bằng bản cũ thì chưa có đoạn dùng chung, chương và phần rút câu.
const withDefaults = (draft: ExamDraft): ExamDraft => ({
  ...draft,
  groups: draft.groups ?? [],
  pick: draft.pick ?? null,
  questions: draft.questions.map((q) => ({ ...q, groupId: q.groupId ?? null, chapter: q.chapter ?? null })),
});

function readSaved(): Workspace | null {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (saved?.version !== STORAGE_VERSION) return null;
    return {
      ...saved.workspace,
      draft: saved.workspace.draft && withDefaults(saved.workspace.draft),
      // Đề lưu trước khi có tài khoản thì chưa có saved.
      saved: saved.workspace.saved ?? newSaved(),
    };
  } catch {
    return null;
  }
}

// Trả về false khi trình duyệt chặn hoặc hết chỗ lưu.
function save(workspace: Workspace): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION, workspace }));
    return true;
  } catch {
    return false;
  }
}

export function useWorkspace() {
  const [state, dispatch] = useReducer(reducer, initial);
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState(true);

  // Đọc sau khi trang đã hiện, vì máy chủ không có localStorage.
  useEffect(() => {
    const workspace = readSaved();
    if (workspace) dispatch({ type: "restore", workspace });
    setLoaded(true);
    void cleanImages();
  }, []);

  useEffect(() => {
    if (!loaded || !state.draft) return;
    const timer = setTimeout(() => setSaved(save(state)), 400);
    // Đóng trang ngay sau khi gõ thì vẫn phải kịp lưu.
    const flush = () => void save(state);
    window.addEventListener("pagehide", flush);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pagehide", flush);
    };
  }, [state, loaded]);

  return { state, dispatch, loaded, saved };
}
