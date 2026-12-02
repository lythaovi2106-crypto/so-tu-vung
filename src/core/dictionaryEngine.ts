/**
 * Universal Dictionary Engine 1.0
 * Runs across both React Views and Legacy DOM Views.
 */
import { aiOn, askAI } from './ai';
import { FSRS } from './fsrs';
import { S, findByWord, persistWord, toast } from './store';
import type { SenseItem } from './types';
import { norm, now, parseJSON, rid } from './utils';

export interface DictionaryPayload {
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
  sourceModule?: string;
  sentence?: string;
}

/** Basic English lemmatizer so inflected words (e.g. "bachelors", "studied", "running") resolve cleanly */
export function lemmatizeEnglish(raw: string): string {
  const clean = String(raw || '')
    .trim()
    .replace(/^[^a-zA-Z'-]+|[^a-zA-Z'-]+$/g, '')
    .toLowerCase();
  if (!clean || clean.includes(' ')) return clean;

  const irregulars: Record<string, string> = {
    children: 'child',
    men: 'man',
    women: 'woman',
    people: 'person',
    mice: 'mouse',
    feet: 'foot',
    teeth: 'tooth',
    went: 'go',
    gone: 'go',
    done: 'do',
    did: 'do',
    been: 'be',
    was: 'be',
    were: 'be',
    had: 'have',
    has: 'have',
    made: 'make',
    took: 'take',
    taken: 'take',
    gave: 'give',
    given: 'give',
    saw: 'see',
    seen: 'see',
    wrote: 'write',
    written: 'write',
    spoke: 'speak',
    spoken: 'speak',
    bought: 'buy',
    brought: 'bring',
    thought: 'think',
    taught: 'teach',
    caught: 'catch',
    fought: 'fight',
    found: 'find',
    held: 'hold',
    kept: 'keep',
    left: 'leave',
    lost: 'lose',
    met: 'meet',
    paid: 'pay',
    said: 'say',
    sold: 'sell',
    sent: 'send',
    spent: 'spend',
    stood: 'stand',
    understood: 'understand',
    won: 'win',
    better: 'good',
    best: 'good',
    worse: 'bad',
    worst: 'bad',
  };
  if (irregulars[clean]) return irregulars[clean];
  if (clean.length <= 3) return clean;

  if (clean.endsWith('ies') && clean.length > 4) return clean.slice(0, -3) + 'y';
  if (clean.endsWith('ied') && clean.length > 4) return clean.slice(0, -3) + 'y';
  if (clean.endsWith('ves') && clean.length > 4) return clean.slice(0, -3) + 'f';
  if (/(ches|shes|sses|xes|zes)$/.test(clean) && clean.length > 4) return clean.slice(0, -2);
  if (clean.endsWith('s') && !clean.endsWith('ss') && !clean.endsWith('us') && !clean.endsWith('is')) {
    return clean.slice(0, -1);
  }
  if (clean.endsWith('ing') && clean.length > 5) {
    const stem = clean.slice(0, -3);
    if (/([bdfglmnprst])\1$/.test(stem)) return stem.slice(0, -1);
    return stem;
  }
  if (clean.endsWith('ed') && clean.length > 4) {
    const stem = clean.slice(0, -2);
    if (/([bdfglmnprst])\1$/.test(stem)) return stem.slice(0, -1);
    return stem;
  }
  return clean;
}

async function fetchFreeDictionaryFallback(query: string): Promise<Partial<DictionaryPayload> | null> {
  const candidates = [...new Set([query.trim().toLowerCase(), lemmatizeEnglish(query)])].filter(Boolean);
  for (const term of candidates) {
    if (term.includes(' ')) continue;
    try {
      const res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(term)}`);
      if (!res.ok) continue;
      const json = await res.json();
      const entry = Array.isArray(json) ? json[0] : null;
      if (!entry?.word) continue;

      const phonetics: any[] = Array.isArray(entry.phonetics) ? entry.phonetics : [];
      const ukPhon = phonetics.find(p => p.text && /uk/i.test(p.audio || ''))?.text || phonetics.find(p => p.text)?.text || entry.phonetic || '';
      const usPhon = phonetics.find(p => p.text && /us/i.test(p.audio || ''))?.text || '';

      const meanings: any[] = Array.isArray(entry.meanings) ? entry.meanings : [];
      const firstMeaning = meanings[0];
      const firstDef = firstMeaning?.definitions?.[0];

      const examples: { en: string; vi: string }[] = [];
      const synonyms = new Set<string>();
      const antonyms = new Set<string>();
      const viMeanings: { meaning: string; pos: string; isContextMatch: boolean }[] = [];

      meanings.forEach((m, mIdx) => {
        const pos = String(m.partOfSpeech || '');
        (m.synonyms || []).forEach((s: string) => synonyms.add(s));
        (m.antonyms || []).forEach((a: string) => antonyms.add(a));
        (m.definitions || []).slice(0, 2).forEach((d: any, dIdx: number) => {
          if (d.definition) {
            viMeanings.push({
              meaning: String(d.definition),
              pos,
              isContextMatch: mIdx === 0 && dIdx === 0,
            });
          }
          if (d.example && examples.length < 3) {
            examples.push({ en: String(d.example), vi: '' });
          }
          (d.synonyms || []).forEach((s: string) => synonyms.add(s));
          (d.antonyms || []).forEach((a: string) => antonyms.add(a));
        });
      });

      return {
        headword: String(entry.word),
        lemma: String(entry.word),
        isPhrase: false,
        ipa: ukPhon,
        ipaUs: usPhon,
        posInContext: String(firstMeaning?.partOfSpeech || ''),
        defEn: String(firstDef?.definition || ''),
        contextualMeaning: String(firstDef?.definition || ''),
        contextExplanation: 'Định nghĩa từ từ điển Anh–Anh chuẩn (cài Gemini API key trong Cài đặt để dịch nghĩa tiếng Việt theo ngữ cảnh).',
        viMeanings,
        examples,
        synonyms: [...synonyms].slice(0, 5),
        antonyms: [...antonyms].slice(0, 4),
      };
    } catch {
      // try next candidate
    }
  }
  return null;
}

export async function lookup(ctx: {
  selectedText: string;
  lemma?: string;
  sentence?: string;
  paragraph?: string;
  sourceModule?: string;
  localHint?: unknown;
}): Promise<DictionaryPayload> {
  const cleanText = String(ctx.selectedText || '').trim();
  const baseLemma = String(ctx.lemma || lemmatizeEnglish(cleanText) || cleanText).trim();
  const sentence = String(ctx.sentence || '').trim();
  const isPhrase = /\s+/.test(cleanText);

  const cacheKey = `sotuvung:dict:v2:${norm(cleanText)}:${norm(sentence).slice(0, 80)}`;
  try {
    const cachedRaw = localStorage.getItem(cacheKey);
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw);
      if (parsed?.headword && (parsed?.contextualMeaning || parsed?.viMeanings?.length)) {
        return parsed as DictionaryPayload;
      }
    }
  } catch {
    // ignore cache error
  }

  // Check if word already exists in user's notebook
  const existingCard = findByWord(cleanText) || findByWord(baseLemma);
  const localCardPayload: Partial<DictionaryPayload> | null = existingCard
    ? {
        headword: existingCard.word,
        lemma: baseLemma,
        isPhrase,
        ipa: existingCard.ipa || '',
        ipaUs: existingCard.ipa_us || '',
        posInContext: existingCard.pos || '',
        cefr: existingCard.cefr || '',
        contextualMeaning: existingCard.vi || '',
        contextExplanation: existingCard.explain || 'Từ này đã có sẵn trong Sổ từ vựng của bạn.',
        defEn: existingCard.def_en || '',
        viMeanings: (existingCard.senses?.length
          ? existingCard.senses.map((s, idx) => ({
              meaning: s.vi || existingCard.vi,
              pos: existingCard.pos || '',
              isContextMatch: idx === 0,
            }))
          : existingCard.vi
            ? [{ meaning: existingCard.vi, pos: existingCard.pos || '', isContextMatch: true }]
            : []),
        examples: existingCard.example
          ? [{ en: existingCard.example, vi: existingCard.example_vi || '' }]
          : [],
        collocations: existingCard.collocations || [],
        synonyms: existingCard.synonyms || [],
        antonyms: existingCard.antonyms || [],
        wordFamily: existingCard.family || [],
      }
    : null;

  // Fetch free dictionary in parallel for fast, verified IPA & definitions
  const freeDictPromise = fetchFreeDictionaryFallback(cleanText);

  if (aiOn()) {
    try {
      const freeDict = await freeDictPromise;
      const prompt = `You are an expert English–Vietnamese contextual dictionary engine.
Analyze the selected English word/phrase in its sentence context for a Vietnamese learner:
- Selected text: "${cleanText}"
- Base lemma candidate: "${baseLemma}"
- Sentence context: "${sentence || '(no surrounding sentence)'}"
${ctx.paragraph ? `- Paragraph: "${ctx.paragraph.slice(0, 500)}"` : ''}
${freeDict ? `- Verified English dictionary reference: ${JSON.stringify({ headword: freeDict.headword, ipa: freeDict.ipa, pos: freeDict.posInContext, defEn: freeDict.defEn })}` : ''}
${localCardPayload ? `- Learner's existing card meaning: "${localCardPayload.contextualMeaning}"` : ''}

Return ONLY valid JSON (no markdown fences, no commentary) with this exact schema:
{
  "headword": "standard base form (e.g. 'bachelor' if selected 'bachelors', keep phrases intact)",
  "lemma": "base lemma",
  "isPhrase": ${isPhrase},
  "phraseSuggestion": "full idiom/collocation if user only selected part of a fixed phrase in the sentence, else ''",
  "ipa": "/British IPA/",
  "ipaUs": "/American IPA/",
  "posInContext": "part of speech in Vietnamese & English, e.g. 'Danh từ (n)'",
  "grammarRole": "grammatical form/role in the sentence in Vietnamese (e.g. 'Danh từ số nhiều, làm tân ngữ')",
  "cefr": "A1|A2|B1|B2|C1|C2",
  "contextualMeaning": "concise, accurate Vietnamese meaning in this exact context",
  "contextExplanation": "1-2 short sentences in Vietnamese explaining the nuance and why it means this here",
  "usageWarning": "short Vietnamese note if it is a false friend or common trap, else ''",
  "defEn": "clear English definition in one sentence",
  "viMeanings": [
    {"meaning": "contextual Vietnamese meaning", "pos": "n/v/adj/...", "isContextMatch": true},
    {"meaning": "other common Vietnamese meaning if polysemous", "pos": "n/v/adj/...", "isContextMatch": false}
  ],
  "examples": [
    {"en": "Natural English example 1", "vi": "Bản dịch tiếng Việt 1"},
    {"en": "Natural English example 2", "vi": "Bản dịch tiếng Việt 2"}
  ],
  "collocations": [
    {"en": "common collocation 1", "vi": "nghĩa tiếng Việt"},
    {"en": "common collocation 2", "vi": "nghĩa tiếng Việt"}
  ],
  "synonyms": ["syn1", "syn2"],
  "antonyms": ["ant1"],
  "wordFamily": [{"w": "related word", "pos": "adj", "vi": "nghĩa tiếng Việt"}],
  "commonMistakes": [{"wrong": "wrong usage", "right": "correct usage", "why": "lý do tiếng Việt"}]
}`;

      const res = await askAI(prompt, { tier: 'quick' });
      const parsed = parseJSON<DictionaryPayload>(res.text);
      if (parsed?.headword && (parsed?.contextualMeaning || parsed?.viMeanings?.length)) {
        const result: DictionaryPayload = {
          headword: String(parsed.headword || baseLemma || cleanText).trim(),
          lemma: String(parsed.lemma || parsed.headword || baseLemma).trim(),
          isPhrase: Boolean(parsed.isPhrase ?? isPhrase),
          phraseSuggestion: parsed.phraseSuggestion || '',
          ipa: parsed.ipa || freeDict?.ipa || localCardPayload?.ipa || '',
          ipaUs: parsed.ipaUs || freeDict?.ipaUs || localCardPayload?.ipaUs || '',
          posInContext: parsed.posInContext || freeDict?.posInContext || '',
          grammarRole: parsed.grammarRole || '',
          cefr: parsed.cefr || '',
          contextualMeaning: String(parsed.contextualMeaning || parsed.viMeanings?.[0]?.meaning || '').trim(),
          contextExplanation: String(parsed.contextExplanation || '').trim(),
          usageWarning: parsed.usageWarning || '',
          defEn: parsed.defEn || freeDict?.defEn || '',
          viMeanings: Array.isArray(parsed.viMeanings) && parsed.viMeanings.length
            ? parsed.viMeanings
            : [{ meaning: String(parsed.contextualMeaning || ''), pos: parsed.posInContext || '', isContextMatch: true }],
          examples: Array.isArray(parsed.examples) && parsed.examples.length
            ? parsed.examples
            : freeDict?.examples || [],
          collocations: Array.isArray(parsed.collocations) ? parsed.collocations : [],
          phrasalOrIdioms: Array.isArray(parsed.phrasalOrIdioms) ? parsed.phrasalOrIdioms : [],
          synonyms: Array.isArray(parsed.synonyms) ? parsed.synonyms : freeDict?.synonyms || [],
          antonyms: Array.isArray(parsed.antonyms) ? parsed.antonyms : freeDict?.antonyms || [],
          wordFamily: Array.isArray(parsed.wordFamily) ? parsed.wordFamily : [],
          commonMistakes: Array.isArray(parsed.commonMistakes) ? parsed.commonMistakes : [],
          sourceModule: ctx.sourceModule,
          sentence,
        };
        try {
          localStorage.setItem(cacheKey, JSON.stringify(result));
        } catch {
          // ignore storage quota
        }
        return result;
      }
    } catch {
      // Fall through cleanly to localCardPayload / freeDict
    }
  }

  const freeDict = await freeDictPromise;
  const fallbackSource = localCardPayload || freeDict;
  if (fallbackSource) {
    return {
      headword: fallbackSource.headword || baseLemma || cleanText,
      lemma: fallbackSource.lemma || baseLemma || cleanText,
      isPhrase: Boolean(fallbackSource.isPhrase ?? isPhrase),
      ipa: fallbackSource.ipa || '',
      ipaUs: fallbackSource.ipaUs || '',
      posInContext: fallbackSource.posInContext || '',
      grammarRole: cleanText.toLowerCase() !== (fallbackSource.headword || baseLemma).toLowerCase()
        ? `Dạng biến thể của “${fallbackSource.headword || baseLemma}”`
        : '',
      cefr: fallbackSource.cefr || '',
      contextualMeaning: fallbackSource.contextualMeaning || fallbackSource.defEn || '',
      contextExplanation: fallbackSource.contextExplanation || '',
      defEn: fallbackSource.defEn || '',
      viMeanings: fallbackSource.viMeanings || [],
      examples: fallbackSource.examples || [],
      collocations: fallbackSource.collocations || [],
      synonyms: fallbackSource.synonyms || [],
      antonyms: fallbackSource.antonyms || [],
      wordFamily: fallbackSource.wordFamily || [],
      sourceModule: ctx.sourceModule,
      sentence,
    };
  }

  return {
    headword: baseLemma || cleanText,
    lemma: baseLemma || cleanText,
    isPhrase,
    ipa: '',
    ipaUs: '',
    posInContext: '',
    grammarRole: '',
    cefr: '',
    contextualMeaning: '',
    contextExplanation: aiOn()
      ? 'Không tra được từ này lúc này (AI đang bận hoặc từ chưa có trong từ điển). Hãy thử lại sau vài giây.'
      : 'Chưa cài Gemini API key. Vào Cài đặt → AI để dán API key miễn phí giúp tra cứu đầy đủ nghĩa tiếng Việt theo ngữ cảnh.',
    defEn: '',
    viMeanings: [],
    examples: [],
    collocations: [],
    phrasalOrIdioms: [],
    synonyms: [],
    antonyms: [],
    wordFamily: [],
    commonMistakes: [],
    sourceModule: ctx.sourceModule,
    sentence,
  };
}

export async function mergeIntoNotebook(
  entry: DictionaryPayload,
  opts?: {
    deck?: string;
    note?: string;
    mysentence?: string;
    pinned?: boolean;
    sourceModule?: string;
  },
) {
  const text = (entry.headword || entry.lemma).trim();
  const existing = findByWord(text) || findByWord(entry.lemma);
  const newSenses: SenseItem[] = entry.viMeanings.map(m => ({
    vi: m.meaning,
    def_en: '',
    example: '',
    example_vi: '',
  }));

  const wordItem = {
    id: rid(),
    type: (entry.isPhrase ? 'phrase' : 'word') as 'word' | 'phrase',
    v: 2,
    word: text,
    pos: entry.posInContext ?? '',
    ipa: entry.ipa ?? '',
    ipa_us: entry.ipaUs ?? '',
    syll: '',
    cefr: entry.cefr ?? '',
    register: '',
    freq: '',
    def_en: entry.defEn ?? '',
    core: '',
    vi: entry.contextualMeaning || entry.viMeanings[0]?.meaning || '',
    suggest: [],
    example: entry.examples[0]?.en ?? entry.sentence ?? '',
    example_vi: entry.examples[0]?.vi ?? '',
    senses: newSenses,
    synonyms: entry.synonyms ?? [],
    antonyms: entry.antonyms ?? [],
    related: [],
    synonym_sentences: [],
    collocations: entry.collocations ?? [],
    family: entry.wordFamily ?? [],
    grammar: entry.grammarRole ? [{ pattern: entry.grammarRole, vi: entry.contextExplanation || '', example: entry.sentence || '' }] : [],
    mistakes: entry.commonMistakes ?? [],
    func: '',
    structure: '',
    variations: [],
    examples: entry.examples.map(e => ({ en: e.en, vi: e.vi })),
    gkind: '',
    explain: entry.contextExplanation ?? '',
    topic: entry.sourceModule ?? '',
    form: [],
    uses: [],
    signals: [],
    contrast: [],
    exercises: [],
    grammarHtml: '',
    mnemonic: '',
    emoji: '',
    image: '',
    context: entry.sentence ?? '',
    memory: {},
    note: opts?.note ?? '',
    mysentence: opts?.mysentence ?? '',
    enc: 0,
    asp: {},
    deck: opts?.deck ?? (S.profile.decks[0]?.id || 'all'),
    starred: !!opts?.pinned,
    created: now(),
    srs: FSRS.blank(),
    upd: now(),
  };

  if (existing) {
    const merged: any = {
      ...existing,
      ipa: existing.ipa || wordItem.ipa,
      ipa_us: existing.ipa_us || wordItem.ipa_us,
      pos: existing.pos || wordItem.pos,
      cefr: existing.cefr || wordItem.cefr,
      def_en: existing.def_en || wordItem.def_en,
      vi: existing.vi || wordItem.vi,
      example: existing.example || wordItem.example,
      example_vi: existing.example_vi || wordItem.example_vi,
      senses: [...(existing.senses || []), ...newSenses].slice(0, 6),
      examples: [...(existing.examples || []), ...wordItem.examples].slice(0, 6),
      collocations: [...(existing.collocations || []), ...wordItem.collocations].slice(0, 10),
      synonyms: [...new Set([...(existing.synonyms || []), ...wordItem.synonyms])],
      antonyms: [...new Set([...(existing.antonyms || []), ...wordItem.antonyms])],
      upd: now(),
    };
    if (opts?.note) merged.note = opts.note;
    if (opts?.mysentence) merged.mysentence = opts.mysentence;
    persistWord(merged);
    toast(`Đã cập nhật nghĩa mới vào thẻ “${existing.word}” (giữ nguyên lịch FSRS).`, 'ok');
    return merged;
  }

  persistWord(wordItem as any);
  toast(`Đã lưu “${text}” vào Sổ từ vựng!`, 'ok');
  return wordItem;
}

export async function processSelection(
  text: string,
  options?: {
    lemma?: string;
    sentence?: string;
    paragraph?: string;
    sourceModule?: string;
    localHint?: unknown;
  },
): Promise<DictionaryPayload> {
  return await lookup({ selectedText: text, ...(options ?? {}) });
}