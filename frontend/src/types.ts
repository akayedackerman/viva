export type Lang = "en" | "zh";
export type Variety = "us" | "uk";
export type Mode = "full" | "part1" | "part2" | "part3" | "free";
export type Scenario = "interview" | "restaurant" | "meeting" | "chat";
export type Both = Record<Lang, string>;
export type CriterionName = "fluency" | "vocabulary" | "grammar";
export const CRITERIA: CriterionName[] = ["fluency", "vocabulary", "grammar"];

/** [English, Chinese], as the server sends them. */
export type Pair = [string, string];
export type Skill = "listening" | "reading" | "writing" | "speaking";
export const SKILLS: Skill[] = ["listening", "reading", "writing", "speaking"];
export type Difficulty = "easy" | "medium" | "hard" | "expert";
export const DIFFICULTIES: Difficulty[] = ["easy", "medium", "hard", "expert"];

/** A short recording that comes with the app. */
export interface Recording {
  id: string;
  kind: "conversation" | "talk";
  title: Both;
  lines: number;
  questions: { before: string; after: string }[];
}

export interface Marked {
  correct: number;
  total: number;
  results: { given: string; right: boolean; answer: string; line: number }[];
  script: { who: string; text: string }[];
}

export interface Step {
  type: "step";
  number: number;
  part: number;
  kind: "question" | "cue" | "follow_up" | "reaction" | "chat" | "introduction";
  text: string;
  max_s: number;
  prep_s: number;
  points: string[];
  why: string;
  audio: string | null;
  /** Seconds of a visitor's free minute, with the first question. */
  trial?: number;
}

export interface Criterion {
  band: number | null;
  reason: string | null;
  comment: Both | null;
}

export interface Mark {
  answer: number;
  kind: "fix" | "good" | "pause";
  quote: string;
  better: string;
  why: Both | null;
  start_ms: number;
  end_ms: number;
}

export interface Report {
  id: string;
  created: string;
  mode: Mode | "interview" | "introduction";
  variety: Variety;
  overall: number | null;
  criteria: Record<CriterionName, Criterion>;
  pronunciation: {
    score: number | null;
    reason: string | null;
    unclear: { answer: number; text: string; start_ms: number }[];
  };
  metrics: { words: number; wpm: number; long_pauses: number; fillers: number };
  answers: { part: number; question: string; text: string; duration_ms: number; envelope: number[] }[];
  marks: Mark[];
  corrections_checked: boolean;
  next_steps: Both[];
  answers_lost: number;
  off_topic?: boolean;
  sample: boolean;
  simulated: boolean;
  kind?: "exam" | "mock" | "interview" | "introduction";
  title?: string;
  about?: string;
  book?: number;
  test?: number;
  coaching?: Coaching;
  reward?: Reward | null;
}

export interface Coaching {
  /** Words a minute to aim for, in a self-introduction. */
  pace?: number;
  kind: string;
  points: { id: string; name: Pair; mean: number | null }[];
  answers: { marks: Record<string, number> | null; advice: Both | null; better: string | null; tip: Both | null }[];
}

export interface Reward {
  xp: number;
  why: "guest" | "blank" | "rushed" | "low_score" | "repeat" | "daily_limit" | null;
  new: { kind: "achievement" | "goal" | "streak"; id: string; name: Pair; xp: number }[];
  level: number | null;
  level_up?: boolean;
  minutes: number;
}

export interface Result {
  id: string;
  created: string;
  mode: Mode | "interview" | "introduction";
  overall: number;
  bands: Record<CriterionName, number>;
  pronunciation: number | null;
  kind?: Report["kind"];
  title?: string;
  about?: string;
}

export type EngineState = "ready" | "loading" | "model_missing" | "engine_failed" | "llm_missing" | "llm_not_running";
export interface Status {
  simulated: boolean;
  engines: Record<"speaker" | "recogniser" | "pronouncer" | "llm", EngineState>;
}

export type ServerMessage =
  | Step
  | { type: "session"; id: string; activity: string }
  | { type: "saved" }
  | { type: "trial_over" }
  | { type: "scoring"; stage: "listening" | "grading" | "correcting" | "advising" | "coaching"; done?: number; total?: number }
  | { type: "report"; report: Report }
  | { type: "error"; code: string };

/** What to ask for when a spoken session starts. `back` is the page it was started from. */
export interface Talk {
  mode: Mode | "mock" | "interview" | "introduction";
  back: string;
  scenario?: Scenario;
  book?: number;
  test?: number;
  about?: string;
  count?: number;
  difficulty?: Difficulty;
  role?: string;
  seconds?: number;
  fresh?: true;
}

// Papers

export type Bit = string | number;
export interface Line {
  t: Bit[];
  b?: string;
  c?: 1;
  head?: 1;
}
export type Option = [string, string];
export interface Group {
  first: number;
  last: number;
  ask: string[];
  kind: "judge" | "match" | "choice" | "multi" | "gap";
  title?: string;
  picture?: string;
  items?: { n: number; text: string; options?: Option[] }[];
  options?: Option[] | string[];
  list?: string;
  over?: string;
  heading?: 1;
  text?: string;
  pick?: number;
  lines?: Line[];
  table?: Line[][][];
  short?: 1;
  flow?: 1;
}
export interface Part {
  n: number;
  title?: string;
  lead?: string;
  paras?: { letter?: string; text: string }[];
  groups: Group[];
  test?: number;
  src?: string;
}
export interface TaskData {
  form: "line" | "bar" | "table";
  about: string;
  unit: string;
  columns: (string | number)[];
  names: string[];
  rows: number[][];
}
export interface Task {
  text: string[];
  pictures: string[];
  words: number;
  minutes: number;
  chart?: TaskData;
}
export interface PaperBody {
  parts?: Part[];
  tasks?: Task[];
  lines?: number;
  src?: string;
}
export type PaperSkill = "listening" | "reading" | "writing";
/** A highlight, with or without a note. `b` names the block of text; start and end count characters in it. */
export interface TextMark {
  id: number;
  b: string;
  start: number;
  end: number;
  note?: string;
}
export type Phase = "ready" | "running" | "checking";
export interface Setting {
  skill: PaperSkill;
  difficulty: Difficulty;
  variety: Variety;
  length?: "short" | "medium" | "long";
  kind?: "essay" | "letter" | "report";
  words?: number;
}
export interface Attempt {
  key: string;
  source: "mock" | "practice";
  skill: PaperSkill;
  title: string;
  activity: string;
  book?: number;
  test?: number;
  tests?: number[];
  exercise?: string;
  minutes: number | null;
  difficulty: Difficulty | "mock";
  answers: Record<string, string>;
  flags: number[];
  notes: TextMark[];
  at: number;
  left: number | null;
  phase: Phase;
  paper: PaperBody;
  /** Seconds left of a visitor's free minute. Missing for someone with a profile. */
  trial?: number;
}
/** A visitor gets the questions only while the free minute runs. */
export type Opened = Omit<Attempt, "paper"> & { paper: PaperBody | null };
export interface Waiting {
  key: string;
  source: "mock" | "practice";
  skill: PaperSkill;
  title: string;
  book: number | null;
  test: number | null;
  minutes: number | null;
  left: number | null;
  difficulty: string;
  saved: string;
  answered: number;
}
export interface MarkedTask {
  text: string;
  words: number;
  need: number;
  band: number | null;
  reason: string | null;
  criteria: Partial<Record<"task" | "coherence" | "vocabulary" | "grammar", { band: number; comment: Both }>>;
  marks: Mark[];
  next_steps: Both[];
  corrections_checked: boolean;
}
export interface PaperResult {
  id: string;
  created: string;
  source: "mock" | "practice";
  skill: PaperSkill;
  title: string;
  book: number | null;
  test: number | null;
  difficulty: string;
  band: number | null;
  correct?: number | null;
  total?: number | null;
}
export interface MarkedPaper extends PaperResult {
  tests?: number[];
  setting?: Omit<Setting, "skill">;
  rows?: { n: number; given: string; answer: string; right: boolean }[];
  proof?: Record<string, string>;
  tasks?: MarkedTask[];
  reward: Reward | null;
  simulated?: boolean;
  paper: PaperBody | null;
  script: [string, string][] | null;
}
export type PaperState = "ready" | "no_recording" | "not_ready" | "no_book";
export interface Books {
  installed: boolean;
  books: { book: number; tests: Record<Skill, PaperState>[] }[];
  minutes: Record<Skill, number>;
}
export interface Job<T> {
  stage: { stage: string; title?: string; paras?: { letter?: string; text: string }[]; done?: number; total?: number; task?: number; tasks?: number };
  done: boolean;
  result: T | null;
  error: string | null;
}

// Profiles and progress

export interface Profile {
  username: string;
  email: string | null;
  phone: string | null;
}
export interface Rank {
  level: number;
  name: Pair;
  icon: string;
  perk: string;
}
export interface Prefs {
  avatar: string;
  title: number;
  buddy: string;
  daily_minutes: number;
  target_band: number | null;
  exam_date: string | null;
  remind_minutes: number;
  reminders: boolean;
}
export interface Score {
  at: string;
  kind: string;
  difficulty: string;
  quality: number;
}
export interface Goal {
  ref: string;
  span: "day" | "week";
  what: Pair;
  xp: number;
  have: number;
  need: number;
  done: boolean;
}
export interface Achievement {
  id: string;
  group: string;
  name: Pair;
  what: Pair;
  xp: number;
  need: number;
  have: number;
  day: string | null;
}
export interface Summary {
  guest: boolean;
  whole: boolean;
  today: string;
  xp: number;
  today_xp: number;
  level: number;
  level_from: number;
  level_to: number;
  held: boolean;
  gate: { level: number; need: number; quality: number; done: Record<Skill, number> } | null;
  rank: Rank;
  ranks: (Rank & { open: boolean; xp: number })[];
  free_icons: string[];
  buddies: Record<string, number>;
  streak: { days: number; best: number; shields: number; today: boolean };
  goals: Goal[];
  achievements: Achievement[];
  minutes: { today: number; week: number; all: number; days: ({ day: string } & Partial<Record<Skill, number>>)[] };
  skills: Record<Skill, { minutes: number; scores: Score[] }>;
  cards_due: number;
  prefs: Prefs;
}
export interface Card {
  id: string;
  kind: "sentence" | "word" | "answer";
  front: string;
  back: string;
  note: string;
  source: string;
  made: string;
  due: string;
  step: number;
  ready: boolean;
  learned: boolean;
}
export interface Interviews {
  kinds: { id: string; icon: string; name: Pair; about: Pair; questions: number }[];
  introductions: { id: string; icon: string; name: Pair; steps: Pair[]; phrases: string[]; model: string }[];
  seconds: number[];
  counts: number[];
}

// Pronunciation

export type SetMode = "words" | "hear" | "say" | "stress" | "sentences" | "twisters" | "own" | "mine";
/** One English sound of the guide. */
export interface Phone {
  id: string;
  group: "vowel" | "consonant" | "ending";
  sign: Record<Variety, string>;
  word: string;
  how: Pair;
  slip: Pair;
  versus: string[];
  tries: number;
  /** How often it came out well, from 0 to 1, or null before the first try. */
  share: number | null;
}
export interface SoundsPage {
  sounds: Phone[];
  contrasts: Record<Variety, [string, string][]>;
  hardest: string[];
  words: number;
}
export interface SetItem {
  text?: string;
  ipa?: string;
  sound?: string | null;
  options?: [string, string];
  /** Which of the options is meant, when the learner says it. */
  answer?: number;
  beats?: number;
}
export interface SoundSet {
  id: string;
  mode: SetMode;
  sound: string | null;
  difficulty: Difficulty;
  variety: Variety;
  activity: string;
  items: SetItem[];
  trial?: number;
}
export interface SaidSound {
  sign: string;
  sound: string | null;
  state: "good" | "close" | "off";
  heard: string | null;
  target: boolean;
}
export interface SaidWord {
  text: string;
  score: number;
  sounds: SaidSound[];
}
export type TakeResult = { heard: false } | { heard: true; other: true } | { heard: true; other: false; score: number; words: SaidWord[]; understood?: number | null };
export interface SoundChoice {
  right: boolean;
  answer: number;
  text: string;
  ipa: string;
}
export interface SetDone {
  score: number | null;
  done: number;
  total: number;
  items: { text: string; score: number | null }[];
  hardest: string[];
  reward: Reward | null;
}

export type Service = "gemini" | "openai" | "claude" | "deepseek" | "qwen" | "openrouter";
export interface OwnAiSetting {
  services: { id: Service; name: string; site: string }[];
  now: { service: Service; model: string; on: boolean; problem: string | null } | null;
}
