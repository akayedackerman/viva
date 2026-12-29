import { refused } from "./trial";
import type {
  OwnAiSetting,
  Service,
  Books, Card, Difficulty, Interviews, Job, Marked, MarkedPaper, Opened, PaperResult, PaperSkill, Phase, Prefs, Profile, Recording, Report, Result, Setting, Status,
  SetDone, SetMode, SoundChoice, SoundSet, SoundsPage, Summary, TakeResult, TextMark, Variety, Waiting,
} from "../types";

/** The server's short name for what went wrong, such as "wrong_sign_in", or "offline". */
export class ApiError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

async function send(path: string, method = "GET", body?: unknown, more: RequestInit = {}): Promise<Response> {
  let reply: Response;
  try {
    reply = await fetch(path, {
      method,
      ...(body === undefined ? {} : body instanceof Blob ? { body } : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
      ...more,
    });
  } catch {
    throw new ApiError("offline");
  }
  if (reply.ok) return reply;
  const detail = await reply.json().then((r: { detail?: unknown }) => r.detail, () => null);
  if (detail === "trial_over" || detail === "profile_needed") refused(detail);
  throw new ApiError(typeof detail === "string" ? detail : `${reply.status}`);
}
const json = async <T>(path: string, method = "GET", body?: unknown): Promise<T> => (await send(path, method, body)).json() as Promise<T>;
const nothing = async (path: string, method: string, body?: unknown, more?: RequestInit): Promise<void> => void (await send(path, method, body, more));
const sound = async (path: string, body?: unknown): Promise<ArrayBuffer> => (await send(path, body ? "POST" : "GET", body)).arrayBuffer();
const id = encodeURIComponent;

export interface Me {
  profile: Profile | null;
  phone_codes: boolean;
  /** A visitor's tests of today, with the seconds left in each. */
  trials: Record<string, number>;
}
export interface Work {
  answers?: Record<string, string>;
  flags?: number[];
  notes?: TextMark[];
  at?: number;
  left?: number;
  phase?: Phase;
}

export const api = {
  status: () => json<Status>("/api/status"),

  // speaking
  history: () => json<Result[]>("/api/history"),
  report: (report: string) => json<Report>(`/api/reports/${id(report)}`),
  sample: (variety: Variety) => json<Report>(`/api/sample-report?variety=${variety}`),
  clearHistory: () => nothing("/api/history", "DELETE"),
  say: (text: string, variety: Variety) => sound("/api/say", { text, variety }),
  spoken: async (pcm: Blob) => (await json<{ text: string }>("/api/listening/answer-audio", "POST", pcm)).text,

  // recordings that come with the app
  recordings: (variety: Variety) => json<Recording[]>(`/api/listening?variety=${variety}`),
  line: (recording: string, number: number, variety: Variety) => sound(`/api/listening/${id(recording)}/lines/${number}?variety=${variety}`),
  tryRecording: (recording: string) => json<{ trial: number | null }>(`/api/listening/${id(recording)}/try`, "POST"),
  submit: (recording: string, variety: Variety, answers: string[]) => json<Marked>(`/api/listening/${id(recording)}/submit`, "POST", { variety, answers }),

  // profiles
  me: () => json<Me>("/api/me"),
  signUp: (body: { username: string; password: string; email?: string; phone?: string; code?: string; keep_guest_work: boolean }) =>
    json<Profile & { recovery: string }>("/api/auth/sign-up", "POST", body),
  signIn: (body: { who: string; password?: string; code?: string; take?: string }) => json<Profile>("/api/auth/sign-in", "POST", body),
  code: (phone: string) => nothing("/api/auth/code", "POST", { phone }),
  reset: (body: { username: string; code: string; password: string }) => json<Profile & { recovery: string }>("/api/auth/reset", "POST", body),
  signOut: () => nothing("/api/auth/sign-out", "POST"),
  changePassword: (old: string, next: string) => json<Profile>("/api/me/password", "POST", { old, new: next }),
  recovery: async (password: string) => (await json<{ recovery: string }>("/api/me/recovery", "POST", { password })).recovery,
  deleteProfile: (password: string) => nothing("/api/me/delete", "POST", { password }),

  // progress
  progress: () => json<Summary>("/api/progress"),
  prefs: (change: Partial<Prefs>) => json<Prefs>("/api/prefs", "PATCH", change),
  beat: (activity: string) => json<{ today_minutes: number }>("/api/beat", "POST", { activity }),

  // notebook
  cards: () => json<Card[]>("/api/notebook"),
  addCard: (card: Pick<Card, "kind" | "front" | "back"> & { note?: string; source?: string }) => json<{ id: string }>("/api/notebook", "POST", card),
  answerCard: (card: string, knew: boolean) => json<{ moved: boolean }>(`/api/notebook/${id(card)}`, "POST", { knew }),
  removeCard: (card: string) => nothing(`/api/notebook/${id(card)}`, "DELETE"),
  word: (word: string, sentence: string) => json<{ meaning: string; zh: string; example: string }>("/api/word", "POST", { word, sentence }),

  // papers
  books: () => json<Books>("/api/mock"),
  startMock: (book: number, test: number, skill: PaperSkill, shuffle: boolean) => json<Opened>("/api/mock/start", "POST", { book, test, skill, shuffle }),
  waiting: () => json<Waiting[]>("/api/attempts"),
  attempt: (key: string) => json<Opened>(`/api/attempts/${id(key)}`),
  /** Starts a visitor's free minute, or goes on with it. */
  tryPaper: (key: string) => json<Opened>(`/api/attempts/${id(key)}/try`, "POST"),
  /** `last` lets it finish even if the window is closing. */
  keep: (key: string, work: Work, last = false) => nothing(`/api/attempts/${id(key)}`, "PUT", work, last ? { keepalive: true } : {}),
  drop: (key: string) => nothing(`/api/attempts/${id(key)}`, "DELETE"),
  handIn: async (key: string, variety: Variety) => (await json<{ job: string }>(`/api/attempts/${id(key)}/hand-in?variety=${variety}`, "POST")).job,
  papers: () => json<PaperResult[]>("/api/papers"),
  paper: (paper: string) => json<MarkedPaper>(`/api/papers/${id(paper)}`),

  // exercises
  make: async (setting: Setting) => (await json<{ job: string }>("/api/practice/make", "POST", setting)).job,
  startExercise: (exercise: string, setting: Setting, minutes: number | null) => json<Opened>("/api/practice/start", "POST", { ...setting, exercise, minutes }),
  exerciseLine: (exercise: string, number: number, variety: Variety) => sound(`/api/practice/${id(exercise)}/lines/${number}?variety=${variety}`),
  job: <T>(job: string) => json<Job<T>>(`/api/jobs/${id(job)}`),
  cancel: (job: string) => nothing(`/api/jobs/${id(job)}`, "DELETE"),

  interviews: () => json<Interviews>("/api/interviews"),

  // pronunciation
  sounds: () => json<SoundsPage>("/api/pronunciation"),
  makeSet: (setting: { mode: SetMode; sound: string | null; difficulty: Difficulty; variety: Variety; count: number; text?: string }) => json<SoundSet>("/api/pronunciation/sets", "POST", setting),
  setSound: (set: string, n: number, slow: boolean) => sound(`/api/pronunciation/sets/${id(set)}/${n}/sound${slow ? "?slow=true" : ""}`),
  chooseIn: (set: string, n: number, choice: number) => json<SoundChoice>(`/api/pronunciation/sets/${id(set)}/${n}/choice`, "POST", { choice }),
  sayIn: (set: string, n: number, pcm: Blob) => json<TakeResult>(`/api/pronunciation/sets/${id(set)}/${n}/voice`, "POST", pcm),
  // the learner's own AI service
  ownAi: () => json<OwnAiSetting>("/api/own-ai"),
  ownModels: (service: Service, key: string) => json<{ models: string[]; best: string }>("/api/own-ai/models", "POST", { service, key }),
  testOwn: (service: Service, key: string, model: string) => json<{ seconds: number; meaning: string; zh: string }>("/api/own-ai/test", "POST", { service, key, model }),
  keepOwn: (service: Service, key: string, model: string, on: boolean) => nothing("/api/own-ai", "PUT", { service, key, model, on }),
  forgetOwn: () => nothing("/api/own-ai", "DELETE"),

  finishSet: (set: string) => json<SetDone>(`/api/pronunciation/sets/${id(set)}/finish`, "POST"),
};

export const socketUrl = (path: string) => `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}${path}`;
