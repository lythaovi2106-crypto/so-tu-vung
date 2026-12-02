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
  ensureDeck,
  findByWord,
  makeWord,
  persistWord,
  registerProviderSample,
  render,
  saveProfile,
  toast,
} from './store';
import type { ContextPack, DeckItem, WordItem } from './types';
import { arr, norm, now, parseJSON, phraseCore, sanitizeSvg, shortVi, shuffle, termRegex } from './utils';

export const aiOn = (): boolean => !!S.caps.sample;

export const aiHint = (): string =>
  'Chưa cài AI. Vào Cài đặt → AI để dán API key (Gemini có gói miễn phí), hoặc dùng nút "Tạo bằng chatbot miễn phí".';

export async function providerSample(prompt: string): Promise<{ text: string; truncated?: boolean }> {
  const c = AICFG();
  if (!c.key || c.provider === 'none') throw { code: 'not_available', message: 'Chưa cài AI' };
  let r: Response;
  try {
    if (c.provider === 'gemini') {
      const model = c.model || 'gemini-flash-latest';
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': c.key },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.7, maxOutputTokens: 16384 },
        }),
      });
    } else {
      r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': c.key,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({
          model: c.model || 'claude-haiku-5-5',
          max_tokens: 16000,
          messages: [{ role: 'user', content: prompt }],
        }),
      });
    }
  } catch {
    throw { code: 'provider_error', message: 'Không kết nối được tới dịch vụ AI. Kiểm tra mạng.' };
  }
  if (!r.ok) {
    let msg = '';
    try {
      const j = await r.json();
      msg = j.error?.message || JSON.stringify(j).slice(0, 200);
    } catch {
      // ignore
    }
    throw { code: r.status === 429 ? 'rate_limited' : 'provider_error', message: msg || 'HTTP ' + r.status };
  }
  const j = await r.json();
  if (c.provider === 'gemini') {
    const cand = j.candidates?.[0];
    const text = (cand?.content?.parts || [])
      .filter((p: any) => !p.thought)
      .map((p: any) => p.text || '')
      .join('');
    return { text, truncated: cand?.finishReason === 'MAX_TOKENS' };
  }
  return {
    text: (j.content || [])
      .filter((b: any) => b.type === 'text')
      .map((b: any) => b.text)
      .join(''),
    truncated: j.stop_reason === 'max_tokens',
  };
}

registerProviderSample(providerSample);

export async function listGeminiModels(key: string): Promise<string[]> {
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key } });
  if (!r.ok) throw new Error('Key không hợp lệ (HTTP ' + r.status + ')');
  const j = await r.json();
  return (j.models || [])
    .filter((m: any) => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map((m: any) => m.name.replace(/^models\//, ''))
    .filter((n: string) => /gemini/i.test(n) && !/(image|tts|audio|live|embedding|veo|imagen|robotics|computer)/i.test(n));
}

export function pickGeminiModel(list: string[]): string {
  const score = (n: string) =>
    (/flash/.test(n) ? 100 : /pro/.test(n) ? 40 : 0) -
    (/lite/.test(n) ? 30 : 0) -
    (/preview|exp/.test(n) ? 10 : 0) +
    (/latest/.test(n) ? 5 : 0) +
    (parseFloat((n.match(/(\d+(\.\d+)?)/) || [0, 0])[1] as string) || 0);
  return [...list].sort((a, b) => score(b) - score(a))[0] || 'gemini-flash-latest';
}

export async function askAI(prompt: string, opts: { tier?: string; signal?: AbortSignal; onText?: (t: string) => void } = {}) {
  if (!S.caps.sample) throw { code: 'not_available', message: 'AI chưa sẵn sàng' };
  try {
    return await S.caps.sample(prompt, { modelTier: opts.tier || 'default', cache: false, signal: opts.signal, onText: opts.onText });
  } catch (e: any) {
    if (e && e.code === 'not_granted') toast('Bạn chưa cho phép trang dùng AI. Có thể bật lại khi được hỏi.', 'err');
    else if (e && e.code === 'rate_limited') toast('AI đang bận hoặc hết lượt miễn phí, đợi một lát rồi thử lại.', 'err');
    else if (e && e.code === 'provider_error') toast('AI báo lỗi: ' + String(e.message || '').slice(0, 160), 'err');
    throw e;
  }
}

const MEMORY_SCHEMA = `"memory": {
   "sound": keyword method in Vietnamese: a Vietnamese word/phrase that SOUNDS like the English item, linked to its meaning in one vivid sentence ("" for grammar if unnatural),
   "story": a 1-2 sentence vivid, concrete mini-scene in Vietnamese that pictures the meaning (dual coding),
   "roots": morphology (prefix/root/suffix with meanings) or origin story in Vietnamese; "" if not useful,
   "confuse": items commonly confused with it (spelling, sound, meaning, or a similar structure) and how to tell them apart, in Vietnamese; "" if none
 }`;

const GEN_SCHEMAS: Record<string, string> = {
  word: `{
 "input": the original input line,
 "type": "word",
 "word": headword with correct spelling (fix typos; lowercase unless a proper noun; keep multi-word expressions intact),
 "pos": part of speech in English plus abbreviation, e.g. "noun (n)", "verb (v)", "adjective (adj)", "phrasal verb (phr v)",
 "ipa": British IPA between slashes, "ipa_us": American IPA between slashes,
 "syll": syllables with the stressed syllable in CAPITALS separated by dots, e.g. "BAL·co·ny",
 "cefr": one of A1..C2, "freq": "rất phổ biến" | "phổ biến" | "ít gặp",
 "register": short Vietnamese note on register and connotation, e.g. "trung tính", "trang trọng, dùng trong văn viết", "thân mật", "mang nghĩa tiêu cực",
 "vi": concise Vietnamese meaning(s) of the most important sense(s); separate with "; ",
 "def_en": a learner-friendly English definition in one full sentence, using only common words (Cobuild style, e.g. "A balcony is a small platform outside an upstairs window."),
 "core": ONLY if the word has 2+ distinct senses: the core meaning in Vietnamese that links all senses, as a concrete image (e.g. "Hình ảnh gốc: phóng một vật lên cao → launch a rocket, launch a product, launch a campaign"); otherwise "",
 "senses": 1-4 most useful senses, most frequent first, each {"vi": short Vietnamese meaning, "def_en": short English definition, "example": natural English sentence using this sense, "example_vi": Vietnamese translation},
 "suggest": exactly 3 short English clues describing the concept WITHOUT a subject and WITHOUT the word or its family members,
 "example": the best natural, short English example sentence (main sense), "example_vi": its Vietnamese translation,
 "synonyms": 2-4 synonyms or near-synonyms, "antonyms": 0-3 antonyms,
 "synonym_sentences": exactly 4 short English sentences, each containing one of the synonyms,
 "collocations": exactly 10 of the MOST frequent collocations, each {"en": collocation containing the word, "vi": Vietnamese meaning, "pat": pattern label such as "V + N", "Adj + N", "N + of + N", "Prep + N", "V + Adv", "diff": true if a word-for-word Vietnamese translation would give the WRONG English (incongruent collocation, e.g. "make a decision" not "do a decision"), "note": if diff is true, short Vietnamese note on the trap, else ""},
 "family": real word-family members, each {"w": word, "pos": "n"|"v"|"adj"|"adv", "vi": Vietnamese meaning, "example": short English sentence using it}; never merged or abbreviated; [] if none,
 "grammar": 2-4 usage patterns {"pattern": e.g. "on the balcony", "be keen ON + V-ing", "vi": short Vietnamese explanation, "example": English example},
 "mistakes": 1-3 typical errors that VIETNAMESE learners make with this word (L1 transfer, wrong preposition, wrong collocate, countable/uncountable, false friends, pronunciation), each {"wrong": the wrong English, "right": the correct English, "why": short Vietnamese reason}; [] if none,
 "related": 4-8 words that typically appear in the same TOPIC/situation (thematic associates, not synonyms),
 ${MEMORY_SCHEMA},
 "mnemonic": same text as memory.sound,
 "emoji": 1-2 emoji that picture the meaning
}`,
  phrase: `{
 "input": the original input line,
 "type": "phrase",
 "word": the phrase / chunk / sentence pattern in its standard form (e.g. "It's high time + S + V2", "on the other hand", "look forward to + V-ing", "Would you mind + V-ing?"),
 "pos": "cụm từ" | "thành ngữ" | "cụm động từ" | "mẫu câu" | "từ nối" | "câu giao tiếp",
 "cefr": A1..C2, "register": Vietnamese note (trang trọng / thân mật / văn viết / văn nói ...),
 "vi": concise Vietnamese meaning,
 "def_en": learner-friendly English explanation in one sentence,
 "func": the communicative function in Vietnamese (e.g. "đưa ra ý kiến trái chiều trong bài luận", "nhờ ai làm gì một cách lịch sự"),
 "structure": grammar of the chunk, e.g. "look forward to + V-ing / N" ("" if fixed),
 "example": best natural English example, "example_vi": translation,
 "examples": 3 more examples in different situations, each {"en": ..., "vi": ...},
 "variations": 0-4 common variations,
 "synonyms": 2-4 expressions with a similar function,
 "mistakes": 1-3 typical errors Vietnamese learners make with it, each {"wrong","right","why" (Vietnamese)},
 "suggest": exactly 3 short English clues about when to use it, without using the phrase,
 ${MEMORY_SCHEMA},
 "emoji": 1-2 emoji
}`,
  grammar: `{
 "input": the original input line,
 "type": "grammar",
 "word": the name of the grammar point in English (e.g. "Present perfect", "Second conditional", "Passive voice", "Used to vs be used to"),
 "pos": "ngữ pháp",
 "cefr": A1..C2,
 "vi": Vietnamese name + one-line summary of what it is used for,
 "core": the core idea as a concrete picture or timeline described in Vietnamese,
 "form": 2-4 formulas, each {"label": "Khẳng định" | "Phủ định" | "Nghi vấn" | other, "formula": e.g. "S + have/has + V3/ed"},
 "uses": 2-5 uses, each {"when": when to use it, in Vietnamese, "example": English example, "example_vi": translation},
 "signals": 0-8 signal words or phrases,
 "contrast": 1-2 structures it is often confused with, each {"vs": name, "diff": the key difference in Vietnamese, "a": example with THIS structure, "b": example with the other structure},
 "mistakes": 2-4 typical errors that VIETNAMESE learners make, each {"wrong","right","why" (Vietnamese)},
 "example": the single best example sentence, "example_vi": translation,
 "exercises": exactly 8 varied practice items mixing kinds, each {"kind": "mcq" | "cloze" | "fix" | "transform", "q": the task in English with ___ for gaps, "options": 4 options for mcq else [], "answer": the correct answer, "accept": other acceptable answers, "explain": short Vietnamese explanation},
 ${MEMORY_SCHEMA},
 "emoji": 1-2 emoji
}`,
};

const GEN_RULES: Record<string, string> = {
  word: 'Explain so the learner understands deeply: concrete images, the core meaning that links senses, collocations a native speaker would really use, and the traps Vietnamese speakers fall into.',
  phrase: 'Focus on when and why the phrase is used (function), its grammar, natural examples in different situations, and traps for Vietnamese speakers.',
  grammar: 'Teach explicitly: a clear form, when to use it, a concrete mental picture or timeline, contrasts with confusable structures, Vietnamese-learner mistakes, and varied exercises whose answers are unambiguous.',
};

export function buildGenPrompt(items: { word: string; context?: string }[], type = 'word'): string {
  const k = GEN_SCHEMAS[type] ? type : 'word';
  const lines = items.map((it, i) => `${i + 1}. ${it.word}${it.context ? ' | context: ' + it.context : ''}`).join('\n');
  return `You are an expert English–Vietnamese lexicographer and teacher building study cards for a Vietnamese learner of English. The cards follow research on vocabulary learning (form, meaning and use; core meanings of polysemous words; collocations; L1-transfer errors).
${GEN_RULES[k]}
For EACH input item below, produce one JSON object with this exact schema:
${GEN_SCHEMAS[k]}
If an item has a context sentence, put the sense used in that context first.
Return ONLY a JSON array of ${items.length} objects in the same order. No prose, no markdown fences.

Items:
${lines}`;
}

export function parseGenResult(text: string, type = 'word'): any[] {
  let data = parseJSON<any>(text);
  if (!Array.isArray(data)) data = [data];
  return data.filter((o: any) => o && o.word).map((o: any) => ({ ...o, type: ITEM_TYPES[o.type as keyof typeof ITEM_TYPES] ? o.type : type, v: 2 }));
}

export async function aiGenerate(items: { word: string; context?: string }[], type = 'word') {
  const k = GEN_SCHEMAS[type] ? type : 'word';
  const res = await askAI(buildGenPrompt(items, k), { tier: 'default' });
  return parseGenResult(res.text, k);
}

export async function aiImage(w: WordItem): Promise<string> {
  const prompt = `Create a simple, friendly flat-style illustration that helps a Vietnamese learner remember the English word "${w.word}" (${w.pos || ''}), meaning "${w.vi}". Show the concept as a clear scene or object, with a soft colored background.
Rules: output ONE <svg> element only, xmlns="http://www.w3.org/2000/svg", viewBox="0 0 240 240"; use only rect, circle, ellipse, path, polygon, line, g with fill/stroke colors; at most about 60 shapes; absolutely NO text, letters or numbers; no script, no image, no external links, no CSS, no animation. Output only the SVG code.`;
  const res = await askAI(prompt, { tier: 'default' });
  return sanitizeSvg(res.text);
}

export async function aiMemory(w: WordItem) {
  const prompt = `You help a Vietnamese learner memorise the English word "${w.word}" (${w.pos || ''}) meaning "${w.vi}". Example: "${w.example || ''}".
Return ONLY JSON: {"sound": keyword method in Vietnamese (a Vietnamese word/phrase that sounds like the English word, linked to the meaning in one vivid sentence), "story": 1-2 sentence vivid, funny or emotional mini-scene in Vietnamese picturing the meaning, "roots": morphology breakdown in Vietnamese (prefix/root/suffix with meanings) or "" if not meaningful, "confuse": commonly confused words and how to tell them apart, in Vietnamese, or ""}.`;
  const res = await askAI(prompt, { tier: 'quick' });
  return parseJSON(res.text);
}

export async function aiTopic(topic: string, level: string, n: number, exclude: string[], type = 'word') {
  const what =
    type === 'grammar'
      ? 'grammar points (name each point in English, e.g. "Present perfect vs past simple")'
      : type === 'phrase'
        ? 'useful phrases, chunks and sentence patterns (e.g. "It is widely believed that...", "look forward to + V-ing")'
        : 'English vocabulary items (single words, phrasal verbs or fixed expressions)';
  const prompt = `Suggest ${n} ${what} for a Vietnamese learner studying this topic: "${topic}". Target level: ${level}.
Prefer high-frequency, practical, exam-relevant items; for TOEIC/IELTS parts choose words that typically appear in that part. Use base forms. Do not include: ${exclude.slice(0, 300).join(', ') || '(none)'}.
Return ONLY a JSON array of {"word": item, "vi": short Vietnamese meaning, "why": short Vietnamese note on when it is used (max 12 words)}.`;
  const res = await askAI(prompt, { tier: 'default' });
  const d = parseJSON(res.text);
  return Array.isArray(d) ? d.filter((x: any) => x && x.word) : [];
}

export async function aiExtract(text: string) {
  const prompt = `From the English text below, pick up to 12 words or multi-word expressions that are most worth learning for an intermediate (B1-B2) Vietnamese learner: useful, not too basic, ideally B1-C1. Prefer the base form (lemma).
Return ONLY a JSON array of objects {"word": lemma, "vi": short Vietnamese meaning in this context, "cefr": "B1".."C2", "context": the sentence from the text where it appears}. No prose.

TEXT:
"""${text.slice(0, 6000)}"""`;
  const res = await askAI(prompt, { tier: 'quick' });
  const d = parseJSON(res.text);
  return Array.isArray(d) ? d : [];
}

export async function aiAsk(w: WordItem, q: string): Promise<string> {
  const prompt = `You are a friendly English teacher for a Vietnamese learner. Answer in Vietnamese (keep English examples in English), concisely (max ~150 words), plain text without markdown headings.
Word card: ${JSON.stringify({ word: w.word, pos: w.pos, vi: w.vi, example: w.example, synonyms: w.synonyms })}
Question: ${q}`;
  const res = await askAI(prompt, { tier: 'quick' });
  return res.text.trim();
}

export async function aiGrade(w: WordItem, sentence: string) {
  const kind = (w.type || 'word') === 'grammar' ? 'grammar structure' : w.type === 'phrase' ? 'phrase / sentence pattern' : 'word';
  const prompt = `A Vietnamese learner wrote an English sentence to practise a target ${kind}. Grade it.
Target: "${w.word}" (${w.pos || kind}) — meaning/use: "${w.vi}".
Learner sentence: """${sentence.slice(0, 500)}"""
Return ONLY JSON: {"score": integer 0-10 (10 = natural, correct grammar, target used correctly with the right meaning), "uses_word": true|false (the target is actually used, any inflected form counts), "corrected": the sentence with minimal corrections (same as input if already correct), "better": a more natural version, "feedback": 1-2 short sentences in Vietnamese explaining the main issue or praising}.`;
  const res = await askAI(prompt, { tier: 'quick' });
  return parseJSON(res.text);
}

export async function aiComposition(words: WordItem[], text: string) {
  const prompt = `A Vietnamese learner wrote a short English paragraph that must use these target items: ${words.map(w => `"${w.word}" (${w.vi})`).join(', ')}.
Paragraph: """${text.slice(0, 2500)}"""
Return ONLY JSON: {"score": integer 0-10 for overall accuracy and naturalness, "used": [for EACH target in the same order: {"word": target, "ok": true if used correctly with the right meaning, "comment": short Vietnamese note}], "corrected": the paragraph with minimal corrections, "feedback": 2-3 short sentences in Vietnamese with the most useful advice}.`;
  const res = await askAI(prompt, { tier: 'default' });
  return parseJSON(res.text);
}

/* ================= Grammar Topic AI & Creation ================= */
export function buildGrammarPrompt({ topic = '', text = '', level = 'B1', n = 14 } = {}): string {
  return `Bạn là giáo viên ngữ pháp tiếng Anh giàu kinh nghiệm, dạy người Việt. Hãy biến một chủ điểm ngữ pháp thành bộ thẻ ghi nhớ (flashcard) theo các nguyên tắc đã được nghiên cứu:
1. Hiểu trước, nhớ sau: có thẻ "Bản chất" giải thích ý nghĩa cốt lõi bằng một hình ảnh hoặc dòng thời gian cụ thể (kiểu sơ đồ khái niệm), không chỉ liệt kê quy tắc.
2. Mỗi thẻ chỉ hỏi MỘT ý nhỏ (nguyên tắc thông tin tối thiểu). Không gộp nhiều ý vào một thẻ.
3. Phủ đủ 3 mặt của ngữ pháp: Hình thức (công thức), Ý nghĩa (bản chất), Cách dùng (khi nào dùng, với ai, trong tình huống nào).
4. Dùng nhiều câu điền chỗ trống (cloze) và câu sai cần sửa, vì người học phải tự nhớ ra câu trả lời.
5. Có thẻ "Phân biệt" với cấu trúc dễ nhầm, và thẻ "Sửa lỗi" về lỗi người Việt hay mắc (do tiếng Việt không chia thì, không có mạo từ…).
6. Ví dụ ngắn, đời thường, gần với cuộc sống người học (công việc, học tập, gia đình, du lịch). Đáp án phải rõ ràng, không mơ hồ.
${text ? '7. Dựa trên lý thuyết người học dán bên dưới. Nếu tài liệu có chỗ sai hoặc thiếu, hãy sửa cho đúng và bổ sung phần quan trọng còn thiếu.' : '7. Tự soạn nội dung chuẩn xác cho chủ điểm này.'}

CHỦ ĐIỂM: ${topic || '(tự xác định từ tài liệu bên dưới)'}
TRÌNH ĐỘ NGƯỜI HỌC: ${level}
SỐ THẺ NHỎ CẦN TẠO: khoảng ${n} (chia đều cho các loại: concept, form, use, contrast, error, cloze; ít nhất 2 thẻ cloze và 2 thẻ error)
${text ? `\nLÝ THUYẾT NGƯỜI HỌC DÁN VÀO:\n"""\n${String(text).slice(0, 12000)}\n"""\n` : ''}
CHỈ TRẢ VỀ MỘT ĐỐI TƯỢNG JSON hợp lệ (không giải thích, không markdown), đúng cấu trúc sau:
{
  "topic": "tên chủ điểm bằng tiếng Anh",
  "topic_vi": "tên tiếng Việt",
  "level": "A2|B1|B2|C1",
  "summary": "2-3 câu tiếng Việt tóm tắt bản chất của chủ điểm",
  "overview": {
    "word": "tên chủ điểm", "vi": "tên tiếng Việt + một câu nói nó dùng để làm gì",
    "core": "hình dung cốt lõi bằng tiếng Việt (hình ảnh, ẩn dụ hoặc dòng thời gian)",
    "form": [{"label": "Khẳng định|Phủ định|Nghi vấn|...", "formula": "S + have/has + V3"}],
    "uses": [{"when": "khi nào dùng (tiếng Việt)", "example": "câu tiếng Anh", "example_vi": "dịch"}],
    "signals": ["dấu hiệu nhận biết"],
    "contrast": [{"vs": "cấu trúc dễ nhầm", "diff": "khác nhau ở đâu (tiếng Việt)", "a": "ví dụ cấu trúc này", "b": "ví dụ cấu trúc kia"}],
    "mistakes": [{"wrong": "câu sai", "right": "câu đúng", "why": "vì sao (tiếng Việt)"}],
    "example": "câu ví dụ hay nhất", "example_vi": "dịch",
    "exercises": [{"kind": "mcq|cloze|fix|transform", "q": "đề bài, dùng ___ cho chỗ trống", "options": ["4 lựa chọn nếu mcq"], "answer": "đáp án (cloze: chỉ phần điền; fix/transform: cả câu đúng)", "accept": ["đáp án khác cũng đúng"], "explain": "giải thích ngắn tiếng Việt"}],
    "memory": {"story": "mẹo hình dung", "confuse": "dễ nhầm với gì và cách phân biệt"},
    "emoji": "1-2 emoji"
  },
  "cards": [
    {"gkind": "concept|form|use|contrast|error|cloze",
     "q": "mặt trước: MỘT câu hỏi ngắn hoặc một câu có ___ cần điền hoặc một câu sai cần sửa",
     "a": "mặt sau: đáp án ngắn gọn (cloze: chỉ phần điền; error: cả câu đã sửa)",
     "explain": "giải thích ngắn tiếng Việt vì sao",
     "examples": [{"en": "ví dụ", "vi": "dịch"}],
     "exercises": [{"kind": "mcq|cloze|fix|transform", "q": "...", "options": [], "answer": "...", "accept": [], "explain": "..."}]}
  ],
  "mindmap": {"text": "tên chủ điểm", "children": [
    {"text": "Bản chất", "children": [{"text": "..."}]},
    {"text": "Công thức", "children": [{"text": "Khẳng định: ..."}]},
    {"text": "Cách dùng", "children": [{"text": "..."}]},
    {"text": "Dấu hiệu", "children": [{"text": "..."}]},
    {"text": "Phân biệt", "children": [{"text": "..."}]},
    {"text": "Lỗi hay gặp", "children": [{"text": "..."}]}
  ]},
  "vocab": [{"word": "từ/cụm từ tiếng Anh hay đi kèm chủ điểm này (dấu hiệu, động từ đi kèm, cụm cố định)", "vi": "nghĩa", "why": "vì sao liên quan (tiếng Việt, ngắn)"}]
}
Yêu cầu thêm: overview.exercises đúng 8 bài trộn đủ 4 loại; mỗi thẻ trong "cards" có 0-2 bài tập; nhánh mindmap mỗi nhánh 2-6 ý, mỗi ý dưới 12 chữ; vocab 5-12 mục.`;
}

export function normGrammarResult(d: any) {
  if (!d || typeof d !== 'object') throw new Error('bad');
  const topic = S_(d.topic || d.overview?.word);
  if (!topic) throw new Error('no topic');
  const cards = (Array.isArray(d.cards) ? d.cards : [])
    .filter((c: any) => c && c.q && c.a)
    .map((c: any) => ({ ...c, gkind: GK[c.gkind] ? c.gkind : 'use' }));
  cards.sort((a: any, b: any) => GK_ORDER.indexOf(a.gkind) - GK_ORDER.indexOf(b.gkind));
  return {
    topic,
    topic_vi: S_(d.topic_vi),
    level: S_(d.level),
    summary: S_(d.summary),
    overview: d.overview && typeof d.overview === 'object' ? d.overview : null,
    cards,
    mindmap: d.mindmap || null,
    vocab: (Array.isArray(d.vocab) ? d.vocab : []).filter((v: any) => v && v.word),
  };
}

export async function aiGrammarTopic(opts: { topic?: string; text?: string; level?: string; n?: number }) {
  const res = await askAI(buildGrammarPrompt(opts), { tier: 'default' });
  return normGrammarResult(parseJSON(res.text));
}

export function grammarFolder(): string {
  const p = S.profile;
  if (p.folderTombs?.f_grammar) {
    const any = p.folders.find(f => f.kind === 'grammar');
    return any ? any.id : '';
  }
  let f = p.folders.find(x => x.kind === 'grammar' || x.name === 'Ngữ pháp');
  if (!f) {
    f = { id: 'f_grammar', name: 'Ngữ pháp', icon: '🧩', color: '', created: now(), kind: 'grammar' };
    p.folders.push(f);
    saveProfile();
  }
  return f.id;
}

export function grammarDecks(): DeckItem[] {
  return S.profile.decks.filter(
    d => d.kind === 'grammar' || [...S.words.values()].some(w => w.deck === d.id && ['grammar', 'gcard'].includes(w.type || 'word')),
  );
}

export function normMap(n: any): any {
  if (!n) return null;
  const t = S_(n.t ?? n.text ?? n.word);
  if (!t) return null;
  const ch = (n.c || n.children || []).map(normMap).filter(Boolean);
  return { t, ...(n.ref ? { ref: n.ref } : {}), ...(ch.length ? { c: ch } : {}) };
}

export async function aiGroupDeck(deck: DeckItem, ws: WordItem[]) {
  const list = ws.map(w => `${w.word} (${w.vi.split(';')[0]})`).join('\n');
  const res = await askAI(
    `Group these English items from the deck "${deck.name}" into 3–6 logical sub-branches for a semantic mind map (each group label in short Vietnamese, under 6 words). Every item belongs to one group.\nItems:\n${list}\nReturn ONLY JSON: {"groups":[{"name":"...","words":["..."]}]}`,
    { tier: 'quick' },
  );
  const d = parseJSON(res.text);
  const by = new Map(ws.map(w => [w.word.toLowerCase(), w]));
  const c = (d.groups || [])
    .map((g: any) => ({
      t: S_(g.name),
      c: (g.words || []).map((x: string) => {
        const w = by.get(S_(x).toLowerCase());
        return w ? { t: `${w.word} · ${w.vi.split(';')[0]}`.slice(0, 44), ref: w.id } : null;
      }).filter(Boolean),
    }))
    .filter((g: any) => g.t && g.c.length);
  if (!c.length) throw new Error('empty');
  return { t: deck.name, c };
}

export function createGrammarTopic(data: ReturnType<typeof normGrammarResult>, { withVocab = true, open = true } = {}) {
  const dk = createDeck({ name: data.topic, folder: grammarFolder(), icon: '🧩', desc: data.topic_vi || data.summary });
  dk.kind = 'grammar';
  dk.level = data.level;
  const t0 = now();
  let made = 0;
  const ovData: any = data.overview
    ? { ...data.overview, type: 'grammar', word: data.topic, cefr: data.level || data.overview.cefr, v: 2 }
    : { type: 'grammar', word: data.topic, cefr: data.level, vi: data.topic_vi, explain: data.summary, v: 2 };
  const ov = makeWord(ovData, dk.id);
  ov.topic = data.topic;
  ov.created = t0;
  persistWord(ov);
  made++;
  data.cards.forEach((c: any, i: number) => {
    const card = makeWord(
      {
        type: 'gcard',
        v: 2,
        word: c.q,
        vi: c.a,
        pos: 'ngữ pháp · ' + (GK[c.gkind]?.l || c.gkind),
        cefr: data.level,
        gkind: c.gkind,
        explain: c.explain,
        examples: c.examples,
        exercises: c.exercises,
        topic: data.topic,
        emoji: GK[c.gkind]?.ic || '🧩',
      },
      dk.id,
    );
    card.parent = ov.id;
    card.created = t0 + i + 1;
    persistWord(card);
    made++;
  });
  const mm = normMap(data.mindmap) || {
    t: data.topic,
    c: GK_ORDER.map(k => ({
      t: GK[k].l,
      c: data.cards.filter((c: any) => c.gkind === k).map((c: any) => ({ t: c.a.slice(0, 60) })),
    })).filter(g => g.c.length),
  };
  dk.mindmap = mm;
  saveProfile();
  let vQueued = 0;
  if (withVocab && data.vocab.length) {
    for (const v of data.vocab) {
      if (findByWord(v.word)) continue;
      S.profile.inbox.unshift({ id: ridStub(), word: S_(v.word), context: S_(v.why || data.topic), type: /\s/.test(S_(v.word)) ? 'phrase' : 'word', t: now() });
      vQueued++;
    }
    if (vQueued) saveProfile();
  }
  addLog('a', made);
  toast(`Đã tạo chủ điểm “${data.topic}” (${made} thẻ${vQueued ? `, ${vQueued} từ vào hộp chờ` : ''}).`, 'ok');
  if (open) {
    GR.topic = dk.id;
    if (S.route === 'grammar') render();
    else {
      DK.open = dk.id;
      location.hash = 'grammar';
    }
  }
  return { deck: dk, made, vQueued };
}

function ridStub() {
  return 'w_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

/* ================= Context Pack AI for Newsfeed ================= */
function buildAiContextPackResult(
  w: WordItem,
  rawText: string,
  rawVi: string,
  rawQuestion: { q?: string; answer?: string; distractors?: string[]; options?: string[]; explain?: string },
  grammarNote?: string,
): ContextPack {
  const wordLabel = w.type === 'phrase' ? phraseCore(w) : w.word;
  const answer = String(rawQuestion.answer || shortVi(w) || w.vi || wordLabel).trim();
  const candidateWrong = [
    ...(Array.isArray(rawQuestion.distractors) ? rawQuestion.distractors : []),
    ...(Array.isArray(rawQuestion.options) ? rawQuestion.options : []),
  ]
    .map(s => String(s || '').trim())
    .filter(s => s && norm(s) !== norm(answer));

  const wrongOpts: string[] = [];
  for (const cand of candidateWrong) {
    if (!wrongOpts.some(x => norm(x) === norm(cand))) wrongOpts.push(cand);
    if (wrongOpts.length >= 2) break;
  }
  if (wrongOpts.length < 2) {
    for (const fb of distractors(w, 4, 'vi')) {
      if (norm(fb) !== norm(answer) && !wrongOpts.some(x => norm(x) === norm(fb))) {
        wrongOpts.push(fb);
      }
      if (wrongOpts.length >= 2) break;
    }
  }

  const options = shuffle([answer, ...wrongOpts.slice(0, 2)]);
  const result: ContextPack = {
    text: String(rawText).trim(),
    vi: String(rawVi || '').trim(),
    targets: [w.word],
    grammarNote: String(grammarNote || '').trim() || undefined,
    questions: [
      {
        kind: 'mcq',
        q: String(rawQuestion.q || `Trong đoạn văn trên, “${wordLabel}” mang nghĩa nào?`),
        options,
        answer,
        explain: String(rawQuestion.explain || `“${wordLabel}” có nghĩa là “${answer}”.`),
      },
    ],
    created: now(),
    source: 'ai',
  };
  w.contextPack = result;
  persistWord(w);
  return result;
}

function isValidGeneratedExample(text: string, wordLabel: string, previousText?: string): boolean {
  const clean = String(text || '').trim();
  if (!clean || clean.length < 16) return false;
  if (previousText && norm(clean) === norm(previousText)) return false;
  const re = termRegex([wordLabel]);
  if (re && re.test(clean)) return true;
  return norm(clean).includes(norm(wordLabel));
}

export async function aiContextPack(w: WordItem, opts: { previousText?: string } = {}): Promise<ContextPack> {
  const wordLabel = w.type === 'phrase' ? phraseCore(w) : w.word;
  const posLabel = w.pos || (w.type === 'phrase' ? 'phrase' : '');
  const refExample = w.example || w.senses?.[0]?.example || '';

  // Fallback to original context or card data on any error
  const fallbackPack = (): ContextPack => {
    const fallbackText = refExample || `In daily life, ${wordLabel} is frequently used to express meaningful situations.`;
    const fallbackVi = w.vi || `Ngữ cảnh thực tế của ${wordLabel}.`;
    return {
      text: fallbackText,
      vi: fallbackVi,
      targets: [w.word],
      grammarNote: w.grammar?.[0] ? `${w.grammar[0].pattern || ''}: ${w.grammar[0].vi || ''}` : undefined,
      questions: [
        {
          kind: 'mcq',
          q: `Trong đoạn văn trên, “${wordLabel}” mang nghĩa nào?`,
          options: shuffle([shortVi(w) || w.vi || wordLabel, ...distractors(w, 2, 'vi')]),
          answer: shortVi(w) || w.vi || wordLabel,
          explain: `“${wordLabel}” có nghĩa là “${shortVi(w) || w.vi || wordLabel}”.`,
        },
      ],
      created: now(),
      source: 'ai',
    };
  };

  try {
    const shortMeaning = shortVi(w) || w.vi || wordLabel;
    const prompt = `You are an expert English-Vietnamese teacher and lexicographer.
Generate a completely fresh, natural, cohesive 3-5 sentence English Context Story (45-85 words) focused EXCLUSIVELY on ONE target item:
- Target keyword: "${wordLabel}"
- Part of speech: "${posLabel || 'standard usage'}"
- Vietnamese meaning: "${shortMeaning}"
${opts.previousText ? `- Use a completely different scenario from: "${opts.previousText}"` : ''}
Rules:
1. Feature ONLY "${wordLabel}" as the single target word/phrase.
2. Context Story must be 3-5 natural sentences.
3. Provide a full paragraph translation in "vi".
4. Provide 1 Quiz question with 3 choices (1 correct answer + 2 distractors of exact same part of speech) + short explanation.
5. Provide grammar analysis in "grammarNote" ONLY if there is a notable grammar/collocation pattern, else "".
Return ONLY valid JSON (no markdown fences, no extra text):
{
  "text": "3-5 sentence English story...",
  "vi": "Bản dịch toàn đoạn tiếng Việt...",
  "grammarNote": "",
  "question": {
    "q": "Trong đoạn văn trên, “${wordLabel}” mang nghĩa nào?",
    "answer": "${shortMeaning}",
    "distractors": ["đáp án nhiễu 1", "đáp án nhiễu 2"],
    "explain": "Giải thích ngắn gọn bằng tiếng Việt"
  }
}`;

    // Directly call Gemini API if key is available or via askAI/providerSample
    let rawText = '';
    if (aiOn()) {
      const res = await askAI(prompt, { tier: 'quick' });
      rawText = res.text;
    } else {
      const res = await fetch('/api/gemini/context', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          word: wordLabel,
          pos: posLabel,
          vi: w.vi || '',
          example: refExample,
          previousText: opts.previousText || '',
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (res.ok && payload?.text && payload?.question?.answer) {
        rawText = JSON.stringify(payload);
      } else {
        throw new Error(payload?.message || 'Gemini API error');
      }
    }

    const cleanedJson = rawText.replace(/```json/gi, '').replace(/```/g, '').trim();
    const pack = parseJSON<any>(cleanedJson);
    const q0 = pack?.question || pack?.questions?.[0];
    if (!pack?.text || !q0) {
      throw new Error('Invalid JSON structure from AI');
    }
    if (!isValidGeneratedExample(pack.text, wordLabel, opts.previousText)) {
      throw new Error('Generated example missing target word or duplicate');
    }
    return buildAiContextPackResult(w, pack.text, pack.vi, q0, pack.grammarNote);
  } catch {
    // Fallback gracefully to original context / card data without crashing
    return buildAiContextPackResult(
      w,
      refExample || `In professional environments, ${wordLabel} plays an important role.`,
      w.vi || `Ngữ cảnh thực tế của ${wordLabel}.`,
      {
        q: `Trong đoạn ngữ cảnh trên, từ mục tiêu “${wordLabel}” mang nghĩa gì?`,
        answer: shortVi(w) || w.vi || wordLabel,
        distractors: distractors(w, 2, 'vi'),
        explain: `“${wordLabel}” mang nghĩa “${shortVi(w) || w.vi || wordLabel}”.`,
      },
      w.grammar?.[0] ? `${w.grammar[0].pattern || ''}: ${w.grammar[0].vi || ''}` : undefined,
    );
  }
}

/* ================= Universal Contextual Dictionary AI ================= */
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
  viMeanings: { meaning: string; pos: string; isContextMatch: boolean }[];
  examples: { en: string; vi: string }[];
  collocations?: { en: string; vi: string }[];
  phrasalOrIdioms?: { phrase: string; vi: string }[];
  synonyms?: string[];
  antonyms?: string[];
  wordFamily?: { w: string; pos: string; vi: string }[];
  commonMistakes?: { wrong: string; right: string; why: string }[];
}

export async function aiDictionaryLookup(opts: {
  selectedText: string;
  lemma: string;
  sentence: string;
  paragraph: string;
  sourceModule: string;
  localHint?: unknown;
}): Promise<DictionaryAiPayload> {
  let serverErrorMsg = '';
  let serverStatus = 0;

  try {
    const res = await fetch('/api/gemini/dictionary', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(opts),
    });
    serverStatus = res.status;
    const payload = await res.json().catch(() => ({}));
    if (res.ok && payload?.headword && Array.isArray(payload?.viMeanings)) {
      return payload as DictionaryAiPayload;
    }
    serverErrorMsg = payload?.message || `Lỗi máy chủ (${res.status})`;
  } catch (err: any) {
    serverErrorMsg = err?.message || 'Không kết nối được máy chủ AI';
  }

  if (serverStatus === 503 && aiOn()) {
    const prompt = `You are a contextual English-Vietnamese dictionary engine.
Selected text: "${opts.selectedText}"
Candidate lemma: "${opts.lemma}"
Sentence: "${opts.sentence}"
Paragraph: "${opts.paragraph.slice(0, 600)}"
Module: "${opts.sourceModule}"
${opts.localHint ? `Local dictionary hint: ${JSON.stringify(opts.localHint).slice(0, 800)}` : ''}

Return ONLY valid JSON with:
{
  "headword": "base headword/phrase",
  "lemma": "base lemma",
  "isPhrase": true|false,
  "phraseSuggestion": "full phrase if user selected partial phrase in sentence, else ''",
  "ipa": "/.../",
  "ipaUs": "/.../",
  "posInContext": "part of speech in this sentence",
  "grammarRole": "grammatical form/role in sentence in Vietnamese",
  "cefr": "A1..C2 or ''",
  "contextualMeaning": "concise Vietnamese meaning in this sentence",
  "contextExplanation": "concise Vietnamese explanation of why it fits (or note if context missing)",
  "usageWarning": "Vietnamese warning if unnatural/wrong in sentence, else ''",
  "defEn": "short English learner definition",
  "viMeanings": [{"meaning": "...", "pos": "...", "isContextMatch": true}],
  "examples": [{"en": "...", "vi": "..."}],
  "collocations": [{"en": "...", "vi": "..."}],
  "phrasalOrIdioms": [{"phrase": "...", "vi": "..."}],
  "synonyms": ["..."],
  "antonyms": ["..."],
  "wordFamily": [{"w": "...", "pos": "...", "vi": "..."}],
  "commonMistakes": [{"wrong": "...", "right": "...", "why": "..."}]
}
Rules: NEVER fabricate IPA, collocations, or synonyms if uncertain; use [] or "" instead.`;
    const res = await askAI(prompt, { tier: 'quick' });
    const parsed = parseJSON<DictionaryAiPayload>(res.text);
    if (!parsed?.headword || !Array.isArray(parsed?.viMeanings)) {
      throw new Error('Phản hồi từ điển AI chưa đúng định dạng.');
    }
    return parsed;
  }

  throw { code: 'provider_error', message: serverErrorMsg || 'Chưa tra cứu được ngữ cảnh qua Gemini API.' };
}
