import { FSRS } from './fsrs';
import {
  S,
  addLog,
  deckName,
  deckOf,
  isDue,
  persistWord,
  stateOf,
} from './store';
import type {
  FeedChoiceOption,
  FeedFilter,
  FeedNavMode,
  FeedPost,
  FeedPostType,
  WordItem,
} from './types';
import {
  clozeSplit,
  norm,
  now,
  phraseCore,
  posGroup,
  termRegex,
} from './utils';

/* ================= Metadata & Format Constants ================= */

export const POST_TYPE_META: Record<
  FeedPostType,
  { label: string; icon: string; isQuiz: boolean }
> = {
  discovery: { label: 'Khám phá từ mới', icon: '✨', isQuiz: false },
  guess_meaning: { label: 'Đoán nghĩa', icon: '🧠', isQuiz: true },
  social_poll: { label: 'Bình chọn ngữ cảnh', icon: '📊', isQuiz: true },
  micro_context: { label: 'Ngữ cảnh thực tế', icon: '📖', isQuiz: false },
  collocation: { label: 'Cụm từ thực chiến', icon: '🔗', isQuiz: false },
  comparison: { label: 'So sánh & họ từ', icon: '⚖️', isQuiz: false },
  listening: { label: 'Thử thách nghe', icon: '🎧', isQuiz: true },
  fill_blank: { label: 'Điền vào chỗ trống', icon: '✍️', isQuiz: true },
  common_mistakes: { label: 'Phân biệt lỗi sai', icon: '⚠️', isQuiz: true },
  smart_review: { label: 'Ôn tập thông minh', icon: '🔄', isQuiz: false },
};

export const QUIZ_POST_TYPES: ReadonlySet<FeedPostType> = new Set([
  'guess_meaning',
  'social_poll',
  'listening',
  'fill_blank',
  'common_mistakes',
]);

const MAX_ATTEMPTS = 50;

const NAV_ALLOWED_FORMATS: Record<FeedNavMode, ReadonlySet<FeedPostType>> = {
  discover: new Set([
    'discovery',
    'micro_context',
    'collocation',
    'comparison',
    'guess_meaning',
    'social_poll',
    'listening',
  ]),
  foryou: new Set([
    'discovery',
    'guess_meaning',
    'social_poll',
    'micro_context',
    'collocation',
    'comparison',
    'listening',
    'fill_blank',
    'common_mistakes',
    'smart_review',
  ]),
  review: new Set([
    'smart_review',
    'fill_blank',
    'common_mistakes',
    'guess_meaning',
    'social_poll',
    'micro_context',
    'discovery',
  ]),
  challenge: new Set([
    'guess_meaning',
    'social_poll',
    'listening',
    'fill_blank',
    'common_mistakes',
  ]),
};

/* ================= Seeded PRNG (Mulberry32) ================= */

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;

  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;

    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffle<T>(items: readonly T[], rng: () => number): T[] {
  const out = [...items];

  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }

  return out;
}

/* ================= Feed Session & Fuzzy Queue State ================= */

interface FuzzyEntry {
  countdown: number;
  lastType: FeedPostType;
}

class FeedEngineState {
  sessionId = `sess_${Date.now().toString(36)}`;
  sessionSeed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
  private prng = mulberry32(this.sessionSeed);

  sessionReviewed = 0;
  fuzzyQueue = new Map<string, FuzzyEntry>();
  seenPairs = new Set<string>();
  recentWordIds: string[] = [];
  recentTypes: FeedPostType[] = [];
  ratedPosts = new Set<string>();
  seq = 0;
  listeners = new Set<() => void>();

  nextRand(): number {
    return this.prng();
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(): void {
    this.listeners.forEach(fn => {
      try {
        fn();
      } catch {
        // Ignore listener errors.
      }
    });
  }

  refreshSession(customSeed?: number): void {
    const entropy =
      typeof customSeed === 'number'
        ? customSeed
        : (Date.now() ^
            Math.floor(Math.random() * 0xffffffff) ^
            (++this.seq * 2654435761)) >>>
          0;

    this.sessionSeed = entropy >>> 0;
    this.sessionId = `sess_${Date.now().toString(36)}_${this.sessionSeed.toString(36)}`;
    this.prng = mulberry32(this.sessionSeed);

    this.seenPairs.clear();
    this.recentWordIds = [];
    this.recentTypes = [];

    this.emit();
  }

  incrementSessionReviewed(): void {
    this.sessionReviewed++;
    this.emit();
  }

  advanceFuzzyOnPostGenerated(): void {
    for (const [id, entry] of this.fuzzyQueue.entries()) {
      if (entry.countdown > 0) {
        this.fuzzyQueue.set(id, {
          ...entry,
          countdown: entry.countdown - 1,
        });
      }
    }
  }

  isPostRated(postId: string): boolean {
    return this.ratedPosts.has(postId);
  }

  markRemembered(wordId: string, postId?: string): WordItem | null {
    if (postId && this.ratedPosts.has(postId)) return null;

    const w = S.words.get(wordId);
    if (!w) return null;

    w.srs = FSRS.schedule(w.srs, 3, now(), S.profile.settings.retention);
    persistWord(w);
    addLog('r', 1);
    addLog('c', 1);

    if (postId) this.ratedPosts.add(postId);

    this.fuzzyQueue.delete(wordId);
    this.sessionReviewed++;
    this.emit();

    return w;
  }

  markFuzzy(
    wordId: string,
    currentType: FeedPostType,
    postId?: string,
  ): WordItem | null {
    if (postId && this.ratedPosts.has(postId)) return null;

    const w = S.words.get(wordId);
    if (!w) return null;

    w.feedFuzzy = true;
    w.srs = FSRS.schedule(w.srs, 1, now(), S.profile.settings.retention);
    persistWord(w);
    addLog('r', 1);

    if (postId) this.ratedPosts.add(postId);

    this.fuzzyQueue.set(wordId, {
      countdown: 3 + Math.floor(this.nextRand() * 3),
      lastType: currentType,
    });

    this.sessionReviewed++;
    this.emit();

    return w;
  }
}

export const FeedState = new FeedEngineState();

function isFeedableWord(w: Partial<WordItem>): w is WordItem {
  return ['word', 'phrase', 'grammar', 'gcard'].includes(w.type || 'word');
}

function feedMeaning(w: WordItem): string {
  return String(
    w.vi ||
      w.core ||
      w.meaning ||
      w.note ||
      w.uses?.[0]?.when ||
      w.form?.[0]?.formula ||
      w.word ||
      '',
  )
    .split(';')[0]
    .trim();
}

function wordsInFeedScope(scope: string): WordItem[] {
  const allWords = [...S.words.values()].filter(w => !w.suspended);
  if (!scope || scope === 'all') return allWords;

  let deckIds: Set<string> | null = null;
  if (scope.startsWith('m:')) {
    deckIds = new Set(scope.slice(2).split(',').filter(Boolean));
  } else if (scope.startsWith('f:')) {
    const folderId = scope.slice(2);
    deckIds = new Set(
      (S.profile.decks || [])
        .filter(deck => deck.folder === folderId)
        .map(deck => deck.id),
    );
  } else if (scope.startsWith('d:')) {
    deckIds = new Set([scope.slice(2)]);
  } else if ((S.profile.decks || []).some(deck => deck.id === scope)) {
    deckIds = new Set([scope]);
  }

  return deckIds ? allWords.filter(w => deckIds!.has(deckOf(w))) : allWords;
}

/* ================= Inline Word Tokenizer ================= */

export interface InlineToken {
  text: string;
  word?: WordItem;
}

export function tokenizeInlineTargets(
  text: string,
  targetWords: WordItem[],
): InlineToken[] {
  const src = String(text || '');
  const validTargets = targetWords.filter(
    w => w && w.word && w.word.trim().length > 1,
  );

  if (!validTargets.length) {
    return [{ text: src }];
  }

  const counts = new Map<string, number>();
  const matches: {
    start: number;
    end: number;
    text: string;
    word: WordItem;
  }[] = [];

  for (const w of validTargets) {
    const term = w.type === 'phrase' ? phraseCore(w) : w.word;
    const re = termRegex([term]);
    if (!re) continue;

    let m: RegExpExecArray | null;
    while ((m = re.exec(src)) !== null) {
      const start = m.index + m[1].length;
      const matchedText = m[2];
      const end = start + matchedText.length;

      const overlaps = matches.some(
        x => !(end <= x.start || start >= x.end),
      );
      if (overlaps) continue;

      const used = counts.get(w.id) || 0;
      if (used >= 2) break;

      counts.set(w.id, used + 1);
      matches.push({ start, end, text: matchedText, word: w });
    }
  }

  if (!matches.length) {
    return [{ text: src }];
  }

  matches.sort((a, b) => a.start - b.start);

  const tokens: InlineToken[] = [];
  let cursor = 0;

  for (const m of matches) {
    if (m.start > cursor) {
      tokens.push({ text: src.slice(cursor, m.start) });
    }
    tokens.push({ text: m.text, word: m.word });
    cursor = m.end;
  }

  if (cursor < src.length) {
    tokens.push({ text: src.slice(cursor) });
  }

  return tokens;
}

/* ================= Status & Data Validation Helpers ================= */

export function feedStatusLabel(w: WordItem): string {
  const st = stateOf(w);

  if (
    st === 'leech' ||
    (w.srs?.lapses || 0) >= 2 ||
    (w.srs?.d || 0) >= 7
  ) {
    return '🔥 Hay quên';
  }

  if (w.starred) return '⭐ Quan trọng';
  if (isDue(w)) return '🔄 Đến hạn';
  if (st === 'new') return '🌱 Từ mới';
  if (st === 'mature') return '🌿 Đã thuộc';

  return '📘 Đang học';
}

export function wordTerm(w: WordItem): string {
  return w.type === 'phrase'
    ? phraseCore(w)
    : String(w.word || '').trim();
}

export function containsTargetTerm(text: string, w: WordItem): boolean {
  const clean = String(text || '').trim();
  const term = wordTerm(w);

  if (!clean || !term) return false;

  const re = termRegex([term]);
  if (re && re.test(clean)) return true;

  return norm(clean).includes(norm(term));
}

export function collectWordExamplePairs(
  w: WordItem,
  requireTranslation = false,
): { en: string; vi: string }[] {
  const seen = new Set<string>();
  const out: { en: string; vi: string }[] = [];

  const push = (en?: string, vi?: string) => {
    const cleanEn = String(en || '').trim();
    const cleanVi = String(vi || '').trim();

    if (!cleanEn || cleanEn.length < 6) return;
    if (!['grammar', 'gcard'].includes(w.type) && !containsTargetTerm(cleanEn, w)) return;
    if (requireTranslation && !cleanVi) return;

    const key = norm(cleanEn);
    if (!key || seen.has(key)) return;

    seen.add(key);
    out.push({ en: cleanEn, vi: cleanVi });
  };

  if (w.example) push(w.example, w.example_vi);

  (w.senses || []).forEach(s => {
    if (s.example) push(s.example, s.example_vi);
  });

  (w.examples || []).forEach(ex => {
    if (ex.en) push(ex.en, ex.vi);
  });

  if (!requireTranslation) {
    (w.grammar || []).forEach(g => {
      if (g.example) push(g.example, '');
    });
  }

  if (['grammar', 'gcard'].includes(w.type)) {
    (w.uses || []).forEach(use => {
      if (use.example) push(use.example, use.example_vi);
    });
  }

  return out;
}

function getClozeCandidates(
  w: WordItem,
  requireTranslation = true,
): {
  en: string;
  vi: string;
  parts: [string, string, string];
}[] {
  const term = wordTerm(w);
  if (!term) return [];

  const pairs = collectWordExamplePairs(w, requireTranslation);
  const out: {
    en: string;
    vi: string;
    parts: [string, string, string];
  }[] = [];

  for (const p of pairs) {
    const sp = clozeSplit(p.en, term);
    if (sp && (sp[0].trim() || sp[2].trim())) {
      out.push({ en: p.en, vi: p.vi, parts: sp });
    }
  }

  return out;
}

function getValidCollocations(w: WordItem) {
  const seen = new Set<string>();
  const out: {
    en: string;
    vi: string;
    pat?: string;
    diff?: boolean;
    note?: string;
  }[] = [];

  for (const c of w.collocations || []) {
    const en = String(c.en || '').trim();
    const vi = String(c.vi || '').trim();

    if (!en || !vi) continue;
    if (!containsTargetTerm(en, w)) continue;

    const key = norm(en);
    if (!key || seen.has(key)) continue;

    seen.add(key);
    out.push({
      en,
      vi,
      pat: c.pat ? String(c.pat).trim() : undefined,
      diff: Boolean(c.diff),
      note: c.note ? String(c.note).trim() : undefined,
    });

    if (out.length >= 4) break;
  }

  return out;
}

function getValidMistakes(w: WordItem) {
  const fromExercises = (w.exercises || [])
    .filter(ex => ex.kind === 'fix' && ex.q && ex.answer)
    .map(ex => ({
      wrong: ex.q,
      right: ex.answer,
      why: ex.explain || feedMeaning(w),
    }));

  return [...(w.mistakes || []), ...fromExercises].filter(m => {
    const wrong = String(m.wrong || '').trim();
    const right = String(m.right || '').trim();
    const why = String(m.why || '').trim();

    return Boolean(wrong && right && why && norm(wrong) !== norm(right));
  });
}

function getValidComparisonData(w: WordItem) {
  const targetNorm = norm(w.word);

  const synonyms = (w.synonyms || [])
    .map(s => String(s || '').trim())
    .filter(s => s && norm(s) !== targetNorm);

  const antonyms = (w.antonyms || [])
    .map(s => String(s || '').trim())
    .filter(s => s && norm(s) !== targetNorm);

  const family = (w.family || [])
    .filter(
      f =>
        f &&
        String(f.w || '').trim() &&
        (String(f.vi || '').trim() || String(f.pos || '').trim()),
    )
    .map(f => ({
      w: String(f.w).trim(),
      pos: String(f.pos || '').trim(),
      vi: String(f.vi || '').trim(),
      example: f.example ? String(f.example).trim() : undefined,
    }));

  const synonymSentences = (w.synonym_sentences || [])
    .map(s => String(s || '').trim())
    .filter(Boolean)
    .slice(0, 3);

  return { synonyms, antonyms, family, synonymSentences };
}

/* ================= Quiz Validation Helpers ================= */

function buildQuizOptions(
  correctAnswer: string,
  distractors: string[],
  rng: () => number,
): FeedChoiceOption[] | null {
  const correct = String(correctAnswer || '').trim();
  const correctNorm = norm(correct);

  if (!correct || !correctNorm) return null;

  const seen = new Set<string>([correctNorm]);
  const validDistractors: string[] = [];

  for (const item of distractors) {
    const label = String(item || '').trim();
    const key = norm(label);

    if (!label || !key || seen.has(key)) continue;

    seen.add(key);
    validDistractors.push(label);

    if (validDistractors.length === 2) break;
  }

  if (validDistractors.length !== 2) return null;

  return seededShuffle(
    [
      { label: correct, isCorrect: true },
      ...validDistractors.map(label => ({ label, isCorrect: false })),
    ],
    rng,
  );
}

function validateContextQuiz(q: {
  q?: string;
  options?: string[];
  answer?: string;
  explain?: string;
}):
  | {
      q: string;
      options: FeedChoiceOption[];
      answer: string;
      explain: string;
    }
  | undefined {
  const question = String(q.q || '').trim();
  const answer = String(q.answer || '').trim();
  const answerNorm = norm(answer);

  if (!question || !answer || !answerNorm || !Array.isArray(q.options)) {
    return undefined;
  }

  const seen = new Set<string>();
  const options: FeedChoiceOption[] = [];

  for (const raw of q.options) {
    const label = String(raw || '').trim();
    const key = norm(label);

    if (!label || !key || seen.has(key)) continue;

    seen.add(key);
    options.push({
      label,
      isCorrect: key === answerNorm,
    });
  }

  const correctCount = options.filter(option => option.isCorrect).length;
  if (options.length !== 3 || correctCount !== 1) {
    return undefined;
  }

  return {
    q: question,
    options,
    answer,
    explain: String(q.explain || '').trim(),
  };
}

function getGrammarMcq(w: WordItem) {
  return (w.exercises || []).find(ex => {
    if (ex.kind !== 'mcq' || !String(ex.q || '').trim()) return false;
    const answer = norm(ex.answer);
    const options = (ex.options || []).map(norm).filter(Boolean);
    return Boolean(answer && options.includes(answer) && new Set(options).size >= 2);
  });
}

function getGrammarCloze(w: WordItem) {
  return (w.exercises || []).find(ex => {
    if (!['cloze', 'transform'].includes(ex.kind) || !ex.q || !ex.answer) {
      return false;
    }
    return true;
  });
}

function grammarExerciseChoices(
  w: WordItem,
  exercise: NonNullable<ReturnType<typeof getGrammarMcq>>,
  pool: WordItem[],
  rng: () => number,
  index?: FeedGenerationIndex,
): FeedChoiceOption[] | null {
  const answer = String(exercise.answer || '').trim();
  const answerNorm = norm(answer);
  const choices = [...new Set((exercise.options || []).map(x => String(x || '').trim()).filter(Boolean))]
    .filter(x => norm(x) !== answerNorm)
    .slice(0, 2);
  if (choices.length < 2) {
    choices.push(
      ...pickRealDistractors(w, 2 - choices.length, 'word', pool, rng, index).filter(
        option => norm(option) !== answerNorm && !choices.some(x => norm(x) === norm(option)),
      ),
    );
  }
  if (!answer || choices.length < 2) return null;
  return seededShuffle(
    [
      { label: answer, isCorrect: true },
      ...choices.slice(0, 2).map(label => ({ label, isCorrect: false })),
    ],
    rng,
  );
}

/* ================= Real-DB Distractor Picker ================= */

interface FeedWordBuckets {
  byPos: Map<string, WordItem[]>;
  byType: Map<string, WordItem[]>;
}

interface FeedGenerationIndex {
  allLexical: WordItem[];
  buckets: FeedWordBuckets;
  validFormatsByWord: Map<string, FeedPostType[]>;
  availableCount?: number;
}

function indexFeedWords(words: WordItem[]): FeedWordBuckets {
  const byPos = new Map<string, WordItem[]>();
  const byType = new Map<string, WordItem[]>();

  for (const word of words) {
    const type = word.type || 'word';
    const pos = posGroup(word.pos || (type === 'phrase' ? 'phr' : ''));
    const typeWords = byType.get(type) || [];
    typeWords.push(word);
    byType.set(type, typeWords);

    if (pos) {
      const posWords = byPos.get(pos) || [];
      posWords.push(word);
      byPos.set(pos, posWords);
    }
  }

  return { byPos, byType };
}

function createFeedGenerationIndex(allLexical: WordItem[]): FeedGenerationIndex {
  return {
    allLexical,
    buckets: indexFeedWords(allLexical),
    validFormatsByWord: new Map(),
  };
}

export function pickRealDistractors(
  w: WordItem,
  n: number,
  field: 'vi' | 'word',
  pool: WordItem[],
  rng: () => number = () => FeedState.nextRand(),
  index?: FeedGenerationIndex,
): string[] {
  if (n <= 0) return [];

  const targetPos = posGroup(w.pos || (w.type === 'phrase' ? 'phr' : ''));
  const targetVal = field === 'vi' ? feedMeaning(w) : wordTerm(w);
  const targetNorm = norm(targetVal);

  if (!targetNorm) return [];

  const forbiddenNorms = new Set<string>([targetNorm, norm(w.word)]);
  for (const value of (w.synonyms || []).slice(0, MAX_ATTEMPTS)) {
    forbiddenNorms.add(norm(value));
  }
  for (const value of (w.antonyms || []).slice(0, MAX_ATTEMPTS)) {
    forbiddenNorms.add(norm(value));
  }

  const allLexical =
    index?.allLexical ||
    [...S.words.values()].filter(x => isFeedableWord(x));
  const wordIndex = index || createFeedGenerationIndex(allLexical);
  const usePoolFirst = pool !== allLexical && pool.length > 0;
  const poolBuckets = usePoolFirst ? indexFeedWords(pool) : wordIndex.buckets;
  const type = w.type || 'word';
  const samePosPool = targetPos
    ? poolBuckets.byPos.get(targetPos) || []
    : poolBuckets.byType.get(type) || [];
  const samePosAll = targetPos
    ? wordIndex.buckets.byPos.get(targetPos) || []
    : wordIndex.buckets.byType.get(type) || [];
  const sameTypePool = poolBuckets.byType.get(type) || [];
  const sameTypeAll = wordIndex.buckets.byType.get(type) || [];

  const out: string[] = [];
  const usedNorms = new Set<string>();
  const visitedIds = new Set<string>();
  let attempts = 0;

  const tryPickFrom = (list: WordItem[]) => {
    if (!list.length || attempts >= MAX_ATTEMPTS) return;
    const limit = Math.min(list.length, MAX_ATTEMPTS - attempts);
    const start = Math.floor(rng() * list.length);

    for (let i = 0; i < limit; i++) {
      attempts++;
      const x = list[(start + i) % list.length];
      if (visitedIds.has(x.id)) continue;
      visitedIds.add(x.id);
      if (x.id === w.id || !isFeedableWord(x)) continue;
      const val = field === 'vi' ? feedMeaning(x) : wordTerm(x);
      const cleanVal = String(val || '').trim();
      const nv = norm(cleanVal);

      if (!cleanVal || !nv || forbiddenNorms.has(nv) || usedNorms.has(nv)) {
        continue;
      }

      if (
        field === 'word' &&
        feedMeaning(x) &&
        norm(feedMeaning(x)) === norm(feedMeaning(w))
      ) {
        continue;
      }

      usedNorms.add(nv);
      out.push(cleanVal);

      if (out.length >= n) break;
    }
  };

  tryPickFrom(samePosPool);
  if (out.length < n && usePoolFirst) tryPickFrom(samePosAll);

  if (out.length < n && field === 'vi') {
    tryPickFrom(sameTypePool);
    if (out.length < n && usePoolFirst) tryPickFrom(sameTypeAll);
  }
  if (out.length < n) tryPickFrom(wordIndex.allLexical);

  return out;
}

/* ================= Speech Support ================= */

function hasSpeechSupport(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

/* ================= Format Eligibility Validator ================= */

export function isWordValidForFormat(
  w: WordItem,
  format: FeedPostType,
  pool: WordItem[],
  index?: FeedGenerationIndex,
): boolean {
  if (!w || !w.id || !String(w.word || '').trim() || !isFeedableWord(w)) {
    return false;
  }

  const meaning = feedMeaning(w);

  switch (format) {
    case 'discovery': {
      return Boolean(meaning);
    }

    case 'guess_meaning': {
      if (['grammar', 'gcard'].includes(w.type) && getGrammarMcq(w)) {
        return true;
      }
      if (!meaning) return false;
      return pickRealDistractors(w, 2, 'vi', pool, undefined, index).length >= 2;
    }

    case 'social_poll': {
      if (!meaning) return false;
      if (getClozeCandidates(w, true).length === 0) return false;
      return pickRealDistractors(w, 2, 'word', pool, undefined, index).length >= 2;
    }

    case 'micro_context': {
      return (
        Boolean(w.contextPack?.text) ||
        collectWordExamplePairs(w, false).length > 0 ||
        Boolean(meaning)
      );
    }

    case 'collocation': {
      return getValidCollocations(w).length >= 1;
    }

    case 'comparison': {
      if (!meaning) return false;
      const cmp = getValidComparisonData(w);
      return cmp.synonyms.length + cmp.antonyms.length + cmp.family.length >= 1;
    }

    case 'listening': {
      if (!hasSpeechSupport() || !meaning) return false;
      return pickRealDistractors(w, 2, 'word', pool, undefined, index).length >= 2;
    }

    case 'fill_blank': {
      if (['grammar', 'gcard'].includes(w.type) && getGrammarCloze(w)) {
        return true;
      }
      if (!meaning) return false;
      return getClozeCandidates(w, true).length > 0;
    }

    case 'common_mistakes': {
      return getValidMistakes(w).length >= 1;
    }

    case 'smart_review': {
      return Boolean(meaning) && ((w.srs?.state || 0) > 0 || (w.srs?.reps || 0) > 0);
    }
  }
}

export function getValidFormatsForWord(
  w: WordItem,
  pool: WordItem[],
  navMode: FeedNavMode,
  filter: FeedFilter,
  index?: FeedGenerationIndex,
): FeedPostType[] {
  const cached = index?.validFormatsByWord.get(w.id);
  if (cached) return cached;

  const allowedByNav = NAV_ALLOWED_FORMATS[navMode];
  const out: FeedPostType[] = [];

  for (const fmt of allowedByNav) {
    if (filter === 'quiz' && !QUIZ_POST_TYPES.has(fmt)) {
      continue;
    }
    if (isWordValidForFormat(w, fmt, pool, index)) {
      out.push(fmt);
    }
  }

  index?.validFormatsByWord.set(w.id, out);
  return out;
}

/* ================= Base Post Builder ================= */

function buildBasePost(
  postId: string,
  type: FeedPostType,
  w: WordItem,
  hideHeadwordBeforeAnswer: boolean,
  exampleAudioText?: string,
) {
  return {
    postId,
    type,
    wordId: w.id,
    deckName: deckName(deckOf(w)),
    statusLabel: feedStatusLabel(w),
    typeLabel: POST_TYPE_META[type].label,
    hideHeadwordBeforeAnswer,
    audioText: wordTerm(w),
    exampleAudioText,
  };
}

/* ================= Feed Post Builders ================= */

export function buildFeedPostForType(
  type: FeedPostType,
  w: WordItem,
  pool: WordItem[],
  rng: () => number = () => FeedState.nextRand(),
  index?: FeedGenerationIndex,
): FeedPost | null {
  if (
    !index?.validFormatsByWord.get(w.id)?.includes(type) &&
    !isWordValidForFormat(w, type, pool, index)
  ) {
    return null;
  }

  const postId = `post_${++FeedState.seq}_${w.id}_${type}`;
  const term = wordTerm(w);
  const meaning = feedMeaning(w);

  switch (type) {
    case 'discovery': {
      const pairs = collectWordExamplePairs(w, false);
      const chosenEx = pairs.length
        ? pairs[Math.floor(rng() * pairs.length)]
        : undefined;

      return {
        ...buildBasePost(postId, type, w, false, chosenEx?.en),
        discovery: {
          word: w.word,
          ipa: w.ipa || '',
          ipaUs: w.ipa_us || '',
          pos: w.pos || '',
          cefr: w.cefr || '',
          vi: meaning,
          defEn: w.def_en ? String(w.def_en).trim() : undefined,
          example: chosenEx?.en,
          exampleVi: chosenEx?.vi || undefined,
          grammarCore: ['grammar', 'gcard'].includes(w.type)
            ? w.core || w.note || undefined
            : undefined,
          grammarForms: ['grammar', 'gcard'].includes(w.type)
            ? (w.form || []).filter(form => form.formula).slice(0, 3)
            : undefined,
        },
      };
    }

    case 'guess_meaning': {
      const grammarExercise =
        ['grammar', 'gcard'].includes(w.type) ? getGrammarMcq(w) : undefined;
      const options = grammarExercise
        ? grammarExerciseChoices(w, grammarExercise, pool, rng, index)
        : buildQuizOptions(
            meaning,
            pickRealDistractors(w, 2, 'vi', pool, rng, index),
            rng,
          );
      if (!options) return null;

      const pairs = collectWordExamplePairs(w, false);
      const ex = pairs[0];

      return {
        ...buildBasePost(postId, type, w, false, ex?.en),
        guessMeaning: {
          word: w.word,
          ipa: w.ipa || '',
          pos: w.pos || '',
          prompt: grammarExercise?.q,
          options,
          correctAnswer: grammarExercise?.answer || meaning,
          explain:
            grammarExercise?.explain ||
            `“${w.word}” (${w.pos || 'từ vựng'}) có nghĩa là “${meaning}”.`,
          example: ex?.en,
          exampleVi: ex?.vi || undefined,
        },
      };
    }

    case 'social_poll': {
      const clozes = getClozeCandidates(w, true);
      if (!clozes.length) return null;

      const chosen = clozes[Math.floor(rng() * clozes.length)];
      const [before, expectedWord, after] = chosen.parts;

      const wrongs = pickRealDistractors(w, 2, 'word', pool, rng, index);
      const options = buildQuizOptions(expectedWord, wrongs, rng);
      if (!options) return null;

      return {
        ...buildBasePost(postId, type, w, true, chosen.en),
        socialPoll: {
          before,
          after,
          expectedWord,
          options,
          sentenceVi: chosen.vi,
          explain: `Đáp án đúng là “${expectedWord}” — ${meaning}.`,
        },
      };
    }

    case 'micro_context': {
      const cp = w.contextPack;
      const ipa = w.ipa || '';
      const pos = w.pos || '';

      const collocations = getValidCollocations(w).map(c => ({
        en: c.en,
        vi: c.vi,
      }));

      const grammarNote = w.grammar?.[0]
        ? `${w.grammar[0].pattern || ''}: ${w.grammar[0].vi || ''}`
        : undefined;

      if (cp && cp.text) {
        const q0 = cp.questions?.[0];
        const splitSentences = cp.text
          .split(/(?<=[.!?])\s+/)
          .filter(Boolean);
        const validQuiz = q0 ? validateContextQuiz(q0) : undefined;

        return {
          ...buildBasePost(postId, type, w, false, cp.text),
          microContext: {
            word: w.word,
            ipa,
            ipaUs: w.ipa_us || '',
            pos,
            cefr: w.cefr || '',
            vi: cp.vi || meaning,
            text: cp.text,
            textVi: cp.vi || meaning,
            sentences:
              splitSentences.length >= 2 ? splitSentences : [cp.text],
            source: 'ai',
            variantIdx: 1,
            targetTerm: term,
            grammarNote: cp.grammarNote || grammarNote,
            quiz: validQuiz,
            collocations,
          },
        };
      }

      const pairs = collectWordExamplePairs(w, false);
      const selectedPairs = pairs.slice(0, 3);
      const fallbackEn = `In everyday communication, people often use "${term}" when expressing ideas related to ${meaning}.`;
      const combinedEn = selectedPairs.length
        ? selectedPairs.map(p => p.en).join(' ')
        : fallbackEn;
      const combinedVi =
        selectedPairs
          .map(p => p.vi)
          .filter(Boolean)
          .join(' ') || meaning;

      const wrongs = pickRealDistractors(w, 2, 'vi', pool, rng, index);
      const quizOptions = buildQuizOptions(meaning, wrongs, rng);

      return {
        ...buildBasePost(postId, type, w, false, combinedEn),
        microContext: {
          word: w.word,
          ipa,
          ipaUs: w.ipa_us || '',
          pos,
          cefr: w.cefr || '',
          vi: combinedVi || meaning,
          text: combinedEn,
          textVi: combinedVi || meaning,
          sentences: selectedPairs.length
            ? selectedPairs.map(p => p.en)
            : [fallbackEn],
          source: 'card',
          variantIdx: 0,
          targetTerm: term,
          grammarNote,
          quiz: quizOptions
            ? {
                q: `Trong đoạn ngữ cảnh trên, từ mục tiêu “${term}” mang nghĩa gì?`,
                options: quizOptions,
                answer: meaning,
                explain: `“${term}” (${pos || 'từ vựng'}) mang nghĩa “${meaning}” trong ngữ cảnh này.`,
              }
            : undefined,
          collocations,
        },
      };
    }

    case 'collocation': {
      const rows = getValidCollocations(w);
      if (!rows.length) return null;

      const ex = collectWordExamplePairs(w, false)[0];

      return {
        ...buildBasePost(postId, type, w, false, ex?.en),
        collocation: { rows },
      };
    }

    case 'comparison': {
      const cmp = getValidComparisonData(w);
      if (
        cmp.synonyms.length + cmp.antonyms.length + cmp.family.length ===
        0
      ) {
        return null;
      }

      const ex = collectWordExamplePairs(w, false)[0];

      return {
        ...buildBasePost(postId, type, w, false, ex?.en),
        comparison: {
          word: w.word,
          pos: w.pos || '',
          vi: w.vi || meaning,
          defEn: w.def_en ? String(w.def_en).trim() : undefined,
          register: w.register ? String(w.register).trim() : undefined,
          ...cmp,
        },
      };
    }

    case 'listening': {
      const wrongs = pickRealDistractors(w, 2, 'word', pool, rng, index);
      const options = buildQuizOptions(term, wrongs, rng);
      if (!options) return null;

      const ex = collectWordExamplePairs(w, false)[0];

      return {
        ...buildBasePost(postId, type, w, true, ex?.en),
        listening: {
          promptText: term,
          targetWord: w.word,
          targetIpa: w.ipa || '',
          targetPos: w.pos || '',
          targetVi: w.vi || meaning,
          options,
          example: ex?.en,
          exampleVi: ex?.vi || undefined,
        },
      };
    }

    case 'fill_blank': {
      const grammarExercise =
        ['grammar', 'gcard'].includes(w.type) ? getGrammarCloze(w) : undefined;
      if (grammarExercise) {
        const question = String(grammarExercise.q || '').trim();
        const answer = String(grammarExercise.answer || '').trim();
        const marker = /_{2,}|\.{3}|…/;
        const markerMatch = marker.exec(question);
        const answerPattern = new RegExp(
          `\\b${answer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`,
          'i',
        );
        const answerMatch = markerMatch ? null : answerPattern.exec(question);
        const splitAt = markerMatch || answerMatch;
        const before = splitAt
          ? question.slice(0, splitAt.index)
          : `${question} `;
        const after = splitAt
          ? question.slice(splitAt.index + splitAt[0].length)
          : '';
        return {
          ...buildBasePost(postId, type, w, true),
          fillBlank: {
            before,
            after,
            expectedWord: answer,
            acceptedAnswers: [...new Set([answer, ...(grammarExercise.accept || [])])],
            hintPos: w.pos || 'ngữ pháp',
            hintFirstLetter: answer.slice(0, 1).toLowerCase(),
            hintMeaning: feedMeaning(w),
            sentenceVi: feedMeaning(w),
            explain: grammarExercise.explain || feedMeaning(w),
          },
        };
      }
      const clozes = getClozeCandidates(w, true);
      if (!clozes.length) return null;

      const chosen = clozes[Math.floor(rng() * clozes.length)];
      const [before, expectedWord, after] = chosen.parts;
      const acceptedAnswers = [
        ...new Set([expectedWord, term, w.word].filter(Boolean)),
      ];

      return {
        ...buildBasePost(postId, type, w, true, chosen.en),
        fillBlank: {
          before,
          after,
          expectedWord,
          acceptedAnswers,
          hintPos: w.pos || '',
          hintFirstLetter: expectedWord.slice(0, 1).toLowerCase(),
          hintMeaning: meaning,
          sentenceVi: chosen.vi,
          explain: `Từ cần điền là “${expectedWord}” (${w.vi || meaning}).`,
        },
      };
    }

    case 'common_mistakes': {
      const mistakes = getValidMistakes(w);
      if (!mistakes.length) return null;

      const chosen = mistakes[Math.floor(rng() * mistakes.length)];
      const grammarExercise = (w.exercises || []).some(
        exercise => exercise.kind === 'fix' && exercise.q === chosen.wrong,
      );
      const options = seededShuffle(
        [
          { text: chosen.right, isCorrect: true },
          { text: chosen.wrong, isCorrect: false },
        ],
        rng,
      );

      const ex = collectWordExamplePairs(w, false)[0];

      return {
        ...buildBasePost(postId, type, w, false, ex?.en),
        commonMistakes: {
          targetWord: w.word,
          prompt:
            grammarExercise && ['grammar', 'gcard'].includes(w.type)
              ? 'Chọn câu sửa lỗi ngữ pháp đúng:'
              : undefined,
          options,
          why: chosen.why,
        },
      };
    }

    case 'smart_review': {
      const retr = FSRS.retr(w.srs, now());
      const retrievabilityPct =
        retr === null ? null : Math.round(retr * 100);

      const modes: Array<{
        mode: 'meaning' | 'recognize' | 'use';
        q: string;
      }> = [
        {
          mode: 'meaning',
          q: 'Bạn còn nhớ chính xác nghĩa tiếng Việt của từ này không?',
        },
        {
          mode: 'recognize',
          q: 'Bạn có nhận ra cách phát âm và ngữ cảnh dùng của từ này không?',
        },
        {
          mode: 'use',
          q: 'Bạn có thể tự đặt một câu ngắn hoàn chỉnh với từ này không?',
        },
      ];

      const picked = modes[Math.floor(rng() * modes.length)];
      const ex = collectWordExamplePairs(w, false)[0];
      const tip =
        w.memory?.story || w.memory?.sound || w.mnemonic || undefined;

      return {
        ...buildBasePost(postId, type, w, false, ex?.en),
        smartReview: {
          mode: picked.mode,
          promptQuestion: picked.q,
          word: w.word,
          ipa: w.ipa || '',
          pos: w.pos || '',
          vi: w.vi || meaning,
          example: ex?.en,
          exampleVi: ex?.vi || undefined,
          mySentence: w.mysentence
            ? String(w.mysentence).trim()
            : undefined,
          memoryTip: tip ? String(tip).trim() : undefined,
          retrievabilityPct,
        },
      };
    }
  }
}

/* ================= Pool Filtering & Weighted Random Sampling ================= */

export function getFilteredFeedWords(
  filter: FeedFilter,
  navMode: FeedNavMode = 'foryou',
  deckId: string = 'all',
  generationIndex?: FeedGenerationIndex,
): WordItem[] {
  const allLex =
    generationIndex?.allLexical ||
    wordsInFeedScope('all').filter(
      w => isFeedableWord(w) && Boolean(String(w.word || '').trim()),
    );
  const index = generationIndex || createFeedGenerationIndex(allLex);
  const base = wordsInFeedScope(deckId || 'all').filter(
    w => isFeedableWord(w) && Boolean(String(w.word || '').trim()),
  );

  let list = base;

  if (filter === 'starred') {
    list = base.filter(w => w.starred === true);
  } else if (filter === 'hard') {
    list = base.filter(
      w =>
        (w.lapses || 0) > 0 ||
        (w.srs?.lapses || 0) > 0 ||
        Boolean(w.feedFuzzy),
    );
  } else if (filter === 'due') {
    list = base.filter(w => isDue(w));
  }

  // Khi đang chọn 1 bộ từ cụ thể (deckId !== 'all'), cho phép hiển thị cả từ mới lẫn từ đã học
  if (navMode === 'review') {
    list = list.filter(
      w =>
        (w.srs?.reps || 0) > 0 ||
        (w.srs?.state || 0) > 0 ||
        Boolean(w.srs?.last) ||
        isDue(w),
    );
  }

  const eligible: WordItem[] = [];
  let availableCount = 0;
  for (const word of list) {
    const formats = getValidFormatsForWord(
      word,
      base,
      navMode,
      filter,
      index,
    );
    if (!formats.length) continue;
    eligible.push(word);
    availableCount += formats.length;
  }
  index.availableCount = availableCount;
  return eligible;
}

export function countAvailableSessionPosts(
  filter: FeedFilter,
  navMode: FeedNavMode = 'foryou',
  deckId: string = 'all',
): number {
  const allLex = wordsInFeedScope('all').filter(
    w => isFeedableWord(w) && Boolean(String(w.word || '').trim()),
  );
  const index = createFeedGenerationIndex(allLex);
  getFilteredFeedWords(filter, navMode, deckId, index);
  return index.availableCount || 0;
}

export function computeWordWeight(
  w: WordItem,
  navMode: FeedNavMode,
  t = now(),
): number {
  const fuzzy = FeedState.fuzzyQueue.get(w.id);
  if (fuzzy && fuzzy.countdown <= 0) {
    return 1200;
  }

  const s = w.srs;
  const lapses = s?.lapses || 0;
  const retr = FSRS.retr(s, t);
  const due = isDue(w, t);
  const isNew = !s || !s.state;

  let weight = 12;

  if (
    lapses >= 2 ||
    s?.leech ||
    (lapses > 0 && (s?.d || 0) >= 7)
  ) {
    weight = 92 + Math.min(40, lapses * 10);
  } else if (retr !== null && retr < 0.85) {
    weight = 64 + Math.round((1 - retr) * 40);
  } else if (due) {
    weight = 52;
  } else if (w.starred) {
    weight = 38;
  } else if (isNew) {
    weight = 28;
  }

  if (w.starred && weight > 38) {
    weight += 12;
  }

  if (navMode === 'discover') {
    if (isNew) weight += 28;
    if ((s?.reps || 0) <= 2) weight += 12;
  } else if (navMode === 'review') {
    if (due) weight += 30;
    if (retr !== null && retr < 0.9) weight += 24;
  } else if (navMode === 'challenge') {
    if (due || lapses > 0) weight += 18;
  }

  return Math.max(1, weight);
}

function weightedPick<T>(
  items: { item: T; weight: number }[],
  rng: () => number,
): T | null {
  if (!items.length) return null;

  let total = 0;
  for (const x of items) {
    total += Math.max(0, x.weight);
  }

  if (total <= 0) {
    return items[Math.floor(rng() * items.length)].item;
  }

  let r = rng() * total;
  for (const x of items) {
    r -= Math.max(0, x.weight);
    if (r <= 0) {
      return x.item;
    }
  }

  return items[items.length - 1].item;
}

function pickFormatForWord(
  unusedFormats: FeedPostType[],
  recentTypes: FeedPostType[],
  navMode: FeedNavMode,
  forbiddenType: FeedPostType | undefined,
  rng: () => number,
): FeedPostType | null {
  let pool = unusedFormats.filter(f => f !== forbiddenType);
  if (!pool.length) {
    pool = [...unusedFormats];
  }
  if (!pool.length) return null;

  const prev = recentTypes[recentTypes.length - 1];
  const nonPrev = pool.filter(f => f !== prev);
  if (nonPrev.length > 0) {
    pool = nonPrev;
  }

  const recentWindow = recentTypes.slice(-6);
  const counts = new Map<FeedPostType, number>();
  for (const t of recentWindow) {
    counts.set(t, (counts.get(t) || 0) + 1);
  }

  const weighted = pool.map(fmt => {
    const used = counts.get(fmt) || 0;
    let weight = 10 / (1 + used * 2.2);

    if (
      navMode === 'discover' &&
      ['discovery', 'micro_context', 'collocation', 'comparison'].includes(fmt)
    ) {
      weight *= 1.45;
    } else if (
      navMode === 'review' &&
      ['smart_review', 'fill_blank', 'common_mistakes'].includes(fmt)
    ) {
      weight *= 1.5;
    } else if (navMode === 'challenge' && QUIZ_POST_TYPES.has(fmt)) {
      weight *= 1.3;
    }

    return { item: fmt, weight };
  });

  return weightedPick(weighted, rng);
}

/* ================= Feed Batch Generation ================= */

export interface FeedBatchResult {
  posts: FeedPost[];
  exhausted: boolean;
}

export function generateFeedBatch(
  existingPosts: FeedPost[],
  filter: FeedFilter,
  batchSize = 6,
  navMode: FeedNavMode = 'foryou',
  deckId: string = 'all',
): FeedBatchResult {
  const allLexical = wordsInFeedScope('all').filter(
    w => isFeedableWord(w) && Boolean(String(w.word || '').trim()),
  );
  const sourceWords = wordsInFeedScope(deckId).filter(
    w => isFeedableWord(w) && Boolean(String(w.word || '').trim()),
  );
  const generationIndex = createFeedGenerationIndex(allLexical);
  const eligibleWords = getFilteredFeedWords(
    filter,
    navMode,
    deckId,
    generationIndex,
  );

  if (!eligibleWords.length) {
    return { posts: [], exhausted: true };
  }

  const recentTypes: FeedPostType[] = existingPosts.length
    ? existingPosts.slice(-6).map(p => p.type)
    : [...FeedState.recentTypes.slice(-6)];

  const recentIds: string[] = existingPosts.length
    ? existingPosts.slice(-6).map(p => p.wordId)
    : [...FeedState.recentWordIds.slice(-6)];

  const newPosts: FeedPost[] = [];
  const tNow = now();
  const remainingCandidates = eligibleWords
    .map(w => ({
      w,
      unused: getValidFormatsForWord(
        w,
        sourceWords,
        navMode,
        filter,
        generationIndex,
      ).filter(fmt => !FeedState.seenPairs.has(`${w.id}:${fmt}`)),
    }))
    .filter(candidate => candidate.unused.length > 0);

  for (let i = 0; i < Math.min(MAX_ATTEMPTS, Math.max(0, Math.floor(batchSize))); i++) {
    if (newPosts.length > 0 || existingPosts.length > 0) {
      FeedState.advanceFuzzyOnPostGenerated();
    }

    const candidates = remainingCandidates.filter(c => c.unused.length > 0);

    if (!candidates.length) {
      return { posts: newPosts, exhausted: true };
    }

    const cooldown = Math.min(4, Math.max(0, Math.floor(candidates.length * 0.55)));
    const blockedRecent = new Set(
      cooldown > 0 ? recentIds.slice(-cooldown) : [],
    );

    const nonRecent = candidates.filter(c => {
      const fuzzy = FeedState.fuzzyQueue.get(c.w.id);
      if (fuzzy && fuzzy.countdown <= 0) {
        return true;
      }
      return !blockedRecent.has(c.w.id);
    });

    const activeCandidates = nonRecent.length ? nonRecent : candidates;
    const weightedWords = activeCandidates.map(c => ({
      item: c,
      weight: computeWordWeight(c.w, navMode, tNow),
    }));

    const chosen = weightedPick(weightedWords, () => FeedState.nextRand());
    if (!chosen) break;

    const fuzzyEntry = FeedState.fuzzyQueue.get(chosen.w.id);
    const forbiddenType =
      fuzzyEntry && fuzzyEntry.countdown <= 0 ? fuzzyEntry.lastType : undefined;

    const chosenFormat = pickFormatForWord(
      chosen.unused,
      recentTypes,
      navMode,
      forbiddenType,
      () => FeedState.nextRand(),
    );
    if (!chosenFormat) break;

    const post = buildFeedPostForType(
      chosenFormat,
      chosen.w,
      sourceWords,
      () => FeedState.nextRand(),
      generationIndex,
    );
    chosen.unused = chosen.unused.filter(fmt => fmt !== chosenFormat);

    if (!post) {
      FeedState.seenPairs.add(`${chosen.w.id}:${chosenFormat}`);
      continue;
    }

    if (fuzzyEntry && fuzzyEntry.countdown <= 0) {
      FeedState.fuzzyQueue.delete(chosen.w.id);
    }

    FeedState.seenPairs.add(`${chosen.w.id}:${chosenFormat}`);
    newPosts.push(post);

    recentTypes.push(chosenFormat);
    recentIds.push(chosen.w.id);

    FeedState.recentTypes = recentTypes.slice(-8);
    FeedState.recentWordIds = recentIds.slice(-8);
  }

  const hasMore = remainingCandidates.some(candidate => candidate.unused.length > 0);

  return { posts: newPosts, exhausted: !hasMore };
}