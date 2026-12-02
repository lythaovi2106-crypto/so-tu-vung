export type DictionarySourceModule =
  | 'feed'
  | 'home'
  | 'study'
  | 'hackers'
  | 'decks'
  | 'grammar'
  | 'games'
  | 'library'
  | 'method'
  | 'modal'
  | 'other';

export interface DictionaryLookupInput {
  selectedText: string;
  sentence: string;
  paragraph: string;
  sourceModule: DictionarySourceModule;
  forceAiRetry?: boolean;
}

export interface DictionaryMeaningItem {
  meaning: string;
  pos: string;
  isContextMatch: boolean;
}

export interface DictionaryEntry {
  headword: string;
  lemma: string;
  selectedForm: string;
  isPhrase: boolean;
  phraseSuggestion?: string;
  ipa: string;
  ipaUs: string;
  posInContext: string;
  grammarRole?: string;
  cefr?: string;
  contextualMeaning?: string;
  contextExplanation?: string;
  usageWarning?: string;
  defEn?: string;
  viMeanings: DictionaryMeaningItem[];
  collocations: { en: string; vi: string }[];
  phrasalOrIdioms: { phrase: string; vi: string }[];
  synonyms: string[];
  antonyms: string[];
  wordFamily: { w: string; pos: string; vi: string }[];
  examples: { en: string; vi: string }[];
  commonMistakes: { wrong: string; right: string; why: string }[];
  sourceSentence: string;
  sourceModule: DictionarySourceModule;
  lookupSource: 'store' | 'hackers' | 'cache' | 'ai';
  existingWordId?: string;
  aiError?: string;
  aiIncomplete?: boolean;
}

export interface DictionarySaveOptions {
  starred?: boolean;
  note?: string;
  mySentence?: string;
  addToReviewQueue?: boolean;
}

export interface DictionarySaveResult {
  word: import('./types').WordItem;
  created: boolean;
  updatedFields: string[];
}
