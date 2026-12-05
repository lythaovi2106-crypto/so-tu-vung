
import { GK, GK_ORDER, ITEM_TYPES } from './sampleData';
import {
  AICFG,
  DK,
  GR,
  S,
  S_,
  addLog,
  createDeck,
  distractors,
  findByWord,
  makeWord,
  persistWord,
  registerProviderSample,
  render,
  saveProfile,
  toast,
} from './store';
import type { ContextPack, DeckItem, WordItem } from './types';
import {
  norm,
  now,
  phraseCore,
  sanitizeSvg,
  shortVi,
  shuffle,
  termRegex,
} from './utils';

/* =========================================================
   1. PROVIDER CONFIGURATION
========================================================= */

type AIProvider = 'gemini' | 'anthropic' | 'none';

interface AIResponse {
  text: string;
  truncated?: boolean;
}

interface AIError {
  code: string;
  message: string;
}

interface AIRequestOptions {
  tier?: string;
  signal?: AbortSignal;
  onText?: (text: string) => void;
  generationConfig?: {
    responseMimeType?: string;
    temperature?: number;
    maxOutputTokens?: number;
  };
}

const DEFAULT_GEMINI_MODEL = 'gemini-flash-latest';
const DEFAULT_ANTHROPIC_MODEL = 'claude-haiku-4-5';

const MAX_PROMPT_LENGTH = 30000;
const AI_CACHE_PREFIX = 'sotuvung:ai-cache:v1:';

function aiCacheKey(kind: string, input: string): string {
  let hash = 2166136261;
  const source = `${kind}:${input}`;
  for (let index = 0; index < source.length; index++) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return AI_CACHE_PREFIX + kind + ':' + (hash >>> 0).toString(36);
}

function readAICache<T>(kind: string, input: string): T | undefined {
  try {
    const value = localStorage.getItem(aiCacheKey(kind, input));
    return value ? JSON.parse(value) as T : undefined;
  } catch {
    return undefined;
  }
}

function writeAICache(kind: string, input: string, value: unknown): void {
  try {
    const serialized = JSON.stringify(value);
    if (serialized.length <= 100000) {
      localStorage.setItem(aiCacheKey(kind, input), serialized);
    }
  } catch {
    // Caching is optional; quota and privacy-mode failures should not block AI.
  }
}

export const aiOn = (): boolean => {
  const config = AICFG();
  return !!(
    config.key &&
    config.provider !== 'none' &&
    S.caps.sample
  );
};

export const aiHint = (): string =>
  'Chưa cài AI. Vào Cài đặt → AI để nhập API key Gemini hoặc Claude.';

function makeAIError(code: string, message: string): AIError {
  return { code, message };
}

function cleanString(value: unknown, maxLength = 10000): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

function isRecord(value: unknown): value is Record<string, any> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function safeArray<T = any>(value: unknown): T[] {
  return Array.isArray(value) ? value : [];
}

function uniqueStrings(values: unknown[], limit = 20): string[] {
  const result: string[] = [];

  for (const value of values) {
    const item = cleanString(value, 500);

    if (!item) continue;

    if (result.some(existing => norm(existing) === norm(item))) {
      continue;
    }

    result.push(item);

    if (result.length >= limit) break;
  }

  return result;
}

function parseAIJson<T = any>(text: string): T {
  const raw = cleanString(text, 100000);

  if (!raw) {
    throw new Error('AI trả về nội dung trống.');
  }

  const start = Math.min(
    ...[raw.indexOf('{'), raw.indexOf('[')].filter(index => index >= 0),
  );
  if (!Number.isFinite(start)) throw new Error('AI chưa trả về JSON hợp lệ.');
  const candidate = extractJsonContainer(raw, start);
  const repaired = stripTrailingJsonCommas(candidate);
  try {
    return JSON.parse(repaired) as T;
  } catch (error) {
    if (repaired.startsWith('[')) {
      const recovered = extractJsonObjects(repaired);
      if (recovered.length) return recovered as T;
    }
    throw error;
  }
}

function extractJsonContainer(text: string, start: number): string {
  const stack: string[] = [];
  let quoted = false;
  let escaped = false;
  let end = text.length;

  for (let index = start; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') quoted = false;
      continue;
    }
    if (char === '"') {
      quoted = true;
      continue;
    }
    if (char === '{' || char === '[') stack.push(char === '{' ? '}' : ']');
    else if (char === '}' || char === ']') {
      if (stack.pop() !== char) break;
      if (!stack.length) {
        end = index + 1;
        return text.slice(start, end);
      }
    }
  }

  return text.slice(start, end) + (quoted ? '"' : '') + stack.reverse().join('');
}

function stripTrailingJsonCommas(text: string): string {
  let output = '';
  let quoted = false;
  let escaped = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      output += char;
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') quoted = false;
      continue;
    }
    if (char === '"') {
      quoted = true;
      output += char;
    } else if (char === ',') {
      let next = index + 1;
      while (/\s/.test(text[next] || '')) next++;
      if (text[next] !== '}' && text[next] !== ']') output += char;
    } else {
      output += char;
    }
  }
  return output;
}

function extractJsonObjects(text: string): unknown[] {
  const values: unknown[] = [];
  for (let index = 1; index < text.length; index++) {
    if (text[index] !== '{') continue;
    const objectText = extractJsonContainer(text, index);
    try {
      values.push(JSON.parse(stripTrailingJsonCommas(objectText)));
      index += objectText.length - 1;
    } catch {
      const close = objectText.lastIndexOf('}');
      if (close > 0) index += close;
    }
  }
  return values;
}

function providerErrorMessage(status: number, message: string): AIError {
  if (status === 401 || status === 403) {
    return makeAIError(
      'invalid_key',
      'API key không hợp lệ hoặc chưa có quyền sử dụng model này.',
    );
  }

  if (status === 429) {
    return makeAIError(
      'rate_limited',
      'AI đang bận hoặc API key đã hết hạn mức sử dụng. Em thử lại sau nhé.',
    );
  }

  if (status === 400) {
    return makeAIError(
      'bad_request',
      message || 'Yêu cầu gửi đến AI không hợp lệ.',
    );
  }

  if (status === 404) {
    return makeAIError(
      'model_not_found',
      message || 'Không tìm thấy model AI. Kiểm tra lại tên model.',
    );
  }

  return makeAIError(
    'provider_error',
    message || `Dịch vụ AI trả về lỗi HTTP ${status}.`,
  );
}

/* =========================================================
   2. DIRECT PROVIDER REQUEST
========================================================= */

export async function providerSample(
  prompt: string,
  opts: {
    signal?: AbortSignal;
    onText?: (text: string) => void;
    generationConfig?: AIRequestOptions['generationConfig'];
  } = {},
): Promise<AIResponse> {
  const config = AICFG();

  const provider = config.provider as AIProvider;
  const key = cleanString(config.key, 1000);

  if (!key || provider === 'none') {
    throw makeAIError('not_available', 'Chưa cài đặt AI.');
  }

  if (provider !== 'gemini' && provider !== 'anthropic') {
    throw makeAIError('provider_error', 'Nhà cung cấp AI không được hỗ trợ.');
  }

  const input = cleanString(prompt, MAX_PROMPT_LENGTH);

  if (!input) {
    throw makeAIError('bad_request', 'Nội dung yêu cầu đang trống.');
  }

  if (opts.signal?.aborted) {
    throw makeAIError('aborted', 'Yêu cầu đã bị hủy.');
  }

  let response: Response;

  try {
    if (provider === 'gemini') {
      const model = cleanString(config.model, 150) || DEFAULT_GEMINI_MODEL;

      response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          signal: opts.signal,
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': key,
          },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [{ text: input }],
              },
            ],
            generationConfig: {
              temperature: opts.generationConfig?.temperature ?? 0.5,
              maxOutputTokens: opts.generationConfig?.maxOutputTokens ?? 8192,
              ...(opts.generationConfig?.responseMimeType
                ? { responseMimeType: opts.generationConfig.responseMimeType }
                : {}),
            },
          }),
        },
      );
    } else {
      const model = cleanString(config.model, 150) || DEFAULT_ANTHROPIC_MODEL;

      response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        signal: opts.signal,
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({
          model,
          max_tokens: 8192,
          messages: [
            {
              role: 'user',
              content: input,
            },
          ],
        }),
      });
    }
  } catch (error: any) {
    if (error?.name === 'AbortError') {
      throw makeAIError('aborted', 'Yêu cầu đã bị hủy.');
    }

    throw makeAIError(
      'network_error',
      'Không kết nối được tới dịch vụ AI. Kiểm tra Internet và thử lại.',
    );
  }

  let payload: any;

  try {
    payload = await response.json();
  } catch {
    payload = {};
  }

  if (!response.ok) {
    const message = cleanString(
      payload?.error?.message || payload?.message,
      300,
    );

    throw providerErrorMessage(response.status, message);
  }

  let result = '';
  let truncated = false;

  if (provider === 'gemini') {
    const candidate = payload?.candidates?.[0];

    if (candidate?.finishReason === 'SAFETY') {
      throw makeAIError(
        'safety_block',
        'AI không thể xử lý nội dung này.',
      );
    }

    const parts = safeArray(candidate?.content?.parts);

    result = parts
      .filter((part: any) => part && !part.thought)
      .map((part: any) => cleanString(part.text))
      .filter(Boolean)
      .join('\n');

    truncated = candidate?.finishReason === 'MAX_TOKENS';

    if (!result && payload?.promptFeedback?.blockReason) {
      throw makeAIError(
        'safety_block',
        'Yêu cầu bị hệ thống AI từ chối xử lý.',
      );
    }
  } else {
    result = safeArray(payload?.content)
      .filter((block: any) => block?.type === 'text')
      .map((block: any) => cleanString(block.text))
      .filter(Boolean)
      .join('\n');

    truncated = payload?.stop_reason === 'max_tokens';
  }

  if (!result) {
    throw makeAIError(
      'empty_response',
      'AI không trả về nội dung. Em thử lại nhé.',
    );
  }

  opts.onText?.(result);

  return {
    text: result,
    truncated,
  };
}

registerProviderSample(providerSample);

/* =========================================================
   3. GEMINI MODEL DISCOVERY
========================================================= */

export async function listGeminiModels(key: string): Promise<string[]> {
  const apiKey = cleanString(key, 1000);

  if (!apiKey) {
    throw new Error('API key đang trống.');
  }

  let response: Response;

  try {
    response = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200',
      {
        headers: {
          'x-goog-api-key': apiKey,
        },
      },
    );
  } catch {
    throw new Error('Không kết nối được tới Gemini.');
  }

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      payload?.error?.message || `Gemini HTTP ${response.status}`,
    );
  }

  return safeArray(payload?.models)
    .filter((model: any) =>
      safeArray(model?.supportedGenerationMethods).includes('generateContent'),
    )
    .map((model: any) =>
      cleanString(model?.name).replace(/^models\//, ''),
    )
    .filter((name: string) =>
      /gemini/i.test(name) &&
      !/(image|tts|audio|live|embedding|veo|imagen|robotics|computer)/i.test(name),
    );
}

export function pickGeminiModel(list: string[]): string {
  const score = (name: string): number => {
    const n = name.toLowerCase();

    return (
      (/flash/.test(n) ? 100 : /pro/.test(n) ? 40 : 0) -
      (/lite/.test(n) ? 30 : 0) -
      (/preview|exp/.test(n) ? 10 : 0) +
      (/latest/.test(n) ? 5 : 0) +
      (parseFloat((n.match(/(\d+(?:\.\d+)?)/) || [])[1] || '0') || 0)
    );
  };

  return (
    [...safeArray<string>(list)].sort((a, b) => score(b) - score(a))[0] ||
    DEFAULT_GEMINI_MODEL
  );
}

/* =========================================================
   4. COMMON AI REQUEST
========================================================= */

export async function askAI(
  prompt: string,
  opts: AIRequestOptions = {},
): Promise<AIResponse> {
  if (!S.caps.sample) {
    throw makeAIError('not_available', aiHint());
  }

  try {
    return await S.caps.sample(prompt, {
      modelTier: opts.tier || 'default',
      cache: false,
      signal: opts.signal,
      onText: opts.onText,
      generationConfig: opts.generationConfig,
    });
  } catch (error: any) {
    const code = error?.code || 'provider_error';
    const message = cleanString(error?.message, 300);

    if (code === 'not_granted') {
      toast('Em chưa cấp quyền sử dụng AI.', 'err');
    } else if (code === 'rate_limited') {
      toast('AI đang bận hoặc đã hết lượt sử dụng. Thử lại sau nhé.', 'err');
    } else if (code === 'invalid_key') {
      toast('API key không hợp lệ. Kiểm tra lại trong Cài đặt AI.', 'err');
    } else if (code === 'network_error') {
      toast('Không kết nối được AI. Kiểm tra Internet.', 'err');
    } else if (code !== 'aborted') {
      toast('AI báo lỗi: ' + (message || 'Không xác định').slice(0, 150), 'err');
    }

    throw error;
  }
}

export interface AIExplainNodeInput {
  title: string;
  context: string;
  summary: string;
  examples: string[];
  pitfalls: string[];
}

export interface AIChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AIChatNodeInput extends AIExplainNodeInput {
  history: AIChatTurn[];
  question: string;
}

export async function aiExplainNode(input: AIExplainNodeInput): Promise<string> {
  if (!aiOn()) {
    throw makeAIError('not_available', aiHint());
  }

  const prompt = `Bạn là gia sư tiếng Anh giảng bằng tiếng Việt, ngắn gọn, chính xác và thân thiện.
Giải thích chủ điểm "${cleanString(input.title, 180)}".
Ngữ cảnh trong sổ tay: ${cleanString(input.context, 1000)}
Tóm tắt có sẵn: ${cleanString(input.summary, 1800)}
Ví dụ/cách dùng có sẵn: ${input.examples.map(item => cleanString(item, 500)).filter(Boolean).join('\n') || 'Chưa có ví dụ.'}
Bẫy/lỗi có sẵn: ${input.pitfalls.map(item => cleanString(item, 400)).filter(Boolean).join('\n') || 'Chưa có lỗi ghi chú.'}

Trả lời bằng tiếng Việt, tối đa 130 từ, theo đúng ba mục:
1. Hiểu bản chất trong một câu bằng ví dụ đời thường dễ nhớ.
2. Cách dùng và một ví dụ thực tế bằng tiếng Anh kèm bản dịch tiếng Việt.
3. Mẹo phân biệt hoặc bẫy thường gặp; nếu không có bẫy cụ thể thì nói rõ điều cần chú ý.
Không bịa quy tắc, dữ kiện, ví dụ hoặc nghĩa không có căn cứ.`;

  const cached = readAICache<string>('grammar-explain', prompt);
  if (cached) return cached;
  const response = await askAI(prompt, { tier: 'fast' });
  const explanation = response.text.trim();
  if (!explanation) {
    throw makeAIError('empty_response', 'AI chưa trả về phần giảng giải.');
  }
  writeAICache('grammar-explain', prompt, explanation);
  return explanation;
}

export async function aiChatNode(input: AIChatNodeInput): Promise<string> {
  const question = cleanString(input.question, 2000);
  if (!question) {
    throw makeAIError('bad_request', 'Hãy nhập câu hỏi trước khi gửi.');
  }
  if (!aiOn()) {
    throw makeAIError('not_available', aiHint());
  }

  const history = input.history
    .slice(-8)
    .map(turn => {
      const speaker = turn.role === 'user' ? 'Người học' : 'Gia sư AI';
      return `${speaker}: ${cleanString(turn.content, 1500)}`;
    })
    .filter(turn => !turn.endsWith(': '))
    .join('\n');
  const prompt = `Bạn là gia sư tiếng Anh thân thiện, đang trò chuyện trực tiếp với một người học Việt Nam.
Trả lời câu hỏi hiện tại bằng tiếng Việt, giữ ví dụ tiếng Anh kèm bản dịch. Trả lời tự nhiên, ngắn gọn và bám đúng ngữ cảnh; không bịa quy tắc hay ví dụ.

Chủ điểm/thẻ: ${cleanString(input.title, 180)}
Ngữ cảnh trong sơ đồ: ${cleanString(input.context, 1000)}
Tóm tắt trên thẻ: ${cleanString(input.summary, 1800)}
Ví dụ/cách dùng đã có: ${input.examples.map(item => cleanString(item, 400)).filter(Boolean).join('\n') || 'Chưa có.'}
Mẹo/lỗi cần tránh: ${input.pitfalls.map(item => cleanString(item, 300)).filter(Boolean).join('\n') || 'Chưa có.'}

Lịch sử gần đây:
${history || 'Chưa có.'}

Câu hỏi mới:
${question}`;

  const response = await askAI(prompt, { tier: 'quick' });
  const answer = cleanString(response.text, 5000);
  if (!answer) {
    throw makeAIError('empty_response', 'Gia sư AI chưa trả về câu trả lời.');
  }
  return answer;
}

/* =========================================================
   5. VOCABULARY / PHRASE / GRAMMAR GENERATION
========================================================= */

const MEMORY_SCHEMA = `"memory": {
  "sound": "Mẹo liên tưởng âm thanh bằng tiếng Việt; để trống nếu không tự nhiên",
  "story": "Câu chuyện ngắn 1-2 câu bằng tiếng Việt giúp hình dung nghĩa",
  "roots": "Tiền tố, gốc từ, hậu tố hoặc nguồn gốc; để trống nếu không hữu ích",
  "confuse": "Các từ/cấu trúc dễ nhầm và cách phân biệt; để trống nếu không có"
}`;

const GEN_SCHEMAS: Record<string, string> = {
  word: `{
  "input": "original input",
  "type": "word",
  "word": "headword chuẩn",
  "pos": "noun (n) / verb (v) / adjective (adj)...",
  "ipa": "British IPA",
  "ipa_us": "American IPA",
  "syll": "syllables with stressed syllable in CAPITALS",
  "cefr": "A1|A2|B1|B2|C1|C2",
  "freq": "rất phổ biến|phổ biến|ít gặp",
  "register": "ghi chú sắc thái tiếng Việt",
  "vi": "nghĩa tiếng Việt",
  "def_en": "learner-friendly English definition",
  "core": "hình ảnh gốc liên kết các nghĩa hoặc để trống",
  "senses": [
    {
      "vi": "nghĩa",
      "def_en": "English definition",
      "example": "English example",
      "example_vi": "bản dịch"
    }
  ],
  "suggest": ["clue 1", "clue 2", "clue 3"],
  "example": "best natural example",
  "example_vi": "bản dịch",
  "synonyms": [],
  "antonyms": [],
  "synonym_sentences": [],
  "collocations": [
    {
      "en": "collocation",
      "vi": "nghĩa",
      "pat": "V + N",
      "diff": false,
      "note": ""
    }
  ],
  "family": [
    {
      "w": "word family member",
      "pos": "n|v|adj|adv",
      "vi": "nghĩa",
      "example": "example"
    }
  ],
  "grammar": [
    {
      "pattern": "usage pattern",
      "vi": "giải thích",
      "example": "example"
    }
  ],
  "mistakes": [
    {
      "wrong": "wrong English",
      "right": "correct English",
      "why": "giải thích"
    }
  ],
  "related": [],
  ${MEMORY_SCHEMA},
  "mnemonic": "same as memory.sound",
  "emoji": "emoji"
}`,
  phrase: `{
  "input": "original input",
  "type": "phrase",
  "word": "standard phrase or chunk",
  "pos": "cụm từ|thành ngữ|cụm động từ|mẫu câu|từ nối|câu giao tiếp",
  "cefr": "A1|A2|B1|B2|C1|C2",
  "register": "ghi chú văn nói/văn viết",
  "vi": "nghĩa tiếng Việt",
  "def_en": "English explanation",
  "func": "chức năng giao tiếp",
  "structure": "cấu trúc",
  "example": "best example",
  "example_vi": "bản dịch",
  "examples": [{"en": "example", "vi": "translation"}],
  "variations": [],
  "synonyms": [],
  "mistakes": [
    {
      "wrong": "wrong",
      "right": "correct",
      "why": "giải thích"
    }
  ],
  "suggest": ["clue 1", "clue 2", "clue 3"],
  ${MEMORY_SCHEMA},
  "emoji": "emoji"
}`,
  grammar: `{
  "input": "original input",
  "type": "grammar",
  "word": "grammar point name",
  "pos": "ngữ pháp",
  "cefr": "A1|A2|B1|B2|C1|C2",
  "vi": "tên tiếng Việt và mục đích",
  "core": "bản chất bằng hình ảnh hoặc dòng thời gian",
  "form": [{"label": "Khẳng định", "formula": "S + V"}],
  "uses": [
    {
      "when": "khi nào dùng",
      "example": "English example",
      "example_vi": "bản dịch"
    }
  ],
  "signals": [],
  "contrast": [
    {
      "vs": "cấu trúc dễ nhầm",
      "diff": "khác biệt",
      "a": "example A",
      "b": "example B"
    }
  ],
  "mistakes": [
    {
      "wrong": "wrong sentence",
      "right": "correct sentence",
      "why": "giải thích"
    }
  ],
  "example": "best example",
  "example_vi": "translation",
  "exercises": [
    {
      "kind": "mcq|cloze|fix|transform",
      "q": "question with ___",
      "options": [],
      "answer": "answer",
      "accept": [],
      "explain": "giải thích"
    }
  ],
  ${MEMORY_SCHEMA},
  "emoji": "emoji"
}`,
};

const GEN_RULES: Record<string, string> = {
  word: 'Explain concrete meanings, common collocations, word family, and typical mistakes made by Vietnamese learners.',
  phrase: 'Focus on communicative function, grammar, natural examples, and common mistakes.',
  grammar: 'Teach the underlying idea, forms, uses, contrasts, and unambiguous practice exercises.',
};

function normalizeType(type: string): string {
  return GEN_SCHEMAS[type] ? type : 'word';
}

export function buildGenPrompt(
  items: { word: string; context?: string }[],
  type = 'word',
): string {
  const kind = normalizeType(type);

  const validItems = safeArray(items)
    .filter(item => cleanString(item?.word))
    .slice(0, 30);

  const lines = validItems
    .map((item, index) => {
      const word = cleanString(item.word, 200);
      const context = cleanString(item.context, 500);

      return `${index + 1}. ${word}${context ? ` | context: ${context}` : ''}`;
    })
    .join('\n');

  return `You are an expert English-Vietnamese lexicographer and teacher.

${GEN_RULES[kind]}

For each input, create one complete study-card object using this schema:

${GEN_SCHEMAS[kind]}

Rules:
- Use accurate, natural English.
- Prefer frequent and practical information.
- If context is provided, prioritize the meaning used in that context.
- Never invent IPA, word origins, collocations, or grammatical rules.
- Use empty arrays or empty strings when information is uncertain.
- Keep explanations accessible to Vietnamese learners.
- Return ONLY a valid JSON array with exactly ${validItems.length} objects in the same order.

INPUTS:
${lines}`;
}

function normalizeGeneratedObject(
  value: any,
  type: string,
): any | null {
  if (!isRecord(value)) return null;

  const word = cleanString(value.word, 200);

  if (!word) return null;

  const result: any = {
    ...value,
    word,
    type: ITEM_TYPES[value.type as keyof typeof ITEM_TYPES] ? value.type : type,
    v: 2,
  };

  const arrayFields = [
    'suggest',
    'senses',
    'synonyms',
    'antonyms',
    'synonym_sentences',
    'collocations',
    'family',
    'grammar',
    'mistakes',
    'related',
    'examples',
    'variations',
    'form',
    'uses',
    'signals',
    'contrast',
    'exercises',
  ];

  for (const field of arrayFields) {
    if (!Array.isArray(result[field])) {
      result[field] = [];
    }
  }

  result.vi = cleanString(result.vi, 3000);
  result.pos = cleanString(result.pos, 100);
  result.ipa = cleanString(result.ipa, 100);
  result.ipa_us = cleanString(result.ipa_us, 100);
  result.def_en = cleanString(result.def_en, 1000);
  result.example = cleanString(result.example, 1000);
  result.example_vi = cleanString(result.example_vi, 1000);

  if (isRecord(result.memory)) {
    result.memory = {
      sound: cleanString(result.memory.sound, 500),
      story: cleanString(result.memory.story, 1000),
      roots: cleanString(result.memory.roots, 1000),
      confuse: cleanString(result.memory.confuse, 1000),
    };
  } else {
    result.memory = {
      sound: '',
      story: '',
      roots: '',
      confuse: '',
    };
  }

  return result;
}

export function parseGenResult(text: string, type = 'word'): any[] {
  const kind = normalizeType(type);
  const parsed = parseAIJson<any>(text);

  const data = Array.isArray(parsed) ? parsed : [parsed];

  return data
    .map(item => normalizeGeneratedObject(item, kind))
    .filter(Boolean);
}

export async function aiGenerate(
  items: { word: string; context?: string }[],
  type = 'word',
) {
  const validItems = safeArray(items)
    .filter(item => cleanString(item?.word))
    .slice(0, 30);

  if (!validItems.length) {
    throw new Error('Chưa có từ hoặc cụm từ để tạo thẻ.');
  }

  const result = await askAI(buildGenPrompt(validItems, type), {
    tier: 'default',
  });

  const parsed = parseGenResult(result.text, type);

  if (!parsed.length) {
    throw new Error('AI không tạo được dữ liệu thẻ hợp lệ.');
  }

  return parsed;
}

/* =========================================================
   6. IMAGE / MEMORY / TOPIC / EXTRACT
========================================================= */

export async function aiImage(w: WordItem): Promise<string> {
  const prompt = `Create a simple, friendly flat-style illustration for a Vietnamese English learner.

Target: "${w.word}"
Part of speech: "${w.pos || ''}"
Meaning: "${w.vi || ''}"

Output exactly ONE SVG element:
- xmlns="http://www.w3.org/2000/svg"
- viewBox="0 0 240 240"
- Use simple shapes only.
- No text, letters, numbers, scripts, external links, CSS, or animation.
- Do not include unsafe or misleading imagery.
- Output SVG code only.`;

  const result = await askAI(prompt, { tier: 'default' });
  const svg = sanitizeSvg(result.text);

  if (!svg || !/<svg[\s>]/i.test(svg)) {
    throw new Error('AI không tạo được hình SVG hợp lệ.');
  }

  return svg;
}

export async function aiMemory(w: WordItem) {
  const prompt = `You help a Vietnamese learner remember an English item.

Item: "${w.word}"
Part of speech: "${w.pos || ''}"
Meaning: "${w.vi || ''}"
Example: "${w.example || ''}"

Return ONLY JSON:
{
  "sound": "Vietnamese sound association connected to meaning",
  "story": "A vivid 1-2 sentence Vietnamese memory scene",
  "roots": "Useful morphology or origin, otherwise empty",
  "confuse": "Commonly confused items and how to distinguish them"
}

Do not invent etymology.`;

  const result = await askAI(prompt, { tier: 'quick' });
  const data = parseAIJson<any>(result.text);

  if (!isRecord(data)) {
    throw new Error('Dữ liệu ghi nhớ không hợp lệ.');
  }

  return {
    sound: cleanString(data.sound, 500),
    story: cleanString(data.story, 1000),
    roots: cleanString(data.roots, 1000),
    confuse: cleanString(data.confuse, 1000),
  };
}

export async function aiTopic(
  topic: string,
  level: string,
  n: number,
  exclude: string[],
  type = 'word',
) {
  const count = Math.max(1, Math.min(40, Math.floor(Number(n) || 10)));

  const what =
    type === 'grammar'
      ? 'grammar points'
      : type === 'phrase'
        ? 'useful phrases and sentence patterns'
        : 'English vocabulary items';

  const prompt = `Suggest ${count} ${what} for a Vietnamese learner.

Topic: "${cleanString(topic, 300)}"
Level: ${cleanString(level, 30) || 'B1'}

Prioritize high-frequency, practical, exam-relevant items.
Use standard base forms.
Avoid these items:
${uniqueStrings(safeArray(exclude), 300).join(', ') || '(none)'}

Return ONLY JSON array:
[
  {
    "word": "English item",
    "vi": "short Vietnamese meaning",
    "why": "short reason this item is useful"
  }
]`;

  const result = await askAI(prompt, { tier: 'default' });
  const data = parseAIJson<any>(result.text);

  if (!Array.isArray(data)) return [];

  return data
    .filter(item => isRecord(item) && cleanString(item.word))
    .slice(0, count)
    .map(item => ({
      word: cleanString(item.word, 200),
      vi: cleanString(item.vi, 500),
      why: cleanString(item.why, 300),
    }));
}

export async function aiExtract(text: string) {
  const source = cleanString(text, 6000);

  if (!source) {
    throw new Error('Văn bản đầu vào đang trống.');
  }

  const prompt = `From the English text below, identify up to 12 useful words or multi-word expressions for a Vietnamese learner.

Prefer B1-C1 items and standard base forms.
Do not include very basic words.
The context must be copied from the supplied text.
Do not invent sentences.

Return ONLY JSON array:
[
  {
    "word": "base form",
    "vi": "Vietnamese meaning in this context",
    "cefr": "B1|B2|C1|C2",
    "context": "original sentence containing the item"
  }
]

TEXT:
"""
${source}
"""`;

  const result = await askAI(prompt, { tier: 'quick' });
  const data = parseAIJson<any>(result.text);

  if (!Array.isArray(data)) return [];

  return data
    .filter(item =>
      isRecord(item) &&
      cleanString(item.word) &&
      cleanString(item.context),
    )
    .slice(0, 12)
    .map(item => ({
      word: cleanString(item.word, 200),
      vi: cleanString(item.vi, 500),
      cefr: cleanString(item.cefr, 10),
      context: cleanString(item.context, 1000),
    }));
}

/* =========================================================
   7. ASK / GRADE / COMPOSITION
========================================================= */

export async function aiAsk(w: WordItem, q: string): Promise<string> {
  const question = cleanString(q, 2000);

  if (!question) {
    throw new Error('Em chưa nhập câu hỏi.');
  }

  const prompt = `You are a friendly English teacher for a Vietnamese learner.

Answer in Vietnamese.
Keep English examples in English.
Be concise, clear, and practical.
Avoid unnecessary headings.

Word card:
${JSON.stringify({
    word: w.word,
    pos: w.pos,
    vi: w.vi,
    example: w.example,
    synonyms: w.synonyms,
  })}

Question:
${question}`;

  const result = await askAI(prompt, { tier: 'quick' });

  return cleanString(result.text, 5000);
}

export async function aiGrade(w: WordItem, sentence: string) {
  const input = cleanString(sentence, 1000);

  if (!input) {
    throw new Error('Em chưa nhập câu tiếng Anh.');
  }

  const kind =
    w.type === 'grammar'
      ? 'grammar structure'
      : w.type === 'phrase'
        ? 'phrase or sentence pattern'
        : 'word';

  const prompt = `Grade an English sentence written by a Vietnamese learner.

Target ${kind}: "${w.word}"
Part of speech: "${w.pos || kind}"
Meaning and usage: "${w.vi}"

Learner sentence:
"""
${input}
"""

Return ONLY JSON:
{
  "score": 0,
  "uses_word": true,
  "corrected": "minimally corrected sentence",
  "better": "more natural sentence",
  "feedback": "Vietnamese explanation"
}

Rules:
- score is an integer from 0 to 10.
- Check whether the target is used with the correct meaning.
- Inflected forms count as using the target.
- Do not mark a sentence wrong just because another version sounds more natural.
- Keep corrections minimal.`;

  const cached = readAICache<{
    score: number;
    uses_word: boolean;
    corrected: string;
    better: string;
    feedback: string;
  }>('grammar-grade', prompt);
  if (cached) return cached;

  const result = await askAI(prompt, { tier: 'quick' });
  const data = parseAIJson<any>(result.text);

  if (!isRecord(data)) {
    throw new Error('Kết quả chấm câu không hợp lệ.');
  }

  const grade = {
    score: Math.max(0, Math.min(10, Number(data.score) || 0)),
    uses_word: Boolean(data.uses_word),
    corrected: cleanString(data.corrected, 1500),
    better: cleanString(data.better, 1500),
    feedback: cleanString(data.feedback, 1500),
  };
  writeAICache('grammar-grade', prompt, grade);
  return grade;
}

export async function aiComposition(words: WordItem[], text: string) {
  const input = cleanString(text, 3000);
  const targets = safeArray(words).filter(w => cleanString(w?.word));

  if (!input) throw new Error('Đoạn văn đang trống.');
  if (!targets.length) throw new Error('Chưa chọn từ mục tiêu.');

  const targetList = targets
    .map(w => `"${w.word}" (${w.vi})`)
    .join(', ');

  const prompt = `Evaluate an English paragraph written by a Vietnamese learner.

Required target items:
${targetList}

Paragraph:
"""
${input}
"""

Return ONLY JSON:
{
  "score": 0,
  "used": [
    {
      "word": "target item",
      "ok": true,
      "comment": "Vietnamese explanation"
    }
  ],
  "corrected": "minimally corrected paragraph",
  "feedback": "Vietnamese feedback"
}

Rules:
- Score from 0 to 10.
- Return exactly one used entry per target, in the same order.
- Check meaning and grammatical usage, not just spelling.
- Do not invent target items.
- Preserve the learner's original ideas.`;

  const result = await askAI(prompt, { tier: 'default' });
  const data = parseAIJson<any>(result.text);

  if (!isRecord(data)) {
    throw new Error('Kết quả chấm đoạn văn không hợp lệ.');
  }

  const used = safeArray(data.used);

  return {
    score: Math.max(0, Math.min(10, Number(data.score) || 0)),
    used: targets.map((word, index) => {
      const item = used[index];

      return {
        word: word.word,
        ok: Boolean(item?.ok),
        comment: cleanString(item?.comment, 500),
      };
    }),
    corrected: cleanString(data.corrected, 4000),
    feedback: cleanString(data.feedback, 2000),
  };
}

/* =========================================================
   8. GRAMMAR TOPIC GENERATION
========================================================= */

export function buildGrammarPrompt({
  topic = '',
  text = '',
  level = 'B1',
  n = 14,
} = {}): string {
  const count = Math.max(5, Math.min(40, Math.floor(Number(n) || 14)));

  return `Bạn là giáo viên ngữ pháp tiếng Anh chuyên dạy người Việt.

MỤC TIÊU:
Tạo một bộ thẻ học ngữ pháp theo nguyên tắc:
1. Hiểu bản chất trước khi học thuộc công thức.
2. Mỗi thẻ chỉ kiểm tra một kiến thức nhỏ.
3. Có đủ hình thức, ý nghĩa và cách dùng.
4. Có ví dụ đời thường, ngắn, tự nhiên.
5. Chỉ ra lỗi phổ biến của người Việt.
6. Có bài tập giúp người học tự nhớ lại kiến thức.
7. Nếu tài liệu đầu vào sai, hãy sửa và giải thích đúng.

CHỦ ĐIỂM: ${cleanString(topic, 300) || '(xác định từ tài liệu)'}
TRÌNH ĐỘ: ${cleanString(level, 20)}
SỐ THẺ: ${count}

${text ? `TÀI LIỆU ĐẦU VÀO:\n"""\n${String(text).slice(0, 12000)}\n"""` : ''}

CHỈ TRẢ VỀ JSON HỢP LỆ, KHÔNG MARKDOWN:

{
  "topic": "English topic name",
  "topic_vi": "Tên tiếng Việt",
  "level": "A1|A2|B1|B2|C1",
  "summary": "Tóm tắt bản chất bằng tiếng Việt",
  "overview": {
    "word": "Tên chủ điểm",
    "vi": "Tên tiếng Việt và mục đích sử dụng",
    "core": "Hình ảnh hoặc dòng thời gian mô tả bản chất",
    "form": [
      {"label": "Khẳng định", "formula": "S + V"}
    ],
    "uses": [
      {
        "when": "Khi nào dùng",
        "example": "English example",
        "example_vi": "Bản dịch"
      }
    ],
    "signals": ["Dấu hiệu nhận biết"],
    "contrast": [
      {
        "vs": "Cấu trúc dễ nhầm",
        "diff": "Điểm khác biệt",
        "a": "Ví dụ A",
        "b": "Ví dụ B"
      }
    ],
    "mistakes": [
      {
        "wrong": "Câu sai",
        "right": "Câu đúng",
        "why": "Giải thích"
      }
    ],
    "example": "Ví dụ tốt nhất",
    "example_vi": "Bản dịch",
    "exercises": [
      {
        "kind": "mcq|cloze|fix|transform",
        "q": "Câu hỏi",
        "options": [],
        "answer": "Đáp án",
        "accept": [],
        "explain": "Giải thích tiếng Việt"
      }
    ],
    "memory": {
      "story": "Mẹo hình dung",
      "confuse": "Điểm dễ nhầm"
    },
    "emoji": "emoji"
  },
  "cards": [
    {
      "gkind": "concept|form|use|contrast|error|cloze",
      "q": "Một câu hỏi ngắn hoặc câu có chỗ trống",
      "a": "Đáp án",
      "explain": "Giải thích tiếng Việt",
      "examples": [
        {"en": "English", "vi": "Vietnamese"}
      ],
      "exercises": []
    }
  ],
  "mindmap": {
    "text": "Tên chủ điểm",
    "children": [
      {
        "text": "Bản chất",
        "children": [{"text": "Ý chính"}]
      },
      {
        "text": "Công thức",
        "children": [{"text": "Công thức"}]
      },
      {
        "text": "Cách dùng",
        "children": [{"text": "Cách dùng"}]
      },
      {
        "text": "Dấu hiệu",
        "children": [{"text": "Dấu hiệu"}]
      },
      {
        "text": "Phân biệt",
        "children": [{"text": "Điểm khác nhau"}]
      },
      {
        "text": "Lỗi thường gặp",
        "children": [{"text": "Lỗi"}]
      }
    ]
  },
  "vocab": [
    {
      "word": "English word or phrase",
      "vi": "Nghĩa",
      "why": "Lý do liên quan"
    }
  ]
}

YÊU CẦU:
- overview.exercises có đúng 8 bài.
- Trộn đủ mcq, cloze, fix và transform.
- Mỗi card có 0-2 bài tập.
- Cards chỉ chứa kiến thức chính xác, không lặp ý.
- Mindmap có 2-6 ý mỗi nhánh.
- Mỗi ý mindmap dưới 12 từ.
- Vocab có 5-12 mục.
- Mỗi câu trả lời phải rõ ràng, không mơ hồ.
- Ngôn ngữ giải thích phù hợp người Việt.
- Không tự tạo quy tắc ngữ pháp không có thật.`;
}

export const BATCH_CARD_SIZE = 6;

function buildGrammarBatchPrompt(
  opts: { topic?: string; text?: string; level?: string },
  cardCount: number,
  includeDetails: boolean,
): string {
  const topic = cleanString(opts.topic, 300) || '(xác định từ tài liệu)';
  const topicJson = JSON.stringify(topic);
  return `Bạn là giáo viên ngữ pháp tiếng Anh cho người Việt.
Chủ điểm: ${topic}
Trình độ: ${cleanString(opts.level, 20) || 'B1'}
${opts.text ? `Tài liệu tham khảo:\n${String(opts.text).slice(0, 12000)}\n` : ''}
Tạo đúng ${cardCount} thẻ nhỏ, không lặp ý. Mỗi thẻ kiểm tra một điểm chính; câu trả lời cốt lõi dưới 15 từ, tối đa 1 ví dụ tiếng Anh kèm dịch và 1 lỗi phổ biến trong giải thích nếu phù hợp. Tránh văn dài. Tạo câu hỏi bài tập offline trực tiếp từ quy tắc, không cần gọi AI khi làm bài.
Chỉ trả về JSON hợp lệ, không Markdown, theo mẫu:
{
  "topic": ${topicJson},
  "topic_vi": "Tên tiếng Việt",
  "level": "A1|A2|B1|B2|C1",
  "summary": "Bản chất trong một câu ngắn",
  "cards": [
    {
      "gkind": "concept|form|use|contrast|error|cloze",
      "q": "Câu hỏi ngắn",
      "a": "Đáp án ngắn",
      "explain": "Giải thích ngắn",
      "examples": [{"en": "One natural example", "vi": "Bản dịch"}],
      "exercises": [{"kind": "mcq|cloze|fix|transform", "q": "Câu hỏi", "options": [], "answer": "Đáp án", "accept": [], "explain": "Giải thích"}]
    }
  ]${includeDetails ? `,
  "overview": {"word": ${topicJson}, "vi": "Mục đích sử dụng", "core": "Tóm tắt dưới 15 từ", "form": [], "uses": [], "signals": [], "contrast": [], "mistakes": [], "example": "Một ví dụ chuẩn", "example_vi": "Bản dịch", "exercises": []},
  "mindmap": {"text": ${topicJson}, "children": [{"text": "Bản chất", "children": [{"text": "Ý chính"}]}]},
  "vocab": []` : ''}
}
Yêu cầu: ${includeDetails ? 'thêm 8 bài tập overview ngắn, trộn trắc nghiệm/điền từ/sửa lỗi/chuyển đổi; ' : ''}mỗi thẻ có tối đa 2 bài tập; tạo dữ liệu súc tích, không bịa quy tắc.`;
}

function normalizeExercise(exercise: any): any | null {
  if (!isRecord(exercise)) return null;

  const kind = ['mcq', 'cloze', 'fix', 'transform'].includes(exercise.kind)
    ? exercise.kind
    : 'cloze';

  const q = cleanString(exercise.q, 1000);
  const answer = cleanString(exercise.answer, 1000);

  if (!q || !answer) return null;

  return {
    kind,
    q,
    options: uniqueStrings(safeArray(exercise.options), 8),
    answer,
    accept: uniqueStrings(safeArray(exercise.accept), 10),
    explain: cleanString(exercise.explain, 1000),
  };
}

export function normGrammarResult(d: any) {
  if (!isRecord(d)) {
    throw new Error('Dữ liệu ngữ pháp không hợp lệ.');
  }

  const topic = S_(d.topic || d.overview?.word);

  if (!topic) {
    throw new Error('Không tìm thấy tên chủ điểm ngữ pháp.');
  }

  const cards = safeArray(d.cards)
    .filter((card: any) =>
      isRecord(card) &&
      cleanString(card.q) &&
      cleanString(card.a),
    )
    .map((card: any) => {
      const gkind = GK[card.gkind] ? card.gkind : 'use';

      return {
        ...card,
        q: cleanString(card.q, 1000),
        a: cleanString(card.a, 1000),
        explain: cleanString(card.explain, 1500),
        gkind,
        examples: safeArray(card.examples)
          .filter((item: any) => isRecord(item) && item.en)
          .slice(0, 5),
        exercises: safeArray(card.exercises)
          .map(normalizeExercise)
          .filter(Boolean)
          .slice(0, 2),
      };
    });

  cards.sort(
    (a: any, b: any) =>
      GK_ORDER.indexOf(a.gkind) - GK_ORDER.indexOf(b.gkind),
  );

  if (!cards.length) {
    throw new Error('AI chưa tạo được thẻ ngữ pháp hợp lệ.');
  }

  const overview = isRecord(d.overview)
    ? { ...d.overview }
    : null;

  if (overview) {
    overview.form = safeArray(overview.form);
    overview.uses = safeArray(overview.uses);
    overview.signals = safeArray(overview.signals);
    overview.contrast = safeArray(overview.contrast);
    overview.mistakes = safeArray(overview.mistakes);
    overview.exercises = safeArray(overview.exercises)
      .map(normalizeExercise)
      .filter(Boolean)
      .slice(0, 8);
  }

  return {
    topic,
    topic_vi: cleanString(d.topic_vi, 500),
    level: cleanString(d.level, 20),
    summary: cleanString(d.summary, 3000),
    overview,
    cards,
    mindmap: normMap(d.mindmap),
    vocab: safeArray(d.vocab)
      .filter((item: any) => isRecord(item) && cleanString(item.word))
      .map((item: any) => ({
        word: cleanString(item.word, 200),
        vi: cleanString(item.vi, 500),
        why: cleanString(item.why, 500),
      }))
      .slice(0, 12),
  };
}

export async function aiGrammarTopic(opts: {
  topic?: string;
  text?: string;
  level?: string;
  n?: number;
  onProgress?: (
    result: ReturnType<typeof normGrammarResult>,
    completedCards: number,
    totalCards: number,
  ) => void;
}) {
  const totalCards = Math.max(5, Math.min(40, Math.floor(Number(opts.n) || 14)));
  const source = JSON.stringify({
    topic: cleanString(opts.topic, 300),
    text: String(opts.text || '').slice(0, 12000),
    level: cleanString(opts.level, 20) || 'B1',
    totalCards,
  });
  const cached = readAICache<ReturnType<typeof normGrammarResult>>('grammar-topic', source);
  if (cached) {
    opts.onProgress?.(cached, cached.cards.length, totalCards);
    return cached;
  }

  const chunkCounts: number[] = [];
  for (let remaining = totalCards; remaining > 0; remaining -= BATCH_CARD_SIZE) {
    chunkCounts.push(Math.min(BATCH_CARD_SIZE, remaining));
  }
  const chunks: Array<Record<string, any> | undefined> = new Array(chunkCounts.length);
  let completedCards = 0;
  let firstError: unknown;

  for (let start = 0; start < chunkCounts.length; start += 2) {
    const batch = chunkCounts.slice(start, start + 2).map(async (cardCount, offset) => {
      const index = start + offset;
      const prompt = buildGrammarBatchPrompt(opts, cardCount, index === 0);
      const response = await askAI(prompt, {
        tier: 'default',
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.4,
          maxOutputTokens: 4096,
        },
      });
      const data = parseAIJson<Record<string, any>>(response.text);
      if (!isRecord(data) || !safeArray(data.cards).length) {
        throw new Error('AI chưa tạo được thẻ ngữ pháp hợp lệ.');
      }
      if (!data.topic && opts.topic) data.topic = opts.topic;
      chunks[index] = data;
      completedCards += Math.min(cardCount, safeArray(data.cards).length);
      const partialCards = chunks.flatMap(chunk => safeArray(chunk?.cards)).slice(0, totalCards);
      const metadata = chunks[0] || chunks.find(Boolean) || data;
      opts.onProgress?.(
        normGrammarResult({ ...metadata, cards: partialCards }),
        completedCards,
        totalCards,
      );
    });
    const settled = await Promise.allSettled(batch);
    for (const result of settled) {
      if (result.status === 'rejected' && !firstError) firstError = result.reason;
    }
  }

  const cards = chunks.flatMap(chunk => safeArray(chunk?.cards)).slice(0, totalCards);
  if (!cards.length) {
    throw firstError || new Error('AI chưa tạo được thẻ ngữ pháp hợp lệ.');
  }
  const metadata = chunks[0] || chunks.find(Boolean) || {};
  const result = normGrammarResult({ ...metadata, cards });
  writeAICache('grammar-topic', source, result);
  return result;
}

/* =========================================================
   9. GRAMMAR DECK MANAGEMENT
========================================================= */

export function grammarFolder(): string {
  const profile = S.profile;

  if (profile.folderTombs?.f_grammar) {
    const existing = profile.folders.find(
      folder => folder.kind === 'grammar',
    );

    return existing ? existing.id : '';
  }

  let folder = profile.folders.find(
    item => item.kind === 'grammar' || item.name === 'Ngữ pháp',
  );

  if (!folder) {
    folder = {
      id: 'f_grammar',
      name: 'Ngữ pháp',
      icon: '🧩',
      color: '',
      created: now(),
      kind: 'grammar',
    };

    profile.folders.push(folder);
    saveProfile();
  }

  return folder.id;
}

export function grammarDecks(): DeckItem[] {
  return S.profile.decks.filter(deck =>
    deck.kind === 'grammar' ||
    [...S.words.values()].some(
      word =>
        word.deck === deck.id &&
        ['grammar', 'gcard'].includes(word.type || 'word'),
    ),
  );
}

export function normMap(node: any): any {
  if (!isRecord(node)) return null;

  const text = S_(node.t ?? node.text ?? node.word);

  if (!text) return null;

  const children = safeArray(node.c || node.children)
    .map(normMap)
    .filter(Boolean)
    .slice(0, 30);

  return {
    t: text.slice(0, 200),
    ...(node.ref ? { ref: cleanString(node.ref, 200) } : {}),
    ...(children.length ? { c: children } : {}),
  };
}

export async function aiGroupDeck(deck: DeckItem, words: WordItem[]) {
  const validWords = safeArray(words)
    .filter(word => cleanString(word?.word))
    .slice(0, 150);

  if (!validWords.length) {
    throw new Error('Deck chưa có từ để phân nhóm.');
  }

  const list = validWords
    .map(word => `${word.word} (${cleanString(word.vi).split(';')[0]})`)
    .join('\n');

  const result = await askAI(
    `Group these English vocabulary items into 3-6 logical semantic branches.

Deck: "${deck.name}"

Rules:
- Use short Vietnamese group labels.
- Every supplied item must belong to a group.
- Do not invent or rename vocabulary items.
- Do not duplicate items across groups.

Items:
${list}

Return ONLY JSON:
{
  "groups": [
    {
      "name": "Tên nhóm",
      "words": ["exact supplied word"]
    }
  ]
}`,
    { tier: 'quick' },
  );

  const data = parseAIJson<any>(result.text);

  const byWord = new Map(
    validWords.map(word => [norm(word.word), word]),
  );

  const groups = safeArray(data?.groups)
    .filter((group: any) => isRecord(group))
    .map((group: any) => {
      const children = uniqueStrings(safeArray(group.words), 150)
        .map(item => byWord.get(norm(item)))
        .filter(Boolean)
        .map((word: any) => ({
          t: `${word.word} · ${cleanString(word.vi).split(';')[0]}`.slice(0, 100),
          ref: word.id,
        }));

      return {
        t: cleanString(group.name, 100),
        c: children,
      };
    })
    .filter(group => group.t && group.c.length);

  if (!groups.length) {
    throw new Error('AI không tạo được nhóm từ hợp lệ.');
  }

  return {
    t: deck.name,
    c: groups,
  };
}

function ridStub(): string {
  return 'w_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

export function createGrammarTopic(
  data: ReturnType<typeof normGrammarResult>,
  {
    withVocab = true,
    open = true,
  } = {},
) {
  if (!data?.topic || !data.cards?.length) {
    throw new Error('Chủ điểm ngữ pháp chưa có dữ liệu hợp lệ.');
  }

  const deck = createDeck({
    name: data.topic,
    folder: grammarFolder(),
    icon: '🧩',
    desc: data.topic_vi || data.summary,
  });

  deck.kind = 'grammar';
  deck.level = data.level;

  const createdAt = now();
  let made = 0;

  const overviewData: any = data.overview
    ? {
        ...data.overview,
        type: 'grammar',
        word: data.topic,
        cefr: data.level || data.overview.cefr,
        v: 2,
      }
    : {
        type: 'grammar',
        word: data.topic,
        cefr: data.level,
        vi: data.topic_vi,
        explain: data.summary,
        v: 2,
      };

  const overviewWord = makeWord(overviewData, deck.id);

  overviewWord.topic = data.topic;
  overviewWord.created = createdAt;

  persistWord(overviewWord);
  made++;

  data.cards.forEach((card: any, index: number) => {
    const grammarCard = makeWord(
      {
        type: 'gcard',
        v: 2,
        word: card.q,
        vi: card.a,
        pos: 'ngữ pháp · ' + (GK[card.gkind]?.l || card.gkind),
        cefr: data.level,
        gkind: card.gkind,
        explain: card.explain,
        examples: card.examples,
        exercises: card.exercises,
        topic: data.topic,
        emoji: GK[card.gkind]?.ic || '🧩',
      },
      deck.id,
    );

    grammarCard.parent = overviewWord.id;
    grammarCard.created = createdAt + index + 1;

    persistWord(grammarCard);
    made++;
  });

  const mindmap = normMap(data.mindmap) || {
    t: data.topic,
    c: GK_ORDER
      .map(key => ({
        t: GK[key].l,
        c: data.cards
          .filter((card: any) => card.gkind === key)
          .map((card: any) => ({
            t: cleanString(card.a, 60),
          })),
      }))
      .filter(group => group.c.length),
  };

  deck.mindmap = mindmap;
  saveProfile();

  let vocabQueued = 0;

  if (withVocab && data.vocab.length) {
    for (const item of data.vocab) {
      const word = cleanString(item.word, 200);

      if (!word || findByWord(word)) continue;

      S.profile.inbox.unshift({
        id: ridStub(),
        word: S_(word),
        context: S_(item.why || data.topic),
        type: /\s/.test(word) ? 'phrase' : 'word',
        t: now(),
      });

      vocabQueued++;
    }

    if (vocabQueued) saveProfile();
  }

  addLog('a', made);

  toast(
    `Đã tạo chủ điểm “${data.topic}” (${made} thẻ${vocabQueued ? `, ${vocabQueued} từ vào hộp chờ` : ''}).`,
    'ok',
  );

  if (open) {
    GR.topic = deck.id;

    if (S.route === 'grammar') {
      render();
    } else {
      DK.open = deck.id;
      location.hash = 'grammar';
    }
  }

  return {
    deck,
    made,
    vQueued: vocabQueued,
  };
}

/* =========================================================
   10. CONTEXT PACK FOR NEWSFEED
========================================================= */

function getWordLabel(word: WordItem): string {
  return word.type === 'phrase'
    ? phraseCore(word)
    : word.word;
}

function getWordMeaning(word: WordItem): string {
  return shortVi(word) || cleanString(word.vi) || word.word;
}

function isValidGeneratedExample(
  text: string,
  wordLabel: string,
  previousText?: string,
): boolean {
  const clean = cleanString(text, 3000);

  if (!clean || clean.length < 16) return false;

  if (previousText && norm(clean) === norm(previousText)) {
    return false;
  }

  const regex = termRegex([wordLabel]);

  if (regex) {
    regex.lastIndex = 0;

    if (regex.test(clean)) return true;
  }

  return norm(clean).includes(norm(wordLabel));
}

function getContextGrammarNote(word: WordItem): string | undefined {
  const grammar = word.grammar?.[0];

  if (!grammar) return undefined;

  const pattern = cleanString(grammar.pattern);
  const meaning = cleanString(grammar.vi);

  const result = [pattern, meaning].filter(Boolean).join(': ');

  return result || undefined;
}

function buildAiContextPackResult(
  word: WordItem,
  rawText: string,
  rawVi: string,
  rawQuestion: {
    q?: string;
    answer?: string;
    distractors?: string[];
    options?: string[];
    explain?: string;
  },
  grammarNote?: string,
): ContextPack {
  const wordLabel = getWordLabel(word);
  const answer = cleanString(
    rawQuestion.answer || getWordMeaning(word),
    500,
  );

  const wrongCandidates = uniqueStrings(
    [
      ...safeArray(rawQuestion.distractors),
      ...safeArray(rawQuestion.options),
    ],
    10,
  ).filter(item => norm(item) !== norm(answer));

  const wrongOptions = wrongCandidates.slice(0, 2);

  // Only create an MCQ if two genuinely distinct distractors exist.
  // ContextQuestion.options is optional, so an unreliable quiz is omitted.
  const questions =
    answer && wrongOptions.length >= 2
      ? [
          {
            kind: 'mcq' as const,
            q:
              cleanString(rawQuestion.q, 500) ||
              `Trong đoạn văn trên, “${wordLabel}” mang nghĩa nào?`,
            options: shuffle([answer, ...wrongOptions]),
            answer,
            explain:
              cleanString(rawQuestion.explain, 1000) ||
              `“${wordLabel}” có nghĩa là “${answer}”.`,
          },
        ]
      : [];

  const result: ContextPack = {
    text: cleanString(rawText, 3000),
    vi: cleanString(rawVi, 5000),
    targets: [word.word],
    grammarNote: cleanString(grammarNote, 1000) || undefined,
    questions,
    created: now(),
    source: 'ai',
  };

  word.contextPack = result;
  persistWord(word);

  return result;
}

function buildLocalContextPack(word: WordItem): ContextPack {
  const wordLabel = getWordLabel(word);
  const fallbackText =
    cleanString(word.example) ||
    cleanString(word.senses?.[0]?.example) ||
    `The word "${wordLabel}" is useful in everyday English.`;

  const fallbackVi =
    cleanString(word.example_vi) ||
    cleanString(word.vi) ||
    `Ngữ cảnh sử dụng từ ${wordLabel}.`;

  const result: ContextPack = {
    text: fallbackText,
    vi: fallbackVi,
    targets: [word.word],
    grammarNote: getContextGrammarNote(word),
    questions: [],
    created: now(),
    source: 'local-template',
  };

  word.contextPack = result;
  persistWord(word);

  return result;
}

export async function aiContextPack(
  word: WordItem,
  opts: { previousText?: string } = {},
): Promise<ContextPack> {
  const wordLabel = getWordLabel(word);
  const posLabel = word.pos || (word.type === 'phrase' ? 'phrase' : '');
  const shortMeaning = getWordMeaning(word);

  if (!aiOn()) {
    return buildLocalContextPack(word);
  }

  const prompt = `You are an expert English-Vietnamese teacher.

Create a fresh, cohesive English context story for ONE target item.

TARGET:
- Word or phrase: "${wordLabel}"
- Part of speech: "${posLabel}"
- Vietnamese meaning: "${shortMeaning}"
- Existing example: "${cleanString(word.example, 500)}"

${opts.previousText
  ? `Avoid repeating this previous scenario:\n"${cleanString(opts.previousText, 1000)}"`
  : ''}

REQUIREMENTS:
1. Write a natural story of 3-5 sentences and 45-85 words.
2. The target item must appear naturally in the story.
3. Keep the story focused on the target item.
4. Translate the complete story into Vietnamese.
5. Include two distinct and plausible Vietnamese distractors.
6. The correct answer must match the target's meaning in this context.
7. Do not create ambiguous answer options.
8. Add grammarNote only when there is a genuinely useful grammar or collocation pattern.

Return ONLY JSON:
{
  "text": "English story",
  "vi": "Vietnamese translation",
  "grammarNote": "",
  "question": {
    "q": "Trong đoạn văn trên, từ mục tiêu mang nghĩa gì?",
    "answer": "${shortMeaning}",
    "distractors": ["wrong meaning 1", "wrong meaning 2"],
    "explain": "Vietnamese explanation"
  }
}`;

  try {
    const response = await askAI(prompt, { tier: 'quick' });
    const data = parseAIJson<any>(response.text);

    const question = data?.question || data?.questions?.[0];

    if (!isRecord(data) || !cleanString(data.text) || !isRecord(question)) {
      throw new Error('AI context pack không đúng định dạng.');
    }

    if (!isValidGeneratedExample(data.text, wordLabel, opts.previousText)) {
      throw new Error('Context không chứa từ mục tiêu hoặc bị trùng.');
    }

    return buildAiContextPackResult(
      word,
      data.text,
      data.vi,
      question,
      data.grammarNote,
    );
  } catch (error: any) {
    // Do not hide cancellation or provider errors by pretending AI succeeded.
    if (error?.code === 'aborted') throw error;

    // A local example is safer than storing fabricated AI content.
    const fallback = buildLocalContextPack(word);

    toast(
      'Chưa tạo được ngữ cảnh AI. Đang dùng ví dụ có sẵn trong thẻ.',
      'err',
    );

    return fallback;
  }
}

/* =========================================================
   11. UNIVERSAL CONTEXTUAL DICTIONARY
========================================================= */

export interface DictionaryAiPayload {
  headword: string;
  lemma: string;
  isPhrase: boolean;
  phraseSuggestion?: string;
  ipa?: string;
  ipaUs?: string;
  posInContext: string;
  grammarRole?: string;
  cefr?: string;
  contextualMeaning: string;
  contextExplanation: string;
  usageWarning?: string;
  defEn?: string;
  viMeanings: {
    meaning: string;
    pos: string;
    isContextMatch: boolean;
  }[];
  examples: {
    en: string;
    vi: string;
  }[];
  collocations?: {
    en: string;
    vi: string;
  }[];
  phrasalOrIdioms?: {
    phrase: string;
    vi: string;
  }[];
  synonyms?: string[];
  antonyms?: string[];
  wordFamily?: {
    w: string;
    pos: string;
    vi: string;
  }[];
  commonMistakes?: {
    wrong: string;
    right: string;
    why: string;
  }[];
}

function normalizeDictionaryPayload(data: any): DictionaryAiPayload {
  if (!isRecord(data)) {
    throw new Error('Dữ liệu từ điển không hợp lệ.');
  }

  const headword = cleanString(data.headword, 200);

  if (!headword) {
    throw new Error('AI không trả về headword.');
  }

  const meanings = safeArray(data.viMeanings)
    .filter(item =>
      isRecord(item) &&
      cleanString(item.meaning),
    )
    .map(item => ({
      meaning: cleanString(item.meaning, 500),
      pos: cleanString(item.pos, 100),
      isContextMatch: Boolean(item.isContextMatch),
    }))
    .slice(0, 10);

  if (!meanings.length) {
    throw new Error('AI không trả về nghĩa tiếng Việt hợp lệ.');
  }

  const examples = safeArray(data.examples)
    .filter(item =>
      isRecord(item) &&
      cleanString(item.en),
    )
    .map(item => ({
      en: cleanString(item.en, 1000),
      vi: cleanString(item.vi, 1000),
    }))
    .slice(0, 8);

  const collocations = safeArray(data.collocations)
    .filter(item =>
      isRecord(item) &&
      cleanString(item.en),
    )
    .map(item => ({
      en: cleanString(item.en, 300),
      vi: cleanString(item.vi, 500),
    }))
    .slice(0, 12);

  const phrasalOrIdioms = safeArray(data.phrasalOrIdioms)
    .filter(item =>
      isRecord(item) &&
      cleanString(item.phrase),
    )
    .map(item => ({
      phrase: cleanString(item.phrase, 300),
      vi: cleanString(item.vi, 500),
    }))
    .slice(0, 12);

  const wordFamily = safeArray(data.wordFamily)
    .filter(item =>
      isRecord(item) &&
      cleanString(item.w),
    )
    .map(item => ({
      w: cleanString(item.w, 200),
      pos: cleanString(item.pos, 50),
      vi: cleanString(item.vi, 500),
    }))
    .slice(0, 12);

  const commonMistakes = safeArray(data.commonMistakes)
    .filter(item =>
      isRecord(item) &&
      cleanString(item.wrong) &&
      cleanString(item.right),
    )
    .map(item => ({
      wrong: cleanString(item.wrong, 500),
      right: cleanString(item.right, 500),
      why: cleanString(item.why, 700),
    }))
    .slice(0, 10);

  return {
    headword,
    lemma: cleanString(data.lemma, 200) || headword,
    isPhrase: Boolean(data.isPhrase),
    phraseSuggestion: cleanString(data.phraseSuggestion, 300) || undefined,
    ipa: cleanString(data.ipa, 100) || undefined,
    ipaUs: cleanString(data.ipaUs, 100) || undefined,
    posInContext: cleanString(data.posInContext, 100),
    grammarRole: cleanString(data.grammarRole, 500) || undefined,
    cefr: cleanString(data.cefr, 10) || undefined,
    contextualMeaning: cleanString(data.contextualMeaning, 1000),
    contextExplanation: cleanString(data.contextExplanation, 1500),
    usageWarning: cleanString(data.usageWarning, 1000) || undefined,
    defEn: cleanString(data.defEn, 1000) || undefined,
    viMeanings: meanings,
    examples,
    collocations,
    phrasalOrIdioms,
    synonyms: uniqueStrings(safeArray(data.synonyms), 15),
    antonyms: uniqueStrings(safeArray(data.antonyms), 15),
    wordFamily,
    commonMistakes,
  };
}

export async function aiDictionaryLookup(opts: {
  selectedText: string;
  lemma: string;
  sentence: string;
  paragraph: string;
  sourceModule: string;
  localHint?: unknown;
}): Promise<DictionaryAiPayload> {
  const selectedText = cleanString(opts.selectedText, 300);
  const lemma = cleanString(opts.lemma, 300);
  const sentence = cleanString(opts.sentence, 2000);
  const paragraph = cleanString(opts.paragraph, 4000);

  if (!selectedText && !lemma) {
    throw makeAIError(
      'bad_request',
      'Không có từ hoặc cụm từ được chọn để tra cứu.',
    );
  }

  if (!aiOn()) {
    throw makeAIError(
      'not_available',
      'Chưa cài API key. Hãy dùng dữ liệu từ điển local hoặc nhập API key trong Cài đặt AI.',
    );
  }

  const prompt = `You are a contextual English-Vietnamese dictionary engine.

Analyze the selected English word or phrase in its actual sentence.

SELECTED TEXT:
"${selectedText}"

CANDIDATE LEMMA:
"${lemma}"

SENTENCE:
"${sentence}"

PARAGRAPH:
"${paragraph.slice(0, 2500)}"

SOURCE MODULE:
"${cleanString(opts.sourceModule, 100)}"

${opts.localHint
  ? `LOCAL DICTIONARY HINT:\n${JSON.stringify(opts.localHint).slice(0, 1500)}`
  : ''}

Return ONLY valid JSON:
{
  "headword": "standard dictionary headword",
  "lemma": "base form",
  "isPhrase": false,
  "phraseSuggestion": "",
  "ipa": "",
  "ipaUs": "",
  "posInContext": "part of speech in this sentence",
  "grammarRole": "Vietnamese grammatical role in this sentence",
  "cefr": "A1|A2|B1|B2|C1|C2 or empty",
  "contextualMeaning": "Vietnamese meaning in this context",
  "contextExplanation": "Why this meaning and grammatical role fit the sentence",
  "usageWarning": "",
  "defEn": "Simple learner-friendly English definition",
  "viMeanings": [
    {
      "meaning": "Vietnamese meaning",
      "pos": "part of speech",
      "isContextMatch": true
    }
  ],
  "examples": [
    {
      "en": "Natural English example",
      "vi": "Vietnamese translation"
    }
  ],
  "collocations": [
    {
      "en": "Common collocation",
      "vi": "Vietnamese meaning"
    }
  ],
  "phrasalOrIdioms": [
    {
      "phrase": "Related phrase",
      "vi": "Vietnamese meaning"
    }
  ],
  "synonyms": [],
  "antonyms": [],
  "wordFamily": [
    {
      "w": "related word",
      "pos": "part of speech",
      "vi": "Vietnamese meaning"
    }
  ],
  "commonMistakes": [
    {
      "wrong": "incorrect usage",
      "right": "correct usage",
      "why": "Vietnamese explanation"
    }
  ]
}

IMPORTANT RULES:
1. Prioritize the meaning in the actual sentence.
2. Distinguish the dictionary form from the inflected form.
3. If the selected text belongs to a phrasal verb or fixed expression, identify the full expression when supported by context.
4. Do not invent IPA, CEFR, collocations, synonyms, or etymology.
5. If uncertain, return empty strings or empty arrays.
6. Keep explanations concise and useful for learners.
7. Do not claim an expression is incorrect unless there is a clear grammatical or usage reason.`;

  const result = await askAI(prompt, { tier: 'quick' });

  const parsed = parseAIJson<any>(result.text);

  return normalizeDictionaryPayload(parsed);
}
