/**
 * Universal Dictionary Engine 1.0
 * Runs across both React Views and Legacy DOM Views.
 */
import { S, persistWord, findByWord } from './store';
import { FSRS } from './fsrs';
import type { DictionaryAiPayload } from './ai';
import { rid, now } from './utils';
import type { SenseItem } from './types';

export interface DictionaryPayload extends DictionaryAiPayload {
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


export async function lookup(
  ctx: {
    selectedText: string;
    lemma?: string;
    sentence?: string;
    paragraph?: string;
    sourceModule?: string;
    localHint?: unknown;
  }
): Promise<DictionaryPayload> {
  const body = ctx;
  const rawBody: Record<string, any> =
    body.localHint !== undefined
      ? { ...body, localHint: JSON.stringify(body.localHint) }
      : { ...body };

  // 1. Try internal cache first
  const cacheKey = 'sotuvung:v1:' + (S.uid || 'local');
  const cachedRaw = localStorage.getItem(cacheKey);
  let cached: any = null;
  if (cachedRaw) {
    try { cached = JSON.parse(cachedRaw); } catch { cached = null; }
  }
  if (cached) {
    try {
      const parsed = typeof cached === 'string' ? JSON.parse(cached) : cached;
      if (parsed?.headword && Array.isArray(parsed?.viMeanings)) {
        return {
          headword: parsed.headword!,
          lemma: parsed.headword!,
          isPhrase: false,
          ipa: parsed.ipa ?? '',
          ipaUs: parsed.ipaUs ?? '',
          posInContext: parsed.posInContext ?? '',
          grammarRole: parsed.grammarRole ?? '',
          cefr: parsed.cefr ?? '',
          contextualMeaning: parsed.contextualMeaning ?? '',
          contextExplanation: parsed.contextExplanation ?? '',
          usageWarning: parsed.usageWarning ?? '',
          defEn: parsed.defEn ?? '',
          viMeanings: parsed.viMeanings,
          examples: parsed.examples ?? [],
          collocations: parsed.collocations ?? [],
          phrasalOrIdioms: parsed.phrasalOrIdioms ?? [],
          synonyms: parsed.synonyms ?? [],
          antonyms: parsed.antonyms ?? [],
          wordFamily: parsed.wordFamily ?? [],
          commonMistakes: parsed.commonMistakes ?? [],
        };
      }
    } catch {}
  }
  // 2. Try Gemini API if cache missing/stale
  try {
    const res = await fetch('/api/gemini/dictionary', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(rawBody),
    });
    const payloadRaw = await res.json().catch(() => ({}));
    if (res.ok && payloadRaw?.headword && Array.isArray(payloadRaw?.viMeanings)) {
      const parsed = payloadRaw as DictionaryPayload;
      try { localStorage.setItem(cacheKey, JSON.stringify(parsed)); } catch {}
      return parsed;
    }
    if (res.status === 503) {
      const retryRes = await fetch('/api/gemini/dictionary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(rawBody),
      });
      const retryPayload = await retryRes.json().catch(() => ({}));
      if (retryRes.ok && retryPayload?.headword && Array.isArray(retryPayload?.viMeanings)) {
        return retryPayload as DictionaryPayload;
      }
    }
    throw new Error(`Gemini API failed (${res.status}): ${payloadRaw?.message || 'unknown'}`);
  } catch (err: any) {
    if (err?.code === 'GEMINI_ERROR' || err?.status >= 400) {
      throw new Error(err?.message || 'Failed to look up dictionary. Please try again.');
    }
  }

  // 3. Never fabricate data – return empty-but-valid shape
  return {
    headword: rawBody.selectedText.trim(),
    lemma: rawBody.lemma ?? rawBody.selectedText.trim(),
    isPhrase: false,
    ipa: '', ipaUs: '', posInContext: '', grammarRole: '', cefr: '',
    contextualMeaning: '', contextExplanation: '', usageWarning: '', defEn: '',
    viMeanings: [], examples: [], collocations: [], phrasalOrIdioms: [],
    synonyms: [], antonyms: [], wordFamily: [], commonMistakes: [],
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
  }
) {
  const text = entry.headword.trim();
  const existing = findByWord(text);
  const wordItem = {
    id: rid(),
    type: 'word' as const,
    v: 0,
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
    vi: entry.contextualMeaning ?? '',
    suggest: [],
    example: entry.examples[0]?.en ?? '',
    example_vi: entry.examples[0]?.vi ?? '',
    senses: entry.viMeanings.map((m) => ({ vi: m.meaning, def_en: '', example: '', example_vi: '' })) as SenseItem[],
    synonyms: entry.synonyms ?? [],
    antonyms: entry.antonyms ?? [],
    related: [],
    synonym_sentences: [],
    collocations: entry.collocations ?? [],
    family: entry.wordFamily ?? [],
    grammar: entry.grammarRole ? [{ role: entry.grammarRole, note: '' }] : [],
    mistakes: entry.commonMistakes ?? [],
    func: '',
    structure: '',
    variations: [],
    examples: entry.examples.map((e) => ({ en: e.en, vi: e.vi })),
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
    deck: opts?.deck ?? 'all',
    starred: !!opts?.pinned,
    created: now(),
    srs: FSRS.blank(),
    upd: 0,
  };

  if (existing) {
    const merged: any = { ...existing, ...wordItem };
    merged.id = existing.id;
    merged.created = existing.created;
    merged.srs = existing.srs;
    if (wordItem.examples.length) merged.examples = [...new Set([...merged.examples, ...wordItem.examples])];
    merged.deck = opts?.deck ?? merged.deck ?? 'all';
    merged.starred = opts?.pinned ?? merged.starred;
    if (opts?.note) merged.note = opts.note;
    if (opts?.mysentence) merged.mysentence = opts.mysentence;
    if (opts?.sourceModule) merged.topic = opts.sourceModule;
    Object.assign(merged, existing);
    persistWord(merged);
    return merged;
  }
  persistWord(wordItem);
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
  }
): Promise<DictionaryPayload> {
  return await lookup({ selectedText: text, ...(options ?? {} ) });
}
