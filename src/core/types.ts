export type RouteKey =
  | 'home'
  | 'feed'
  | 'study'
  | 'hackers'
  | 'decks'
  | 'grammar'
  | 'games'
  | 'add'
  | 'library'
  | 'stats'
  | 'method'
  | 'prefs';

export type ItemType = 'word' | 'phrase' | 'grammar' | 'gcard';

export interface SrsState {
  state: number; // 0: new, 1: learning, 2: review, 3: relearning
  due: number;
  s: number;
  d: number;
  reps: number;
  lapses: number;
  last: number;
  ivl: number;
  leech?: boolean;
}

export interface SenseItem {
  vi: string;
  def_en: string;
  example: string;
  example_vi: string;
}

export interface CollocationItem {
  en: string;
  vi: string;
  pat?: string;
  diff?: boolean;
  note?: string;
}

export interface FamilyItem {
  w: string;
  pos: string;
  vi: string;
  example?: string;
}

export interface GrammarPattern {
  pattern: string;
  vi: string;
  example: string;
}

export interface MistakeItem {
  wrong: string;
  right: string;
  why: string;
}

export interface ExamplePair {
  en: string;
  vi: string;
}

export interface GrammarForm {
  label: string;
  formula: string;
}

export interface GrammarUse {
  when: string;
  example: string;
  example_vi?: string;
}

export interface GrammarContrast {
  vs: string;
  diff: string;
  a?: string;
  b?: string;
}

export interface GrammarExercise {
  kind: string;
  q: string;
  options: string[];
  answer: string;
  accept: string[];
  explain: string;
}

export interface MemoryData {
  sound: string;
  story: string;
  roots: string;
  confuse: string;
}

export interface ContextQuestion {
  kind: 'mcq' | 'cloze';
  q: string;
  options?: string[];
  answer: string;
  explain?: string;
}

export interface ContextPack {
  text: string;
  vi: string;
  targets?: string[];
  grammarNote?: string;
  questions: ContextQuestion[];
  collocNotes?: { en: string; vi: string; note?: string }[];
  created: number;
  source: 'ai' | 'local-template';
  variantIdx?: number;
}

export interface WordItem {
  id: string;
  type: ItemType;
  v: number;
  word: string;
  pos: string;
  ipa: string;
  ipa_us: string;
  syll: string;
  cefr: string;
  register: string;
  freq: string;
  def_en: string;
  core: string;
  meaning?: string;
  vi: string;
  suggest: string[];
  example: string;
  example_vi: string;
  senses: SenseItem[];
  synonyms: string[];
  antonyms: string[];
  related: string[];
  synonym_sentences: string[];
  collocations: CollocationItem[];
  family: FamilyItem[];
  grammar: GrammarPattern[];
  mistakes: MistakeItem[];
  func: string;
  structure: string;
  variations: string[];
  examples: ExamplePair[];
  gkind: string;
  explain: string;
  topic: string;
  form: GrammarForm[];
  uses: GrammarUse[];
  signals: string[];
  contrast: GrammarContrast[];
  exercises: GrammarExercise[];
  grammarHtml: string;
  mnemonic: string;
  emoji: string;
  image: string;
  context: string;
  memory: MemoryData;
  note: string;
  mysentence: string;
  enc: number;
  asp: Record<string, number>;
  deck: string;
  starred: boolean;
  lapses?: number;
  created: number;
  upd?: number;
  srs: SrsState;
  suspended?: boolean;
  bury?: string;
  introDay?: string;
  parent?: string;
  gameWrong?: number;
  feedFuzzy?: boolean;
  hk?: string;
  hkLv?: string;
  def_vi_ai?: string;
  contextPack?: ContextPack;
}

export interface DeckItem {
  id: string;
  name: string;
  folder: string;
  icon: string;
  desc: string;
  created: number;
  kind?: string;
  level?: string;
  mindmap?: MindMapNode | null;
  hk?: number;
}

export interface FolderItem {
  id: string;
  name: string;
  icon: string;
  color?: string;
  created: number;
  kind?: string;
  parentId?: string;
  parent?: string;
  parentFolder?: string;
}

export interface InboxItem {
  id: string;
  word: string;
  context?: string;
  type?: ItemType;
  t: number;
}

export interface ProfileSettings {
  newPerDay: number;
  retention: number;
  studyMode: 'smart' | 'recog' | 'produce';
  voice: 'auto' | 'browser' | 'claude';
  voiceName: string;
  accent: 'uk' | 'us';
  rate: number;
  autoplay: boolean;
  sfx: boolean;
  goal: number;
  showVi: boolean;
  scope: string;
  maxRev: number;
  newOrder: 'added' | 'random';
  themeMode: 'light' | 'dark' | 'auto';
  customAccent: string;
  notificationsEnabled: boolean;
  notificationTime: string;
  notificationLeadDays: number;
  notificationLastDay: string | null;
}

export interface Profile {
  coins: number;
  earned: number;
  streak: number;
  lastDay: string | null;
  freezes: number;
  decks: DeckItem[];
  deletedDeckIds?: string[];
  deletedWordIds?: string[];
  folders: FolderItem[];
  folderTombs: Record<string, number>;
  inbox: InboxItem[];
  accentTheme: string;
  owned: string[];
  sampleLoaded: boolean;
  settings: ProfileSettings;
  masteryHistory?: Record<string, { m: number; total: number; pct: number; r: number; g: number; c: number }>;
  hk?: {
    days: Record<number, any>;
    decks: Record<number, string>;
    ai: Record<number, any[]>;
    miss: Record<string, number>;
    folder?: string;
    unlockAll?: boolean;
    [k: string]: any;
  };
  upd?: number;
}

export interface DayLog {
  r?: number;
  c?: number;
  n?: number;
  g?: number;
  $?: number;
  a?: number;
  goal?: number;
}

export interface MindMapNode {
  id?: string;
  t: string;
  c?: MindMapNode[];
  ref?: string;
  collapsed?: boolean;
  _lines?: string[];
  _font?: string;
  _lh?: number;
  _d?: number;
  _hidden?: boolean;
  _w?: number;
  _h?: number;
  _sh?: number;
  _x?: number;
  _y?: number;
  _dir?: number;
  _color?: string;
  _ci?: number;
}

/* ================= Infinite Social Feed Types ================= */
export type FeedNavMode = 'discover' | 'foryou' | 'review' | 'challenge';

export type FeedPostType =
  | 'discovery'
  | 'guess_meaning'
  | 'social_poll'
  | 'micro_context'
  | 'collocation'
  | 'comparison'
  | 'listening'
  | 'fill_blank'
  | 'common_mistakes'
  | 'smart_review';

export type FeedFilter = 'all' | 'starred' | 'hard' | 'due' | 'quiz';

export interface FeedChoiceOption {
  label: string;
  isCorrect: boolean;
}

export interface FeedDiscoveryPayload {
  word: string;
  ipa: string;
  ipaUs: string;
  pos: string;
  cefr: string;
  vi: string;
  defEn?: string;
  example?: string;
  exampleVi?: string;
  grammarCore?: string;
  grammarForms?: { label: string; formula: string }[];
}

export interface FeedGuessMeaningPayload {
  word: string;
  ipa: string;
  pos: string;
  prompt?: string;
  options: FeedChoiceOption[];
  correctAnswer: string;
  explain: string;
  example?: string;
  exampleVi?: string;
}

export interface FeedSocialPollPayload {
  before: string;
  after: string;
  expectedWord: string;
  options: FeedChoiceOption[];
  sentenceVi: string;
  explain: string;
}

export interface FeedMicroContextPayload {
  word: string;
  ipa: string;
  ipaUs: string;
  pos: string;
  cefr: string;
  vi: string;
  text: string;
  textVi: string;
  sentences: string[];
  source: 'card' | 'ai';
  variantIdx: number;
  targetTerm: string;
  quiz?: {
    q: string;
    options: FeedChoiceOption[];
    answer: string;
    explain: string;
  };
  structure?: string;
  collocations: { en: string; vi: string }[];
  extraExample?: { en: string; vi: string };
  grammarNote?: string;
}

export interface FeedCollocationPayload {
  rows: {
    en: string;
    vi: string;
    pat?: string;
    diff?: boolean;
    note?: string;
  }[];
}

export interface FeedComparisonPayload {
  word: string;
  pos: string;
  vi: string;
  defEn?: string;
  register?: string;
  synonyms: string[];
  antonyms: string[];
  synonymSentences: string[];
  family: {
    w: string;
    pos: string;
    vi: string;
    example?: string;
  }[];
}

export interface FeedListeningPayload {
  promptText: string;
  targetWord: string;
  targetIpa: string;
  targetPos: string;
  targetVi: string;
  options: FeedChoiceOption[];
  example?: string;
  exampleVi?: string;
}

export interface FeedFillBlankPayload {
  before: string;
  after: string;
  expectedWord: string;
  acceptedAnswers: string[];
  hintPos: string;
  hintFirstLetter: string;
  hintMeaning: string;
  sentenceVi: string;
  explain: string;
}

export interface FeedCommonMistakesPayload {
  targetWord: string;
  prompt?: string;
  options: {
    text: string;
    isCorrect: boolean;
  }[];
  why: string;
}

export interface FeedSmartReviewPayload {
  mode: 'meaning' | 'recognize' | 'use';
  promptQuestion: string;
  word: string;
  ipa: string;
  pos: string;
  vi: string;
  example?: string;
  exampleVi?: string;
  mySentence?: string;
  memoryTip?: string;
  retrievabilityPct: number | null;
}

export interface FeedPost {
  postId: string;
  type: FeedPostType;
  wordId: string;
  deckName: string;
  statusLabel: string;
  typeLabel: string;
  hideHeadwordBeforeAnswer: boolean;
  audioText: string;
  exampleAudioText?: string;
  discovery?: FeedDiscoveryPayload;
  guessMeaning?: FeedGuessMeaningPayload;
  socialPoll?: FeedSocialPollPayload;
  microContext?: FeedMicroContextPayload;
  collocation?: FeedCollocationPayload;
  comparison?: FeedComparisonPayload;
  listening?: FeedListeningPayload;
  fillBlank?: FeedFillBlankPayload;
  commonMistakes?: FeedCommonMistakesPayload;
  smartReview?: FeedSmartReviewPayload;
}

export interface RepeatSessionState {
  active: boolean;
  text: string;
  wordId?: string;
  times: number; // 1, 3, 5, Infinity
  pauseMs: number; // 1000, 1500, 2000
  alternate: boolean; // 1.0x -> 0.75x -> 1.0x
  currentIter: number;
  phase: 'idle' | 'speaking' | 'pausing';
  currentRate: number;
  sentenceIdx?: number;
}

/* ================= Universal Dictionary Types ================= */

/**
 * Ngữ cảnh được truyền từ vùng người dùng chọn từ
 * đến Universal Dictionary Engine.
 */
export interface DictionarySelectionContext {
  selectedText: string;

  /** Câu chứa từ được chọn */
  sentence: string;

  /** Đoạn văn chứa câu được chọn */
  paragraph: string;

  /** Nguồn nội dung: feed, reading, grammar, library... */
  sourceModule: string;

  /** Vị trí vùng chọn trên màn hình */
  rect?: {
    top: number;
    left: number;
    bottom: number;
    right: number;
    width?: number;
    height?: number;
  };
}

/**
 * Thông tin đầu vào cho Dictionary Engine.
 */
export interface DictionaryLookupContext {
  selectedText: string;
  sentence?: string;
  paragraph?: string;
  sourceModule?: string;
}

/**
 * Trạng thái lưu từ sau khi tra cứu.
 */
export type DictionarySaveStatus =
  | 'idle'
  | 'saving'
  | 'saved'
  | 'updated'
  | 'error';
