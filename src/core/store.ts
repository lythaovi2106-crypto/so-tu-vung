import { useEffect, useState } from 'react';
import hackersRaw from '../data/hackers.json';
import { FSRS } from './fsrs';
import { ITEM_TYPES, SAMPLE_DECK, SAMPLE_DECK2, SAMPLE_EXTRA, SAMPLE_WORDS, isLexical } from './sampleData';
import { DictationHandle, Speech, configureSpeech, makeDictation } from './speech';
import type {
  DayLog,
  DeckItem,
  FolderItem,
  ItemType,
  Profile,
  RouteKey,
  WordItem,
} from './types';
import {
  $,
  $$,
  DAY,
  MIN,
  arr,
  clamp,
  clone,
  dayKey,
  daysBetween,
  debounce,
  endOfToday,
  esc,
  norm,
  now,
  pick,
  posGroup,
  PosGroup,
  rid,
} from './utils';

/* ================= Storage & Sync Keys (100% Backward Compatible) ================= */
export const IDB = {
  db: null as IDBDatabase | null,
  open(): Promise<IDBDatabase> {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((res, rej) => {
      const r = indexedDB.open('sotuvung', 1);
      r.onupgradeneeded = () => {
        if (!r.result.objectStoreNames.contains('kv')) {
          r.result.createObjectStore('kv');
        }
      };
      r.onsuccess = () => {
        this.db = r.result;
        res(this.db);
      };
      r.onerror = () => rej(r.error);
    });
  },
  async get<T = any>(k: string): Promise<T | undefined> {
    const db = await this.open();
    return new Promise((res, rej) => {
      const q = db.transaction('kv').objectStore('kv').get(k);
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
  },
  async set(k: string, v: any): Promise<void> {
    const db = await this.open();
    return new Promise((res, rej) => {
      const t = db.transaction('kv', 'readwrite');
      t.objectStore('kv').put(v, k);
      t.oncomplete = () => res();
      t.onerror = () => rej(t.error);
    });
  },
};

export const LS = {
  get<T>(k: string, d: T): T {
    try {
      const v = localStorage.getItem(k);
      return v ? JSON.parse(v) : d;
    } catch {
      return d;
    }
  },
  set(k: string, v: unknown): void {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      // ignore
    }
  },
};

export interface AiConfig {
  provider: 'none' | 'gemini' | 'anthropic';
  key: string;
  model: string;
}

export const AICFG = (): AiConfig => LS.get<AiConfig>('sotuvung:ai', { provider: 'none', key: '', model: '' });

export interface SyncConfig {
  token: string;
  gistId: string;
  last: number;
  auto: boolean;
}

/* ================= Global Mutable Store ================= */
export const DK = { folder: null as string | null, open: null as string | null, sel: new Set<string>() };
export const GR = { topic: null as string | null };
export const LIB = { q: '', deck: 'all', state: 'all', type: 'all', sort: 'created', sel: new Set<string>(), limit: 120 };
export const HK = { day: null as number | null };

export let STUDY_PRESET: (() => any) | null = null;
export function setStudyPreset(fn: (() => any) | null): void {
  STUDY_PRESET = fn;
}

export let FEED_SESSION_REVIEWS = 0;
export function setFeedSessionReviews(n: number): void {
  FEED_SESSION_REVIEWS = n;
}

export interface AppState {
  words: Map<string, WordItem>;
  profile: Profile;
  log: { days: Record<string, DayLog>; upd?: number };
  uid: string | null;
  mode: string;
  cloudLoaded: boolean;
  caps: {
    sample: ((prompt: string, opts?: any) => Promise<{ text: string; truncated?: boolean }>) | null;
    tts: any;
    dictation: DictationHandle | null;
  };
  route: RouteKey;
  onKey: ((e: KeyboardEvent) => void) | null;
  cleanup: (() => void)[];
  busy: boolean;
  tombs: Record<string, number>;
}

export function defaultProfile(): Profile {
  return {
    coins: 0,
    earned: 0,
    streak: 0,
    lastDay: null,
    freezes: 0,
    decks: [{ id: 'Chung', name: 'Chung', folder: '', icon: '📘', desc: 'Bộ mặc định', created: 0 }],
    deletedDeckIds: [],
    deletedWordIds: [],
    folders: [],
    folderTombs: {},
    inbox: [],
    accentTheme: 'leaf',
    owned: ['leaf'],
    sampleLoaded: false,
    settings: {
      newPerDay: 10,
      retention: 0.9,
      studyMode: 'smart',
      voice: 'auto',
      voiceName: '',
      accent: 'uk',
      rate: 0.95,
      autoplay: true,
      sfx: true,
      goal: 30,
      showVi: true,
      scope: 'all',
      maxRev: 200,
      newOrder: 'added',
      themeMode: 'light',
      customAccent: '',
      notificationsEnabled: false,
      notificationTime: '19:00',
      notificationLeadDays: 0,
      notificationLastDay: null,
    },
  };
}

export const S: AppState = {
  words: new Map(),
  profile: defaultProfile(),
  log: { days: {} },
  uid: null,
  mode: 'device',
  cloudLoaded: true,
  caps: { sample: null, tts: null, dictation: null },
  route: 'home',
  onKey: null,
  cleanup: [],
  busy: false,
  tombs: {},
};

/* ================= React Store Pub/Sub & Callback Registries ================= */
let storeTick = 0;
const storeListeners = new Set<() => void>();

export function emitStore(): void {
  storeTick++;
  storeListeners.forEach(fn => {
    try {
      fn();
    } catch {
      // ignore
    }
  });
}

export function subscribeStore(fn: () => void): () => void {
  storeListeners.add(fn);
  return () => storeListeners.delete(fn);
}

export function useStoreTick(): number {
  const [tick, setTick] = useState(storeTick);
  useEffect(() => subscribeStore(() => setTick(storeTick)), []);
  return tick;
}

type OpenWordFn = (id: string) => void;
type OpenCustomStudyFn = (scope?: string) => void;
type RouteRenderFn = () => void;
type StopGameFn = () => void;
type HkHomeCardFn = () => string;

let _openWord: OpenWordFn = () => {};
let _openCustomStudy: OpenCustomStudyFn = () => {};
let _routeRender: RouteRenderFn = () => emitStore();
let _stopGame: StopGameFn = () => {};
let _hkHomeCard: HkHomeCardFn = () => '';

export function registerOpenWord(fn: OpenWordFn): void {
  _openWord = fn;
}
export function openWord(id: string): void {
  _openWord(id);
}

export function registerOpenCustomStudy(fn: OpenCustomStudyFn): void {
  _openCustomStudy = fn;
}
export function openCustomStudy(scope?: string): void {
  _openCustomStudy(scope);
}

export function registerRouteRender(fn: RouteRenderFn): void {
  _routeRender = fn;
}
export function render(): void {
  emitStore();
  _routeRender();
}

export function registerStopGame(fn: StopGameFn): void {
  _stopGame = fn;
}
export function stopGame(): void {
  _stopGame();
}

export function registerHkHomeCard(fn: HkHomeCardFn): void {
  _hkHomeCard = fn;
}
export function getHkHomeCardHtml(): string {
  return _hkHomeCard();
}

let softTimer: ReturnType<typeof setTimeout> | undefined;
export function rerenderSoft(): void {
  emitStore();
  clearTimeout(softTimer);
  softTimer = setTimeout(() => {
    if (
      !S.busy &&
      ['home', 'feed', 'library', 'stats', 'games', 'prefs', 'decks', 'hackers', 'grammar'].includes(S.route) &&
      !document.querySelector('.modal-back') &&
      !(document.activeElement as HTMLElement | null)?.matches?.('input,textarea,select')
    ) {
      render();
    }
  }, 120);
}

/* ================= Cache & Snapshots ================= */
export const cacheKey = (): string => 'sotuvung:v1:' + (S.uid || 'local');
export function snapshot() {
  return { words: [...S.words.values()], profile: S.profile, log: S.log, tombs: S.tombs };
}

export function cacheSave(): void {
  const snap = snapshot();
  let txt = '';
  try {
    txt = JSON.stringify(snap);
    if (txt.length < 4e6) localStorage.setItem(cacheKey(), txt);
  } catch {
    // fallback without images if needed
  }
  IDB.set('data', txt ? JSON.parse(txt) : clone(snap)).catch(() => {});
}

export const cacheSaveSoon = debounce(cacheSave, 400);
export const flushNow = (): void => {
  try {
    cacheSave();
  } catch {
    // ignore
  }
};

export function cacheLoad(key = cacheKey()): any {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function exportData() {
  return { app: 'sotuvung', version: 2, exported: new Date().toISOString(), ...clone(snapshot()) };
}

function deckIdAliases(decks: unknown): Map<string, string> {
  const byId = new Map<string, DeckItem>();
  for (const raw of Array.isArray(decks) ? decks : []) {
    if (!raw) continue;
    const deck: DeckItem =
      typeof raw === 'string'
        ? { id: raw, name: raw, folder: '', icon: '📘', desc: '', created: 0 }
        : raw;
    if (!deck.id) continue;
    byId.set(deck.id, {
      ...byId.get(deck.id),
      ...deck,
      folder: deck.folder || '',
      icon: deck.icon || '📘',
      desc: deck.desc || '',
      created: deck.created || 0,
    });
  }
  const aliases = new Map<string, string>();
  const canonicalByDay = new Map<number, string>();
  for (const deck of byId.values()) {
    if (typeof deck.hk !== 'number') continue;
    const current = canonicalByDay.get(deck.hk);
    if (!current || deck.id.localeCompare(current) < 0) {
      canonicalByDay.set(deck.hk, deck.id);
    }
  }
  for (const deck of byId.values()) {
    aliases.set(
      deck.id,
      typeof deck.hk === 'number'
        ? canonicalByDay.get(deck.hk) || deck.id
        : deck.id,
    );
  }
  return aliases;
}

function uniqueDecks(decks: unknown): DeckItem[] {
  const sourceById = new Map<string, DeckItem>();
  for (const raw of Array.isArray(decks) ? decks : []) {
    if (!raw) continue;
    const deck: DeckItem =
      typeof raw === 'string'
        ? { id: raw, name: raw, folder: '', icon: '📘', desc: '', created: 0 }
        : raw;
    if (!deck.id) continue;
    sourceById.set(deck.id, {
      ...sourceById.get(deck.id),
      ...deck,
      folder: deck.folder || '',
      icon: deck.icon || '📘',
      desc: deck.desc || '',
      created: deck.created || 0,
    });
  }
  const sourceDecks = [...sourceById.values()];
  const aliases = deckIdAliases(sourceDecks);
  const canonicalFirst = sourceDecks.sort((a, b) => {
    const aCanonical = aliases.get(a.id) === a.id;
    const bCanonical = aliases.get(b.id) === b.id;
    if (aCanonical !== bCanonical) return aCanonical ? -1 : 1;
    return a.id.localeCompare(b.id);
  });
  const byId = new Map<string, DeckItem>();
  for (const deck of canonicalFirst) {
    const id = aliases.get(deck.id) || deck.id;
    const previous = byId.get(id);
    byId.set(id, {
      ...deck,
      ...previous,
      id,
      folder: previous?.folder ?? deck.folder,
      icon: previous?.icon || deck.icon || '📘',
      desc: previous?.desc || deck.desc || '',
      created: previous?.created || deck.created || 0,
    });
  }
  return [...byId.values()];
}

function uniqueIds(ids: unknown): string[] {
  return [...new Set((Array.isArray(ids) ? ids : []).filter((id): id is string => typeof id === 'string' && Boolean(id)))];
}

export function pruneDeletedDecks(profile: Profile): Profile {
  const p = profile || defaultProfile();
  const aliases = deckIdAliases(p.decks);
  const deletedDeckIds = new Set(uniqueIds(p.deletedDeckIds));
  for (const [id, canonical] of aliases) {
    if (deletedDeckIds.has(id)) deletedDeckIds.add(canonical);
  }
  p.deletedDeckIds = [...deletedDeckIds];
  p.deletedWordIds = uniqueIds(p.deletedWordIds);
  const deleted = new Set(p.deletedDeckIds);
  p.decks = uniqueDecks(p.decks).filter(deck => !deleted.has(deck.id));
  if (p.hk?.decks) {
    for (const [day, deckId] of Object.entries(p.hk.decks)) {
      const canonical = aliases.get(deckId) || deckId;
      if (deleted.has(canonical) || deleted.has(deckId)) delete p.hk.decks[Number(day)];
      else p.hk.decks[Number(day)] = canonical;
    }
  }

  const scope = p.settings?.scope || '';
  if (scope.startsWith('d:') && deleted.has(scope.slice(2))) {
    p.settings.scope = 'all';
  } else if (scope.startsWith('m:')) {
    const remaining = scope
      .slice(2)
      .split(',')
      .filter(id => id && !deleted.has(id));
    p.settings.scope = remaining.length ? `m:${remaining.join(',')}` : 'all';
  }
  return p;
}

export function pruneDeletedFolders(profile: Profile): Profile {
  const p = profile || defaultProfile();
  const tombs = p.folderTombs || {};
  const byId = new Map((p.folders || []).filter(f => f && f.id).map(f => [f.id, f]));
  const removed = new Set(Object.keys(tombs));
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of byId.values()) {
      const parent = f.parentId || f.parent || f.parentFolder || '';
      if (parent && removed.has(parent) && !removed.has(f.id)) {
        removed.add(f.id);
        if (!tombs[f.id]) tombs[f.id] = now();
        changed = true;
      }
    }
  }
  p.folders = [...byId.values()].filter(f => !removed.has(f.id));
  p.decks = uniqueDecks(p.decks).map(d => (removed.has(d.folder) ? { ...d, folder: '' } : d));
  if (p.settings?.scope && removed.has(p.settings.scope.slice(2))) p.settings.scope = 'all';
  p.folderTombs = tombs;
  return p;
}

export function mergeProfile(p: Partial<Profile> | undefined): Profile {
  const base = defaultProfile();
  if (!p) return base;
  const aliases = deckIdAliases(p.decks);
  const out: Profile = {
    ...base,
    ...p,
    settings: { ...base.settings, ...(p.settings || {}) },
    inbox: p.inbox || [],
    owned: p.owned || ['leaf'],
    folders: p.folders || [],
    folderTombs: { ...(p.folderTombs || {}) },
    hk: p.hk
      ? { ...p.hk, decks: { ...(p.hk.decks || {}) } }
      : p.hk,
    deletedDeckIds: uniqueIds(p.deletedDeckIds),
    deletedWordIds: uniqueIds(p.deletedWordIds),
    decks: Array.isArray(p.decks)
      ? uniqueDecks(p.decks)
      : base.decks,
  };
  if (!(p.settings && p.settings.scope)) {
    const old = (p.settings as any)?.deck;
    out.settings.scope = old && old !== 'all' ? 'd:' + old : 'all';
  }
  if (out.hk?.decks) {
    for (const [day, deckId] of Object.entries(out.hk.decks)) {
      out.hk.decks[Number(day)] = aliases.get(deckId) || deckId;
    }
  }
  return pruneDeletedDecks(pruneDeletedFolders(out));
}

export function mergeData(a: any, b: any) {
  a = a || {};
  b = b || {};
  const tombs: Record<string, number> = { ...(a.tombs || {}) };
  for (const [k, v] of Object.entries<number>(b.tombs || {})) {
    tombs[k] = Math.max(tombs[k] || 0, v);
  }
  const words = new Map<string, WordItem>();
  for (const w of [...(a.words || []), ...(b.words || [])]) {
    if (!w || !w.id) continue;
    const cur = words.get(w.id);
    if (!cur || (w.upd || 0) > (cur.upd || 0)) words.set(w.id, w);
  }
  for (const [id, t] of Object.entries(tombs)) {
    const w = words.get(id);
    if (w && (w.upd || 0) <= t) words.delete(id);
  }
  const pa = a.profile;
  const pb = b.profile;
  const aliases = deckIdAliases([
    ...(pa?.decks || []),
    ...(pb?.decks || []),
  ]);
  let profile: Profile = !pa ? mergeProfile(pb) : !pb ? mergeProfile(pa) : (pb.upd || 0) > (pa.upd || 0) ? mergeProfile(pb) : mergeProfile(pa);
  if (pa && pb) {
    profile = clone(profile);
    const other = (pb.upd || 0) > (pa.upd || 0) ? pa : pb;
    const union = <T extends string | { id: string }>(x: T[] | undefined, y: T[] | undefined) => {
      const m = new Map((y || []).filter(Boolean).map(i => [typeof i === 'string' ? i : i.id, i]));
      (x || []).forEach(i => m.set(typeof i === 'string' ? i : i.id, i));
      return [...m.values()];
    };
    profile.decks = union(profile.decks, other.decks) as DeckItem[];
    profile.folders = union(profile.folders, other.folders) as FolderItem[];
    profile.folderTombs = { ...(profile.folderTombs || {}), ...(other.folderTombs || {}) };
    profile.deletedDeckIds = uniqueIds([
      ...(profile.deletedDeckIds || []),
      ...(other.deletedDeckIds || []),
    ]);
    profile.deletedWordIds = uniqueIds([
      ...(profile.deletedWordIds || []),
      ...(other.deletedWordIds || []),
    ]);
    profile.owned = [...new Set([...(profile.owned || []), ...(other.owned || [])])];
  }
  profile = pruneDeletedDecks(pruneDeletedFolders(profile));
  if (profile.hk?.decks) {
    for (const [day, deckId] of Object.entries(profile.hk.decks)) {
      profile.hk.decks[Number(day)] = aliases.get(deckId) || deckId;
    }
  }
  profile.deletedWordIds = uniqueIds([
    ...(profile.deletedWordIds || []),
    ...Object.keys(tombs),
  ]);
  for (const id of profile.deletedWordIds) {
    if (!tombs[id]) tombs[id] = now();
  }
  const deletedWords = new Set(profile.deletedWordIds);
  const deletedDecks = new Set(profile.deletedDeckIds);
  const liveWords = [...words.values()]
    .map(word => {
      const canonical = aliases.get(deckOf(word));
      return canonical && canonical !== word.deck
        ? { ...word, deck: canonical }
        : word;
    })
    .filter(
      word => !deletedWords.has(word.id) && !deletedDecks.has(deckOf(word)),
    );
  const days = clone((a.log && a.log.days) || {});
  for (const [k, d] of Object.entries<any>((b.log && b.log.days) || {})) {
    const x = days[k] || {};
    const m: Record<string, any> = { ...x };
    for (const f of Object.keys(d)) {
      m[f] = typeof d[f] === 'number' ? Math.max(x[f] || 0, d[f]) : x[f] || d[f];
    }
    days[k] = m;
  }
  return {
    words: liveWords,
    profile,
    log: { days, upd: Math.max(a.log?.upd || 0, b.log?.upd || 0) },
    tombs,
  };
}

export function signature(d: any): string {
  return (
    (d.words || [])
      .map((w: any) => w.id + ':' + (w.upd || 0))
      .sort()
      .join(',') +
    '|' +
    (d.profile?.upd || 0) +
    '|' +
    (d.log?.upd || 0) +
    '|' +
    Object.keys(d.tombs || {}).length +
    '|' +
    (d.profile?.deletedDeckIds || []).slice().sort().join(',') +
    '|' +
    (d.profile?.deletedWordIds || []).slice().sort().join(',') +
    '|' +
    (d.words || [])
      .map((w: any) => w.id + ':' + (w.deck || ''))
      .sort()
      .join(',') +
    '|' +
    (d.profile?.decks || [])
      .map((deck: DeckItem) => `${deck.id}:${deck.hk || ''}`)
      .sort()
      .join(',')
  );
}

export function applyData(d: any): void {
  if (!d) return;
  const aliases = deckIdAliases(d.profile?.decks);
  S.profile = mergeProfile(d.profile);
  S.log = d.log && d.log.days ? d.log : { days: {} };
  S.tombs = { ...(d.tombs || {}) };
  S.profile.deletedWordIds = uniqueIds([
    ...(S.profile.deletedWordIds || []),
    ...Object.keys(S.tombs),
  ]);
  for (const id of S.profile.deletedWordIds) {
    if (!S.tombs[id]) S.tombs[id] = now();
  }
  const deletedWords = new Set(S.profile.deletedWordIds);
  const deletedDecks = new Set(S.profile.deletedDeckIds || []);
  S.words = new Map(
    (d.words || [])
      .filter(
        (w: any) =>
          w &&
          w.id &&
          !deletedWords.has(w.id) &&
          !deletedDecks.has(deckOf(w)),
      )
      .map((w: any) => {
        const canonical = aliases.get(deckOf(w));
        return [
          w.id,
          canonical && canonical !== w.deck ? { ...w, deck: canonical } : w,
        ];
      }),
  );
  S.profile = pruneDeletedDecks(S.profile);
  ensureDecksForWords();
  repairSpecialCollections();
}

export function applyMerged(m: any): void {
  applyData(m);
  applyTheme();
  cacheSave();
  refreshBadges();
  rerenderSoft();
}

/* ================= Decks & Folders ================= */
export const deckById = (id: string): DeckItem | undefined => S.profile.decks.find(d => d.id === id);
export const folderById = (id: string): FolderItem | undefined => S.profile.folders.find(f => f.id === id);
export const deckOf = (w: Partial<WordItem>): string => w.deck || 'Chung';
export const deckName = (id: string): string => deckById(id)?.name || id;
export const AI_INBOX_FOLDER_ID = 'folder_ai_tutor';
export const AI_INBOX_DECK_ID = 'deck_ai_tutor';
export const AI_LAST_TARGET_DECK_KEY = 'stv_ai_last_target_deck';

export interface AiTargetDeckGroup {
  label: string;
  decks: DeckItem[];
}

export function getLastAiTargetDeck(): string {
  try {
    const saved = localStorage.getItem(AI_LAST_TARGET_DECK_KEY);
    return saved === AI_INBOX_DECK_ID || (saved && deckById(saved))
      ? saved
      : AI_INBOX_DECK_ID;
  } catch {
    return AI_INBOX_DECK_ID;
  }
}

export function setLastAiTargetDeck(deckId: string): void {
  if (deckId !== AI_INBOX_DECK_ID && !deckById(deckId)) return;
  try {
    localStorage.setItem(AI_LAST_TARGET_DECK_KEY, deckId);
  } catch {
    // Keep the in-memory selection even when storage is unavailable.
  }
}

export function aiTargetDeckGroups(): AiTargetDeckGroup[] {
  const savedInboxDeck = deckById(AI_INBOX_DECK_ID);
  const inboxDeck =
    (savedInboxDeck && {
      ...savedInboxDeck,
      name: 'Sổ tay Gia sư AI',
      icon: '✨',
      folder: AI_INBOX_FOLDER_ID,
    }) ||
    ({
      id: AI_INBOX_DECK_ID,
      name: 'Sổ tay Gia sư AI',
      folder: AI_INBOX_FOLDER_ID,
      icon: '✨',
      desc: '',
      created: 0,
    } satisfies DeckItem);
  const groups: AiTargetDeckGroup[] = [
    {
      label: '🤖 Từ vựng hỏi AI',
      decks: [inboxDeck],
    },
  ];
  const inboxExtras = S.profile.decks.filter(
    deck => deck.folder === AI_INBOX_FOLDER_ID && deck.id !== AI_INBOX_DECK_ID,
  );
  if (inboxExtras.length) groups[0].decks.push(...inboxExtras);

  const remaining = S.profile.decks.filter(
    deck => deck.id !== AI_INBOX_DECK_ID && deck.folder !== AI_INBOX_FOLDER_ID,
  );
  const loose = remaining.filter(
    deck => !deck.folder || !folderById(deck.folder),
  );
  if (loose.length) groups.push({ label: 'Bộ lẻ', decks: loose });
  for (const folder of S.profile.folders) {
    if (folder.id === AI_INBOX_FOLDER_ID) continue;
    const decks = remaining.filter(deck => deck.folder === folder.id);
    if (decks.length) {
      groups.push({
        label: `${folder.icon || '📁'} ${folder.name}`,
        decks,
      });
    }
  }
  return groups;
}

export function defaultDeckId(): string {
  const sc = S.profile.settings.scope || 'all';
  if (sc.startsWith('d:') && deckById(sc.slice(2))) return sc.slice(2);
  if (sc.startsWith('f:')) {
    const d = S.profile.decks.find(x => x.folder === sc.slice(2));
    if (d) return d.id;
  }
  if (S.profile.decks[0]) return S.profile.decks[0].id;
  if (
    S.profile.sampleLoaded ||
    (S.profile.deletedDeckIds || []).length ||
    (S.profile.deletedWordIds || []).length ||
    Object.keys(S.tombs).length
  ) {
    return '';
  }
  return ensureDeck('Chung').id;
}

export function ensureDeck(id: string, name?: string): DeckItem {
  let d = deckById(id);
  if (d) return d;
  if ((S.profile.deletedDeckIds || []).includes(id)) {
    throw new Error(`Deck "${id}" has been deleted and cannot be restored implicitly.`);
  }
  d = { id, name: name || id, folder: '', icon: '📘', desc: '', created: now() };
  S.profile.decks.push(d);
  return d;
}

export function createDeck(o: { name: string; folder?: string; icon?: string; desc?: string }): DeckItem {
  const d: DeckItem = { id: rid('d'), name: o.name, folder: o.folder || '', icon: o.icon || '📘', desc: o.desc || '', created: now() };
  S.profile.decks.push(d);
  saveProfile();
  return d;
}

export function createFolder(o: { name: string; icon?: string; color?: string }): FolderItem {
  const f: FolderItem = { id: rid('f'), name: o.name, icon: o.icon || '📁', color: o.color || '', created: now() };
  S.profile.folders.push(f);
  saveProfile();
  return f;
}

export function ensureAiInboxDeck(): DeckItem {
  const profile = S.profile;
  profile.deletedDeckIds = uniqueIds(profile.deletedDeckIds).filter(
    id => id !== AI_INBOX_DECK_ID,
  );
  profile.folderTombs = profile.folderTombs || {};
  delete profile.folderTombs[AI_INBOX_FOLDER_ID];

  const folder =
    profile.folders.find(item => item.id === AI_INBOX_FOLDER_ID) ||
    ({
      id: AI_INBOX_FOLDER_ID,
      name: 'Từ vựng hỏi AI',
      icon: '🤖',
      created: now(),
    } satisfies FolderItem);
  folder.name = 'Từ vựng hỏi AI';
  folder.icon = '🤖';
  profile.folders = [
    folder,
    ...profile.folders.filter(item => item.id !== AI_INBOX_FOLDER_ID),
  ];

  const deck =
    profile.decks.find(item => item.id === AI_INBOX_DECK_ID) ||
    ({
      id: AI_INBOX_DECK_ID,
      name: 'Sổ tay Gia sư AI',
      folder: AI_INBOX_FOLDER_ID,
      icon: '✨',
      desc: 'Từ và cụm từ đã lưu từ Gia sư AI.',
      created: now(),
    } satisfies DeckItem);
  deck.name = 'Sổ tay Gia sư AI';
  deck.folder = AI_INBOX_FOLDER_ID;
  deck.icon = '✨';
  profile.decks = [
    ...profile.decks.filter(item => item.id !== AI_INBOX_DECK_ID),
    deck,
  ];

  saveProfile();
  return deck;
}

export function deleteFolderTree(folderId: string): Set<string> {
  const p = S.profile;
  const ids = new Set([folderId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of p.folders) {
      const parent = f.parentId || f.parent || f.parentFolder || '';
      if (parent && ids.has(parent) && !ids.has(f.id)) {
        ids.add(f.id);
        changed = true;
      }
    }
  }
  p.folderTombs = p.folderTombs || {};
  const stamp = now();
  ids.forEach(id => {
    p.folderTombs[id] = Math.max(p.folderTombs[id] || 0, stamp);
  });
  p.folders = p.folders.filter(f => !ids.has(f.id));
  p.decks = p.decks.map(d => (ids.has(d.folder) ? { ...d, folder: '' } : d));
  if (p.settings?.scope && ids.has(p.settings.scope.slice(2))) p.settings.scope = 'all';
  return ids;
}

export function ensureDecksForWords(): void {
  let added = false;
  const deletedDecks = new Set(S.profile.deletedDeckIds || []);
  const hasDeletedHistory =
    S.profile.sampleLoaded ||
    deletedDecks.size > 0 ||
    (S.profile.deletedWordIds || []).length > 0 ||
    Object.keys(S.tombs).length > 0;
  for (const w of S.words.values()) {
    if (!w.deck && hasDeletedHistory) continue;
    if (deletedDecks.has(deckOf(w))) continue;
    if (!deckById(deckOf(w))) {
      ensureDeck(deckOf(w));
      added = true;
    }
  }
  if (added) saveProfile();
}

export function repairSpecialCollections(): void {
  let ch = false;
  const p = S.profile;
  const tombs = p.folderTombs || {};
  const gDecks = p.decks.filter(d => d.kind === 'grammar' || [...S.words.values()].some(w => w.deck === d.id && ['grammar', 'gcard'].includes(w.type || 'word')));
  let gFolder = p.folders.find(f => f.kind === 'grammar' || f.name === 'Ngữ pháp');
  if (!gFolder && !tombs.f_grammar && gDecks.some(d => !d.folder)) {
    gFolder = { id: 'f_grammar', name: 'Ngữ pháp', icon: '🧩', color: '', created: 0, kind: 'grammar' };
    p.folders.push(gFolder);
    ch = true;
  }
  gDecks.forEach(d => {
    if (gFolder && !d.folder && !tombs[gFolder.id]) {
      d.folder = gFolder.id;
      ch = true;
    }
    if (!d.kind) {
      d.kind = 'grammar';
      ch = true;
    }
  });
  for (const d of p.decks) {
    if (d.folder && !folderById(d.folder)) {
      d.folder = '';
      ch = true;
    }
  }
  if (ch) saveProfile();
}

export function scopeDeckIds(scope = S.profile.settings.scope): Set<string> | null {
  if (!scope || scope === 'all') return null;
  const k = scope[0];
  const v = scope.slice(2);
  if (k === 'd') return new Set([v]);
  if (k === 'f') return new Set(S.profile.decks.filter(d => d.folder === v).map(d => d.id));
  if (k === 'm') return new Set(v.split(',').filter(Boolean));
  return null;
}

export function scopeLabel(scope = S.profile.settings.scope): string {
  if (!scope || scope === 'all') return 'Tất cả bộ';
  const k = scope[0];
  const v = scope.slice(2);
  if (k === 'd') {
    const d = deckById(v);
    return d ? `${d.icon || '📘'} ${d.name}` : 'Bộ đã xoá';
  }
  if (k === 'f') {
    const f = folderById(v);
    return f ? `📁 ${f.name}` : 'Folder đã xoá';
  }
  return v.split(',').length + ' bộ đã chọn';
}

export function deckOptions(sel: string, withNew = true): string {
  const p = S.profile;
  const opt = (d: DeckItem) => `<option value="${esc(d.id)}" ${d.id === sel ? 'selected' : ''}>${esc(d.icon || '📘')} ${esc(d.name)}</option>`;
  let h = p.decks.filter(d => !d.folder || !folderById(d.folder)).map(opt).join('');
  for (const f of p.folders) {
    const ds = p.decks.filter(d => d.folder === f.id);
    if (ds.length) h += `<optgroup label="📁 ${esc(f.name)}">${ds.map(opt).join('')}</optgroup>`;
  }
  if (withNew) h += '<option value="__new">＋ Bộ mới…</option>';
  return h;
}

export function scopeOptions(sel = S.profile.settings.scope): string {
  const p = S.profile;
  const o = (v: string, l: string) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(l)}</option>`;
  let h = o('all', 'Tất cả bộ');
  if (sel && sel.startsWith('m:')) h += o(sel, scopeLabel(sel));
  for (const f of p.folders) {
    h +=
      `<optgroup label="📁 ${esc(f.name)}">` +
      o('f:' + f.id, 'Cả folder ' + f.name) +
      p.decks
        .filter(d => d.folder === f.id)
        .map(d => o('d:' + d.id, '   ' + (d.icon || '📘') + ' ' + d.name))
        .join('') +
      '</optgroup>';
  }
  const loose = p.decks.filter(d => !d.folder || !folderById(d.folder));
  if (loose.length) h += `<optgroup label="Bộ lẻ">${loose.map(d => o('d:' + d.id, (d.icon || '📘') + ' ' + d.name)).join('')}</optgroup>`;
  return h;
}

export function setScope(sc: string): void {
  S.profile.settings.scope = sc;
  saveProfile();
}

/* ================= Persistence Mutations ================= */
export function persistWord(w: WordItem): void {
  w.upd = now();
  S.words.set(w.id, w);
  cacheSaveSoon();
  refreshBadges();
  emitStore();
  Sync.soon();
}

export function deleteWord(id: string): void {
  S.words.delete(id);
  const stamp = now();
  S.tombs[id] = stamp;
  S.profile.deletedWordIds = uniqueIds([
    ...(S.profile.deletedWordIds || []),
    id,
  ]);
  S.profile.upd = stamp;
  saveProfile();
}

export function deleteDecks(
  ids: Iterable<string>,
  deleteContents = false,
): { decks: number; words: number } {
  const deckIds = new Set([...ids].filter(Boolean));
  if (!deckIds.size) return { decks: 0, words: 0 };

  const stamp = now();
  let deletedWords = 0;
  if (deleteContents) {
    for (const [wordId, word] of S.words) {
      if (!deckIds.has(deckOf(word))) continue;
      S.words.delete(wordId);
      S.tombs[wordId] = stamp;
      deletedWords++;
    }
    S.profile.deletedWordIds = uniqueIds([
      ...(S.profile.deletedWordIds || []),
      ...Object.keys(S.tombs),
    ]);
  }

  const before = S.profile.decks.length;
  S.profile.deletedDeckIds = uniqueIds([
    ...(S.profile.deletedDeckIds || []),
    ...deckIds,
  ]);
  S.profile.decks = uniqueDecks(S.profile.decks).filter(
    deck => !deckIds.has(deck.id),
  );
  const removed = new Set(S.profile.deletedDeckIds);
  const scope = S.profile.settings.scope || '';
  if (scope.startsWith('d:') && removed.has(scope.slice(2))) {
    S.profile.settings.scope = 'all';
  } else if (scope.startsWith('m:')) {
    const remaining = scope
      .slice(2)
      .split(',')
      .filter(id => id && !removed.has(id));
    S.profile.settings.scope = remaining.length
      ? `m:${remaining.join(',')}`
      : 'all';
  }
  deckIds.forEach(id => DK.sel.delete(id));
  if (DK.open && deckIds.has(DK.open)) DK.open = null;
  S.profile.upd = stamp;
  saveProfile();
  return { decks: before - S.profile.decks.length, words: deletedWords };
}

const flushProfile = debounce(() => {
  cacheSave();
  refreshBadges();
}, 900);

export function saveProfile(): void {
  S.profile.upd = now();
  refreshBadges();
  emitStore();
  flushProfile();
  Sync.soon();
}

const flushLog = debounce(() => {
  const keys = Object.keys(S.log.days).sort();
  if (keys.length > 420) keys.slice(0, keys.length - 420).forEach(k => delete S.log.days[k]);
  cacheSave();
}, 1500);

export function saveLog(): void {
  S.log.upd = now();
  emitStore();
  flushLog();
  Sync.soon();
}

export function today(): DayLog {
  const k = dayKey();
  return S.log.days[k] || (S.log.days[k] = { r: 0, c: 0, n: 0, g: 0, $: 0, a: 0 });
}

export function touchDay(): void {
  const k = dayKey();
  const p = S.profile;
  if (p.lastDay === k) return;
  if (p.lastDay) {
    const gap = daysBetween(p.lastDay, k);
    if (gap === 1) p.streak++;
    else if (gap > 1 && p.freezes >= gap - 1) {
      p.freezes -= gap - 1;
      p.streak++;
      toast('Đã dùng ' + (gap - 1) + ' lá chắn để giữ chuỗi 🔥');
    } else p.streak = 1;
  } else p.streak = 1;
  p.lastDay = k;
  saveProfile();
}

export function currentStreak(): number {
  const p = S.profile;
  if (!p.lastDay) return 0;
  const gap = daysBetween(p.lastDay, dayKey());
  if (gap <= 1) return p.streak;
  return p.freezes >= gap - 1 ? p.streak : 0;
}

export function addCoins(n: number, msg?: string): void {
  if (!n) return;
  S.profile.coins += n;
  S.profile.earned = (S.profile.earned || 0) + n;
  const d = today();
  d.$ = (d.$ || 0) + n;
  saveLog();
  saveProfile();
  if (msg) toast(msg, 'coin');
}

export function addLog(field: keyof DayLog, n = 1): void {
  const d = today();
  (d as any)[field] = ((d as any)[field] || 0) + n;
  touchDay();
  saveLog();
  if ((field === 'r' || field === 'g') && !d.goal && (d.r || 0) + (d.g || 0) >= S.profile.settings.goal) {
    d.goal = 1;
    addCoins(20, 'Hoàn thành mục tiêu ngày! +20 $');
    celebrate();
  }
}

/* ================= Derived Counts ================= */
export function wordsInDeck(scope = S.profile.settings.scope, includeSuspended = false): WordItem[] {
  const ids = scopeDeckIds(scope);
  let ws = [...S.words.values()];
  if (ids) ws = ws.filter(w => ids.has(deckOf(w)));
  return includeSuspended ? ws : ws.filter(w => !w.suspended);
}

export const buriedToday = (w: WordItem): boolean => w.bury === dayKey();

export function isDue(w: WordItem, t = now()): boolean {
  const s = w.srs;
  if (!s || !s.state || w.suspended || buriedToday(w)) return false;
  if (s.state === 2) return s.due <= endOfToday();
  return s.due <= t + 20 * MIN;
}

export const newToday = (): number => S.log.days[dayKey()]?.n || 0;
export const newLeft = (): number => Math.max(0, S.profile.settings.newPerDay - newToday());

export function stateOf(w: WordItem): 'new' | 'learn' | 'young' | 'mature' | 'leech' {
  const s = w.srs || ({} as any);
  if (s.leech) return 'leech';
  if (!s.state) return 'new';
  if (s.state !== 2) return 'learn';
  return s.s >= 21 ? 'mature' : 'young';
}

export function counts(list = wordsInDeck()) {
  const c = { due: 0, learn: 0, nw: 0, mature: 0, young: 0, leech: 0, total: list.length, newAvail: 0 };
  for (const w of list) {
    const s = w.srs || ({} as any);
    if (!s.state) {
      if (!buriedToday(w)) c.nw++;
    } else if (s.state === 2) {
      if (s.s >= 21) c.mature++;
      else c.young++;
    } else c.learn++;
    if (s.state === 2 && isDue(w)) c.due++;
    if (s.leech) c.leech++;
  }
  c.newAvail = Math.min(c.nw, newLeft());
  return c;
}

export function deckStats(scope: string) {
  const ws = wordsInDeck(scope);
  const c = counts(ws);
  const todo = c.due + c.learn + Math.min(c.nw, newLeft());
  return { total: ws.length, mature: c.mature, notYet: ws.length - c.mature, pct: ws.length ? Math.round((c.mature / ws.length) * 100) : 0, todo, due: c.due, nw: c.nw };
}

export function recordMasterySnapshot(): void {
  const all = wordsInDeck('all');
  const c = counts(all);
  const k = dayKey();
  const p = S.profile;
  p.masteryHistory = p.masteryHistory || {};
  const v = {
    m: c.mature,
    total: c.total,
    pct: c.total ? Math.round((c.mature / c.total) * 100) : 0,
    r: S.log.days[k]?.r || 0,
    g: S.log.days[k]?.g || 0,
    c: S.log.days[k]?.c || 0,
  };
  const old = p.masteryHistory[k];
  if (!old || JSON.stringify(old) !== JSON.stringify(v)) {
    p.masteryHistory[k] = v;
    saveProfile();
  }
}

export function readiness(list = wordsInDeck()): { pct: number; n: number } {
  const learned = list.filter(w => w.srs && w.srs.state);
  if (!learned.length) return { pct: 0, n: list.length };
  const t = now();
  const avg = learned.reduce((a, w) => a + (FSRS.retr(w.srs, t) || 0), 0) / learned.length;
  return { pct: Math.round(avg * 100), n: learned.length };
}

export function refreshBadges(): void {
  const c = counts(wordsInDeck('all'));
  const n = c.due + c.learn + c.newAvail;
  $$('#badge-due, .badge-due').forEach(b => {
    (b as HTMLElement).hidden = !n;
    b.textContent = String(n);
  });
  const bi = $('#badge-inbox');
  if (bi) {
    const ni = S.profile.inbox.length;
    (bi as HTMLElement).hidden = !ni;
    bi.textContent = String(ni);
  }
  const st = $('#nav-streak');
  if (st) st.textContent = '🔥 ' + currentStreak();
  const co = $('#nav-coins');
  if (co) co.textContent = S.profile.coins + ' $';
  $$('.mw-streak').forEach(e => (e.textContent = '🔥 ' + currentStreak()));
  $$('.mw-coins').forEach(e => (e.textContent = S.profile.coins + ' $'));
}

/* ================= Theme & Notifications ================= */
const systemThemeMedia = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

export function effectiveTheme(): 'light' | 'dark' {
  const mode = S.profile.settings.themeMode;
  return mode === 'auto' ? (systemThemeMedia?.matches ? 'dark' : 'light') : mode === 'dark' ? 'dark' : 'light';
}

interface ThemePaletteTokens {
  accent: string;
  accent2: string;
  ink: string;
  soft: string;
}

const THEME_PALETTES: Record<'light' | 'dark', Record<string, ThemePaletteTokens>> = {
  light: {
    leaf: { accent: '#4caf00', accent2: '#287d00', ink: '#102400', soft: 'rgba(76, 175, 0, 0.13)' },
    ocean: { accent: '#168dcc', accent2: '#086596', ink: '#ffffff', soft: 'rgba(22, 141, 204, 0.13)' },
    sunset: { accent: '#d96b20', accent2: '#a9470b', ink: '#2b1000', soft: 'rgba(217, 107, 32, 0.13)' },
    grape: { accent: '#8054c7', accent2: '#5d319d', ink: '#ffffff', soft: 'rgba(128, 84, 199, 0.13)' },
    sakura: { accent: '#db4f8c', accent2: '#ae285f', ink: '#ffffff', soft: 'rgba(219, 79, 140, 0.13)' },
  },
  dark: {
    leaf: { accent: '#58cc02', accent2: '#89e219', ink: '#0a1a00', soft: 'rgba(88, 204, 2, 0.14)' },
    ocean: { accent: '#38bdf8', accent2: '#7dd3fc', ink: '#00131f', soft: 'rgba(56, 189, 248, 0.14)' },
    sunset: { accent: '#ff8a3d', accent2: '#ffb27a', ink: '#2a1000', soft: 'rgba(255, 138, 61, 0.15)' },
    grape: { accent: '#b07cff', accent2: '#cfaeff', ink: '#17052f', soft: 'rgba(176, 124, 255, 0.16)' },
    sakura: { accent: '#e34d8c', accent2: '#ff8fbe', ink: '#ffffff', soft: 'rgba(227, 77, 140, 0.15)' },
  },
};

export function applyTheme(): void {
  if (typeof document === 'undefined') return;
  const st = S.profile.settings;
  const custom = /^#[0-9a-f]{6}$/i.test(st.customAccent || '') ? st.customAccent : '';
  const accentName = S.profile.accentTheme || 'leaf';
  const theme = effectiveTheme();
  const modeAttr = st.themeMode === 'auto' ? 'auto' : theme;

  const root = document.documentElement;
  const body = document.body;
  root.dataset.accent = accentName;
  root.dataset.theme = theme;
  root.dataset.themeMode = modeAttr;
  body.dataset.accent = accentName;
  body.dataset.theme = theme;
  body.dataset.themeMode = modeAttr;

  body.style.removeProperty('--accent');
  body.style.removeProperty('--accent-2');
  body.style.removeProperty('--accent-ink');
  body.style.removeProperty('--accent-soft');

  if (custom) {
    const n = parseInt(custom.slice(1), 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    const ink = 0.299 * r + 0.587 * g + 0.114 * b > 160 ? '#17202a' : '#ffffff';
    root.style.setProperty('--accent', custom);
    root.style.setProperty('--accent-2', custom);
    root.style.setProperty('--accent-ink', ink);
    root.style.setProperty('--accent-soft', `rgba(${r},${g},${b},.14)`);
  } else {
    const pal = THEME_PALETTES[theme][accentName] || THEME_PALETTES[theme].leaf;
    root.style.setProperty('--accent', pal.accent);
    root.style.setProperty('--accent-2', pal.accent2);
    root.style.setProperty('--accent-ink', pal.ink);
    root.style.setProperty('--accent-soft', pal.soft);
  }

  const m = $('#theme-toggle');
  if (m) {
    const dark = theme === 'dark';
    const ic = m.querySelector('.theme-icon');
    const lb = m.querySelector('strong');
    if (ic) ic.textContent = st.themeMode === 'auto' ? '◐' : dark ? '☀' : '☾';
    if (lb) lb.textContent = st.themeMode === 'auto' ? 'Giao diện tự động' : dark ? 'Giao diện sáng' : 'Giao diện tối';
  }
}

if (systemThemeMedia) {
  const onSystemThemeChange = () => {
    if (S.profile?.settings?.themeMode === 'auto') applyTheme();
  };
  if (systemThemeMedia.addEventListener) systemThemeMedia.addEventListener('change', onSystemThemeChange);
  else (systemThemeMedia as any).addListener?.(onSystemThemeChange);
}

let reminderTimer: ReturnType<typeof setTimeout> | null = null;
export function notificationStatus(): string {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'Thiết bị/trình duyệt này không hỗ trợ Notification.';
  const labels: Record<string, string> = {
    granted: 'Đã cho phép thông báo.',
    denied: 'Thông báo đang bị chặn trong cài đặt trình duyệt.',
    default: 'Chưa cấp quyền thông báo.',
  };
  return labels[Notification.permission] || labels.default;
}

export function reminderCounts(t = now()) {
  const list = wordsInDeck();
  const due = list.filter(w => isDue(w, t)).length;
  const lead = clamp(+(S.profile.settings.notificationLeadDays || 0), 0, 7);
  const horizon = endOfToday() + lead * DAY;
  const upcoming = list.filter(w => {
    const d = w.srs?.due;
    return !w.suspended && !buriedToday(w) && d > endOfToday() && d <= horizon;
  }).length;
  return { due, upcoming, total: due + upcoming };
}

export function reminderText(): string {
  const c = reminderCounts();
  if (c.due) return `Bạn có ${c.due} thẻ đến hạn hôm nay. Mở Sổ từ vựng để ôn tập nhé!`;
  if (c.upcoming) return `Có ${c.upcoming} thẻ sắp đến hạn trong vài ngày tới. Ôn trước một chút để giữ nhịp học nhé!`;
  return 'Hôm nay chưa có thẻ SRS đến hạn. Bạn có thể học thêm từ mới hoặc ôn tự do.';
}

export async function showStudyReminder(): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') return false;
  const body = reminderText();
  try {
    const reg = await navigator.serviceWorker?.ready;
    if (reg?.showNotification) await reg.showNotification('Đến giờ ôn từ vựng', { body, tag: 'sotuvung-daily-reminder', data: { url: './#study' } });
    else new Notification('Đến giờ ôn từ vựng', { body, tag: 'sotuvung-daily-reminder' });
    return true;
  } catch {
    try {
      new Notification('Đến giờ ôn từ vựng', { body });
      return true;
    } catch {
      return false;
    }
  }
}

export async function requestNotificationPermission(test = false): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    toast('Trình duyệt không hỗ trợ Notification.', 'err');
    return;
  }
  try {
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      toast('Đã cho phép thông báo học tập.', 'ok');
      if (test) await showStudyReminder();
    } else toast('Chưa được cấp quyền thông báo. Bạn có thể bật lại trong cài đặt trình duyệt.', 'err');
    scheduleStudyReminder();
    rerenderSoft();
  } catch {
    toast('Không thể xin quyền thông báo trên thiết bị này.', 'err');
  }
}

export function scheduleStudyReminder(): void {
  if (reminderTimer) clearTimeout(reminderTimer);
  reminderTimer = null;
  const st = S.profile?.settings;
  if (!st?.notificationsEnabled || typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') return;
  const [hh, mm] = String(st.notificationTime || '19:00').split(':').map(Number);
  const target = new Date();
  target.setHours(Number.isFinite(hh) ? hh : 19, Number.isFinite(mm) ? mm : 0, 0, 0);
  if (target <= new Date()) target.setDate(target.getDate() + 1);
  const delay = Math.max(1000, target.getTime() - now());
  reminderTimer = setTimeout(async () => {
    const todayKey = dayKey();
    if (S.profile.settings.notificationLastDay !== todayKey) {
      const shown = await showStudyReminder();
      if (shown) {
        S.profile.settings.notificationLastDay = todayKey;
        saveProfile();
      }
    }
    scheduleStudyReminder();
  }, Math.min(delay, 2147483647));
}

export async function checkStudyReminderOnReturn(): Promise<void> {
  if (typeof document === 'undefined' || document.visibilityState !== 'visible') return;
  const st = S.profile?.settings;
  if (st?.notificationsEnabled && 'Notification' in window && Notification.permission === 'granted') {
    const [hh, mm] = String(st.notificationTime || '19:00').split(':').map(Number);
    const target = new Date();
    target.setHours(Number.isFinite(hh) ? hh : 19, Number.isFinite(mm) ? mm : 0, 0, 0);
    const todayKey = dayKey();
    if (now() >= target.getTime() && st.notificationLastDay !== todayKey) {
      const shown = await showStudyReminder();
      if (shown) {
        st.notificationLastDay = todayKey;
        saveProfile();
      }
    }
  }
  scheduleStudyReminder();
}

/* ================= Word Model ================= */
export const S_ = (v: unknown): string => String(v ?? '').trim();
const objs = <T>(v: unknown, f: (x: any) => T | null): T[] => (Array.isArray(v) ? v : []).map(x => (x && typeof x === 'object' ? f(x) : null)).filter(Boolean) as T[];

export function parseColl(s: unknown) {
  const str = String(s || '').trim();
  const m = str.match(/^(.*?)\s*\(([^()]*)\)\s*$/);
  return m ? { en: m[1].trim(), vi: m[2].trim() } : { en: str, vi: '' };
}

export function parseFam(s: unknown) {
  const str = String(s || '').trim().replace(/^[-•]\s*/, '');
  const m = str.match(/^(.+?)\s*\(([^)]+)\)\s*[:\-–]?\s*(.*)$/);
  return m ? { w: m[1].trim(), pos: m[2].trim(), vi: m[3].trim() } : { w: str, pos: '', vi: '' };
}

export function makeWord(o: any, deck?: string): WordItem {
  const type: ItemType = ITEM_TYPES[o.type as ItemType] ? o.type : 'word';
  return {
    id: rid('w'),
    type,
    v: o.v || 0,
    word: S_(o.word),
    pos: o.pos || '',
    ipa: o.ipa || '',
    ipa_us: o.ipa_us || '',
    syll: o.syll || '',
    cefr: o.cefr || '',
    register: o.register || '',
    freq: o.freq || '',
    def_en: o.def_en || '',
    core: o.core || '',
    vi: o.vi || '',
    suggest: arr(o.suggest).slice(0, 5),
    example: o.example || '',
    example_vi: o.example_vi || '',
    senses: objs(o.senses, x => (x.def_en || x.vi ? { vi: S_(x.vi), def_en: S_(x.def_en), example: S_(x.example), example_vi: S_(x.example_vi) } : null)),
    synonyms: Array.isArray(o.synonyms) ? arr(o.synonyms) : String(o.synonyms || '').split('=').map(s => s.trim()).filter(Boolean),
    antonyms: arr(o.antonyms),
    related: arr(o.related).slice(0, 10),
    synonym_sentences: arr(o.synonym_sentences),
    collocations: (o.collocations || [])
      .map((c: any) => (typeof c === 'string' ? parseColl(c) : { en: S_(c.en), vi: S_(c.vi), pat: S_(c.pat), diff: !!c.diff, note: S_(c.note) }))
      .filter((c: any) => c.en),
    family: (o.family || [])
      .map((f: any) => (typeof f === 'string' ? parseFam(f) : { w: S_(f.w), pos: S_(f.pos), vi: S_(f.vi), example: S_(f.example) }))
      .filter((f: any) => f.w),
    grammar: (o.grammar || [])
      .map((g: any) => ({ pattern: S_(g.pattern), vi: S_(g.vi), example: S_(g.example) }))
      .filter((g: any) => g.pattern),
    mistakes: objs(o.mistakes, x => (x.wrong || x.right ? { wrong: S_(x.wrong), right: S_(x.right), why: S_(x.why) } : null)),
    func: o.func || '',
    structure: o.structure || '',
    variations: arr(o.variations),
    examples: objs(o.examples, x => (x.en ? { en: S_(x.en), vi: S_(x.vi) } : null)),
    gkind: o.gkind || '',
    explain: o.explain || '',
    topic: o.topic || '',
    form: objs(o.form, x => (x.formula ? { label: S_(x.label), formula: S_(x.formula) } : null)),
    uses: objs(o.uses, x => (x.when || x.example ? { when: S_(x.when), example: S_(x.example), example_vi: S_(x.example_vi) } : null)),
    signals: arr(o.signals),
    contrast: objs(o.contrast, x => (x.vs ? { vs: S_(x.vs), diff: S_(x.diff), a: S_(x.a), b: S_(x.b) } : null)),
    exercises: objs(o.exercises, x =>
      x.q && x.answer ? { kind: S_(x.kind) || 'cloze', q: S_(x.q), options: arr(x.options), answer: S_(x.answer), accept: arr(x.accept), explain: S_(x.explain) } : null,
    ),
    grammarHtml: o.grammarHtml || '',
    mnemonic: o.mnemonic || (o.memory && o.memory.sound) || '',
    emoji: o.emoji || '',
    image: o.image || '',
    context: o.context || '',
    memory: {
      sound: (o.memory && o.memory.sound) || o.mnemonic || '',
      story: (o.memory && o.memory.story) || '',
      roots: (o.memory && o.memory.roots) || o.roots || '',
      confuse: (o.memory && o.memory.confuse) || '',
    },
    note: o.note || '',
    mysentence: o.mysentence || '',
    enc: 0,
    asp: {},
    deck: deck || defaultDeckId(),
    starred: false,
    created: now(),
    srs: FSRS.blank(),
  };
}

export function findByWord(word: string, deck?: string): WordItem | null {
  const n = norm(word);
  for (const w of S.words.values()) {
    if (norm(w.word) === n && (!deck || (w.deck || 'Chung') === deck)) return w;
  }
  return null;
}

export function loadSample(): void {
  const deletedDecks = new Set(S.profile.deletedDeckIds || []);
  const hasPriorData =
    S.words.size > 0 ||
    S.profile.sampleLoaded ||
    (S.profile.deletedDeckIds || []).length > 0 ||
    (S.profile.deletedWordIds || []).length > 0 ||
    Object.keys(S.tombs).length > 0 ||
    S.profile.decks.some(deck => deck.id !== 'Chung');
  if (
    hasPriorData ||
    deletedDecks.has(SAMPLE_DECK) ||
    deletedDecks.has(SAMPLE_DECK2)
  ) {
    toast('Không nạp lại bộ mẫu vì sổ này đã có dữ liệu hoặc đã ghi nhận thao tác xoá.', 'err');
    return;
  }

  const sd = ensureDeck(SAMPLE_DECK);
  sd.icon = '🏠';
  sd.desc = sd.desc || 'Các phòng và khu vực trong nhà';
  let n = 0;
  for (const o of SAMPLE_WORDS) {
    if (findByWord(o.word || '', SAMPLE_DECK)) continue;
    const w = makeWord(o, SAMPLE_DECK);
    w.created = now() + n;
    persistWord(w);
    n++;
  }
  const sd2 = ensureDeck(SAMPLE_DECK2);
  sd2.icon = '🧩';
  sd2.desc = sd2.desc || 'Ví dụ thẻ ngữ pháp và cụm từ';
  for (const o of SAMPLE_EXTRA) {
    if (findByWord(o.word || '', SAMPLE_DECK2)) continue;
    const w = makeWord(o, SAMPLE_DECK2);
    w.created = now() + n;
    persistWord(w);
    n++;
  }
  S.profile.sampleLoaded = true;
  saveProfile();
  addLog('a', n);
  toast('Đã thêm ' + n + ' từ mẫu. Bắt đầu ôn tập thôi!', 'ok');
  render();
}

const FALLBACK_VI_BY_POS: Record<PosGroup, string[]> = {
  n: ['bản báo cáo tài chính', 'lịch trình làm việc', 'hợp đồng cung ứng', 'thiết bị văn phòng', 'cuộc họp giao ban', 'tài liệu hướng dẫn'],
  v: ['xác nhận lại', 'trì hoãn tạm thời', 'chuyển giao dữ liệu', 'hoàn tất thủ tục', 'kiểm tra kỹ lưỡng', 'đề xuất phương án'],
  adj: ['đáng tin cậy', 'thuận tiện hơn', 'mang tính tạm thời', 'rõ ràng và chi tiết', 'cấp thiết ngay lập tức', 'phù hợp với yêu cầu'],
  adv: ['một cách nhanh chóng', 'gần như hoàn toàn', 'ngay lập tức', 'một cách cẩn thận', 'thường xuyên hơn', 'tương đối chính xác'],
  prep: ['liên quan đến', 'thay thế cho', 'dựa trên cơ sở', 'trước thời hạn', 'phù hợp với', 'ngoài phạm vi'],
  conj: ['tuy nhiên', 'mặc dù vậy', 'do đó', 'trong khi đó', 'bên cạnh đó', 'miễn là'],
  phr: ['đưa ra quyết định', 'chú trọng thực hiện', 'chịu trách nhiệm chính', 'phù hợp với quy định', 'giữ liên lạc thường xuyên', 'hoàn thành đúng hạn'],
  '': ['kế hoạch dự phòng', 'quy trình xác nhận', 'thông báo chính thức', 'hiệu quả làm việc', 'giải pháp thay thế', 'tiêu chuẩn chất lượng'],
};

const FALLBACK_EN_BY_POS: Record<PosGroup, string[]> = {
  n: ['schedule', 'contract', 'invoice', 'facility', 'equipment', 'department'],
  v: ['confirm', 'postpone', 'submit', 'evaluate', 'allocate', 'revise'],
  adj: ['reliable', 'efficient', 'temporary', 'mandatory', 'compatible', 'accessible'],
  adv: ['promptly', 'gradually', 'approximately', 'consistently', 'currently', 'effectively'],
  prep: ['regarding', 'throughout', 'despite', 'following', 'concerning', 'pursuant to'],
  conj: ['although', 'whereas', 'therefore', 'moreover', 'nevertheless', 'unless'],
  phr: ['carry out', 'comply with', 'look forward to', 'take advantage of', 'in charge of', 'on behalf of'],
  '': ['schedule', 'notebook', 'confirm', 'efficient', 'bridge', 'lantern'],
};

export function distractors(w: WordItem, n = 3, field: 'vi' | 'word' = 'vi', pool?: WordItem[]): string[] {
  const wantLex = isLexical(w);
  const targetPos = posGroup(w.pos || (w.type === 'phrase' ? 'phr' : ''));
  const src = (pool || [...S.words.values()]).filter(x => x.id !== w.id && isLexical(x) === wantLex && (field === 'vi' ? x.vi : x.word));
  const samePos = targetPos ? src.filter(x => posGroup(x.pos || (x.type === 'phrase' ? 'phr' : '')) === targetPos) : src;
  const otherPos = targetPos ? src.filter(x => posGroup(x.pos || (x.type === 'phrase' ? 'phr' : '')) !== targetPos) : [];

  const orderPool = (list: WordItem[]) => {
    const sameDeck = list.filter(x => x.deck === w.deck);
    const restDeck = list.filter(x => x.deck !== w.deck);
    return [...pick(sameDeck, sameDeck.length), ...pick(restDeck, restDeck.length)];
  };

  const out: string[] = [];
  const val = (x: WordItem) => (field === 'vi' ? String(x.vi).split(';')[0].trim() : x.word);
  const target = val(w);
  const pushIfValid = (v: string) => {
    if (v && norm(v) !== norm(target) && !out.some(o => norm(o) === norm(v))) {
      out.push(v);
    }
  };

  for (const x of orderPool(samePos)) {
    pushIfValid(val(x));
    if (out.length >= n) break;
  }

  const posFallbacks = field === 'vi' ? FALLBACK_VI_BY_POS[targetPos] : FALLBACK_EN_BY_POS[targetPos];
  for (const fb of pick(posFallbacks, posFallbacks.length)) {
    if (out.length >= n) break;
    pushIfValid(fb);
  }

  if (out.length < n) {
    for (const x of orderPool(otherPos)) {
      pushIfValid(val(x));
      if (out.length >= n) break;
    }
  }
  return out;
}

/* ================= Toast, Modals, Confetti ================= */
export function toast(msg: string, kind = ''): void {
  const box = $('#toasts');
  if (!box) return;
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.remove(), kind === 'err' ? 5200 : 3200);
}

export function openModal(html: string, { cls = '', onClose }: { cls?: string; onClose?: () => void } = {}): HTMLElement {
  closeModal();
  const back = document.createElement('div');
  back.className = 'modal-back';
  back.innerHTML = `<div class="modal ${cls}" role="dialog" aria-modal="true">${html}</div>`;
  back.addEventListener('mousedown', e => {
    if (e.target === back) closeModal();
  });
  (back as any)._onClose = onClose;
  $('#modal-root')?.appendChild(back);
  const f = (back.querySelector('[autofocus]') || back.querySelector('.modal')) as HTMLElement | null;
  if (f) {
    f.setAttribute('tabindex', f.getAttribute('tabindex') || '-1');
    f.focus();
  }
  return back.querySelector('.modal') as HTMLElement;
}

export function closeModal(): void {
  const b = $('.modal-back') as (HTMLElement & { _onClose?: (() => void) | null }) | null;
  if (b) {
    const cb = b._onClose;
    b._onClose = null;
    b.remove();
    if (cb) cb();
  }
}

export function confirmBox(text: string, okLabel = 'Đồng ý', danger = true): Promise<boolean> {
  return new Promise(res => {
    const m = openModal(
      `<div class="modal-head"><h3>Xác nhận</h3></div><p>${esc(text)}</p><div class="row" style="justify-content:flex-end"><button class="btn ghost" data-x="0">Huỷ</button><button class="btn ${danger ? 'danger' : 'primary'}" data-x="1" autofocus>${esc(okLabel)}</button></div>`,
      { cls: 'sm', onClose: () => res(false) },
    );
    m.addEventListener('click', e => {
      const b = (e.target as Element).closest<HTMLElement>('[data-x]');
      if (!b) return;
      const v = b.dataset.x === '1';
      const back = $('.modal-back') as any;
      if (back) {
        back._onClose = null;
        back.remove();
      }
      res(v);
    });
  });
}

export function promptBox(title: string, placeholder = '', value = ''): Promise<string | null> {
  return new Promise(res => {
    const m = openModal(
      `<div class="modal-head"><h3>${esc(title)}</h3></div><form class="stack" id="pb"><input type="text" id="pb-in" value="${esc(value)}" placeholder="${esc(placeholder)}" autofocus><div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-x>Huỷ</button><button class="btn primary">OK</button></div></form>`,
      { cls: 'sm', onClose: () => res(null) },
    );
    const inp = $<HTMLInputElement>('#pb-in', m);
    inp?.focus();
    m.addEventListener('click', e => {
      if ((e.target as Element).closest('[data-x]')) closeModal();
    });
    $('#pb', m)?.addEventListener('submit', e => {
      e.preventDefault();
      const v = ($<HTMLInputElement>('#pb-in', m)?.value || '').trim();
      const b = $('.modal-back') as any;
      if (b) {
        b._onClose = null;
        b.remove();
      }
      res(v || null);
    });
  });
}

export function celebrate(): void {
  if (typeof window === 'undefined' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cv = $<HTMLCanvasElement>('#confetti');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  const W = (cv.width = window.innerWidth);
  const H = (cv.height = window.innerHeight);
  const cols = ['#58cc02', '#ffc53d', '#ff7a6b', '#4cc3ff', '#b07cff'];
  const ps = Array.from({ length: 140 }, () => ({
    x: W / 2 + (Math.random() - 0.5) * 200,
    y: H * 0.35,
    vx: (Math.random() - 0.5) * 14,
    vy: -Math.random() * 14 - 4,
    r: Math.random() * 6 + 3,
    c: cols[(Math.random() * cols.length) | 0],
    a: Math.random() * 6,
  }));
  let f = 0;
  (function tick() {
    ctx.clearRect(0, 0, W, H);
    ps.forEach(p => {
      p.vy += 0.4;
      p.x += p.vx;
      p.y += p.vy;
      p.a += 0.2;
      ctx.fillStyle = p.c;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.a);
      ctx.fillRect(-p.r / 2, -p.r / 2, p.r, p.r * 1.6);
      ctx.restore();
    });
    if (++f < 110) requestAnimationFrame(tick);
    else ctx.clearRect(0, 0, W, H);
  })();
}

export async function downloadFile(filename: string, text: string, mime = 'application/json'): Promise<boolean> {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: mime }));
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1500);
  return true;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    toast('Đã sao chép vào bộ nhớ tạm.', 'ok');
    return true;
  } catch {
    toast('Không sao chép tự động được. Hãy chọn nội dung trong ô và nhấn Ctrl+C.', 'err');
    return false;
  }
}

/* ================= GitHub Gist Sync ================= */
const SYNC_FILE = 'sotuvung-data.json';
export const Sync = {
  busy: false,
  timer: null as ReturnType<typeof setTimeout> | null,
  lastErr: '',
  _inited: false,
  cfg(): SyncConfig {
    return LS.get<SyncConfig>('sotuvung:sync', { token: '', gistId: '', last: 0, auto: true });
  },
  save(c: SyncConfig): void {
    LS.set('sotuvung:sync', c);
  },
  on(): boolean {
    return !!this.cfg().token;
  },
  async api(path: string, opts: RequestInit = {}) {
    const c = this.cfg();
    const r = await fetch('https://api.github.com' + path, {
      ...opts,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: 'Bearer ' + c.token,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
      },
    });
    if (!r.ok) {
      let m = '';
      try {
        m = (await r.json()).message;
      } catch {
        // ignore
      }
      throw { status: r.status, message: m || 'HTTP ' + r.status };
    }
    return r.status === 204 ? null : r.json();
  },
  async findGist(): Promise<string> {
    for (let page = 1; page <= 10; page++) {
      const list = await this.api(`/gists?per_page=100&page=${page}`);
      const g = list.find((x: any) => x.files && x.files[SYNC_FILE]);
      if (g) return g.id;
      if (list.length < 100) break;
    }
    return '';
  },
  async pull(id: string) {
    const g = await this.api('/gists/' + id);
    const f = g.files && g.files[SYNC_FILE];
    if (!f) return null;
    let text = f.content;
    if (f.truncated || !text) {
      const r = await fetch(f.raw_url, { cache: 'no-store' });
      text = await r.text();
    }
    return JSON.parse(text);
  },
  async push(id: string, data: any) {
    return this.api('/gists/' + id, {
      method: 'PATCH',
      body: JSON.stringify({ files: { [SYNC_FILE]: { content: JSON.stringify(data) } } }),
    });
  },
  async create(data: any): Promise<string> {
    const g = await this.api('/gists', {
      method: 'POST',
      body: JSON.stringify({
        description: 'Sổ Từ Vựng – dữ liệu đồng bộ (đừng xoá)',
        public: false,
        files: { [SYNC_FILE]: { content: JSON.stringify(data) } },
      }),
    });
    return g.id;
  },
  soon(): void {
    if (!this.on() || !this.cfg().auto) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.run(), 12000);
    this.status('pending');
  },
  async run(manual = false): Promise<boolean> {
    if (!this.on()) return false;
    if (this.busy) {
      if (manual) toast('Đang đồng bộ, đợi chút nhé.');
      return false;
    }
    this.busy = true;
    if (this.timer) clearTimeout(this.timer);
    this.status('syncing');
    try {
      const c = this.cfg();
      let id = c.gistId;
      if (!id) {
        id = await this.findGist();
        c.gistId = id;
        this.save(c);
      }
      const local = exportData();
      if (!id) {
        id = await this.create(local);
        c.gistId = id;
      } else {
        let remote: any = null;
        try {
          remote = await this.pull(id);
        } catch (e: any) {
          if (e.status === 404) {
            id = await this.create(local);
            c.gistId = id;
          } else throw e;
        }
        if (remote) {
          const merged = mergeData(local, remote);
          if (signature(merged) !== signature(local)) applyMerged(merged);
          if (signature(merged) !== signature(remote)) {
            await this.push(id, { app: 'sotuvung', version: 2, exported: new Date().toISOString(), ...clone(merged) });
          }
        }
      }
      c.last = now();
      this.save(c);
      this.lastErr = '';
      this.status('ok');
      if (manual) toast('Đã đồng bộ xong.', 'ok');
      return true;
    } catch (e: any) {
      this.lastErr =
        e.status === 401
          ? 'Token không hợp lệ hoặc đã hết hạn.'
          : e.status === 403 || e.status === 404
            ? 'Token chưa có quyền Gists (đọc và ghi).'
            : e.message || 'Không kết nối được GitHub.';
      this.status('err');
      if (manual) toast('Đồng bộ lỗi: ' + this.lastErr, 'err');
      return false;
    } finally {
      this.busy = false;
    }
  },
  status(st?: string): void {
    const el = $('#sync-state');
    if (!el) return;
    const c = this.cfg();
    el.className = 'sync';
    if (!c.token) {
      el.classList.add('local');
      el.textContent = 'Lưu trên thiết bị này';
      return;
    }
    if (st === 'syncing') {
      el.textContent = 'Đang đồng bộ…';
      return;
    }
    if (st === 'err') {
      el.classList.add('local');
      el.textContent = 'Đồng bộ lỗi, bấm để thử lại';
      return;
    }
    if (st === 'pending') {
      el.textContent = 'Có thay đổi, sắp đồng bộ…';
      return;
    }
    el.classList.add('ok');
    el.textContent = 'Đã đồng bộ ' + (c.last ? new Date(c.last).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '');
  },
  init(): void {
    if (this._inited) return;
    this._inited = true;
    this.status();
    $('#sync-state')?.addEventListener('click', () => this.run(true));
    if (!this.on()) return;
    this.run();
    document.addEventListener('visibilitychange', () => {
      if (!this.on()) return;
      if (document.visibilityState === 'visible') {
        if (now() - (this.cfg().last || 0) > 60000) this.run();
      } else if (this.timer) this.run();
    });
    setInterval(() => {
      if (document.visibilityState === 'visible' && this.on()) this.run();
    }, 5 * 60000);
  },
};

/* ================= Hackers TOEIC 30 ngày Helpers ================= */
export interface HkEntry {
  id: string;
  word: string;
  pos: string;
  vi: string;
  lv: string;
  sec: string;
  day: number;
}
export interface HkDay {
  n: number;
  t: string;
  topic: string;
  h: [string, string, string][];
  l: [string, string, string, string, string][];
  H: HkEntry[];
  L: HkEntry[];
  all: HkEntry[];
}
export interface HkDataset {
  v: number;
  book: string;
  days: HkDay[];
  byId: Map<string, HkEntry>;
}

let HKD: HkDataset | null = null;
export const HK_LV: Record<string, string> = { h: 'Từ chính', b: 'Cơ bản', '8': 'Mức 800 điểm', '9': 'Mức 900 điểm', x: 'Bổ sung' };
export const HK_LV_ICON: Record<string, string> = { h: '📘', b: '🟢', '8': '🟡', '9': '🔴', x: '🧩' };
export const HK_PASS = 70;

export function hkData(): HkDataset {
  if (HKD) return HKD;
  const raw = clone(hackersRaw) as any;
  const days: HkDay[] = (raw.days || []).map((d: any) => {
    const H: HkEntry[] = (d.h || []).map((x: any, i: number) => ({ id: `hk${d.n}h${i}`, word: x[0], pos: x[1], vi: x[2], lv: 'h', sec: '', day: d.n }));
    const L: HkEntry[] = (d.l || []).map((x: any, i: number) => ({ id: `hk${d.n}l${i}`, word: x[0], pos: x[1], vi: x[2], lv: String(x[3]), sec: x[4] || '', day: d.n }));
    return { ...d, H, L, all: [...H, ...L] };
  });
  HKD = { v: raw.v || 1, book: raw.book || 'Hackers TOEIC Vocabulary', days, byId: new Map(days.flatMap(d => d.all.map(e => [e.id, e]))) };
  return HKD;
}

export const hkDayData = (n: number): HkDay | undefined => hkData().days[n - 1];

export function hkState() {
  const p = S.profile;
  if (!p.hk || typeof p.hk !== 'object') p.hk = { days: {}, decks: {}, ai: {}, miss: {} };
  const st = p.hk;
  st.days = st.days || {};
  st.decks = st.decks || {};
  st.ai = st.ai || {};
  st.miss = st.miss || {};
  return st;
}

export const hkDay = (n: number) => {
  const st = hkState();
  return st.days[n] || (st.days[n] = {});
};
export const hkPad = (n: number): string => String(n).padStart(2, '0');

export function hkCards(): Map<string, WordItem> {
  const m = new Map<string, WordItem>();
  for (const w of S.words.values()) if (w.hk) m.set(w.hk, w);
  return m;
}
export function hkPassed(n: number): boolean {
  return (hkDay(n).test || 0) >= HK_PASS;
}
export function hkOpen(n: number): boolean {
  if (n <= 1 || hkState().unlockAll) return true;
  return hkPassed(n - 1);
}
export function hkStars(pct: number): number {
  return pct >= 90 ? 3 : pct >= 80 ? 2 : pct >= HK_PASS ? 1 : 0;
}
export const hkStarStr = (k: number): string => '★'.repeat(k) + '☆'.repeat(3 - k);
export const hkStarHtml = (k: number): string => `<span class="hk-stars" aria-label="${k}/3 sao">${'★'.repeat(k)}<i>${'★'.repeat(3 - k)}</i></span>`;

export function hkCkOpen(k: number): boolean {
  if (hkState().unlockAll) return true;
  for (let n = k * 10 - 9; n <= k * 10; n++) if (!hkPassed(n)) return false;
  return true;
}

export function hkLearnPct(n: number, cards = hkCards()): number {
  const d = hkDayData(n);
  if (!d) return 0;
  const got = d.H.filter(e => {
    const w = cards.get(e.id);
    return w && w.srs?.state;
  }).length;
  return Math.round((got / d.H.length) * 100);
}

export function hkProgress(n: number, cards = hkCards()): number {
  const ds = hkDay(n);
  const ext = ['b', '8', '9'].reduce((a, k) => a + (((ds.ext || {})[k] || 0) >= HK_PASS ? 1 : 0), 0) / 3;
  const parts = [Math.min(1, hkLearnPct(n, cards) / 80), (ds.prac || 0) >= HK_PASS ? 1 : 0, (ds.check || 0) >= HK_PASS ? 1 : 0, ext, hkPassed(n) ? 1 : 0];
  return Math.round((parts.reduce((a, b) => a + b) / parts.length) * 100);
}

export function hkCurrentDay(): number {
  for (let n = 1; n <= 30; n++) if (!hkPassed(n)) return n;
  return 30;
}

export function hkFolder(): FolderItem {
  const st = hkState();
  let f = st.folder ? folderById(st.folder) : undefined;
  if (!f) f = S.profile.folders.find(x => x.kind === 'hackers');
  if (!f) {
    f = { id: rid('f'), name: 'Hackers TOEIC Vocabulary', icon: '🏆', color: '', created: now(), kind: 'hackers' };
    S.profile.folders.push(f);
    saveProfile();
  }
  st.folder = f.id;
  return f;
}

export function hkDeck(n: number): DeckItem {
  const st = hkState();
  const d = hkDayData(n)!;
  const folder = hkFolder();
  let dk = st.decks[n] ? deckById(st.decks[n]) : undefined;
  if (!dk) dk = S.profile.decks.find(x => x.hk === n);
  if (!dk) {
    dk = { id: rid('d'), name: `Day ${hkPad(n)} · ${d.topic}`, folder: folder.id, icon: '🏆', desc: `Hackers TOEIC Vocabulary · ${d.t}`, created: now() + n, hk: n };
    S.profile.decks.push(dk);
  }
  if (dk.folder !== folder.id) {
    dk.folder = folder.id;
    saveProfile();
  }
  st.decks[n] = dk.id;
  return dk;
}

export function hkAddCards(n: number, entries: HkEntry[]): number {
  const dk = hkDeck(n);
  const cards = hkCards();
  let made = 0;
  const t0 = now();
  entries.forEach((e, i) => {
    if (cards.has(e.id)) return;
    const w = makeWord({ word: e.word, pos: e.pos, vi: e.vi, type: /\s/.test(e.word.trim()) ? 'phrase' : 'word' }, dk.id);
    w.hk = e.id;
    w.hkLv = e.lv;
    w.created = t0 + i;
    w.note = `Hackers TOEIC · Day ${hkPad(n)} · ${HK_LV[e.lv]}${e.sec ? ' · ' + e.sec : ''}`;
    persistWord(w);
    made++;
  });
  if (made) {
    addLog('a', made);
    saveProfile();
  }
  return made;
}

export function hkSearch(q: string): HkEntry[] {
  const nq = norm(q);
  if (nq.length < 2) return [];
  const out: HkEntry[] = [];
  for (const d of hkData().days) {
    for (const e of d.all) {
      if (norm(e.word).includes(nq) || norm(e.vi).includes(nq)) {
        out.push(e);
        if (out.length >= 30) {
          return out.sort((a, b) => (norm(a.word).startsWith(nq) ? 0 : 1) - (norm(b.word).startsWith(nq) ? 0 : 1));
        }
      }
    }
  }
  return out.sort((a, b) => (norm(a.word).startsWith(nq) ? 0 : 1) - (norm(b.word).startsWith(nq) ? 0 : 1));
}

// Configure speech bridge immediately
configureSpeech({
  getSettings: () => S.profile.settings,
  toast,
});

// Boot helper (called by App.tsx on mount)
let _booted = false;
export async function standaloneBoot(): Promise<void> {
  if (_booted) return;
  _booted = true;
  let d: any = null;
  try {
    d = await IDB.get('data');
  } catch {
    // ignore
  }
  const l = cacheLoad('sotuvung:v1:local');
  const stamp = (x: any) =>
    !x ? -1 : Math.max(0, ...(x.words || []).map((w: any) => w.upd || w.created || 0), x.profile?.upd || 0, x.log?.upd || 0);
  if (stamp(l) > stamp(d)) d = l;
  applyData(d);
  applyTheme();
  Speech.init();
  S.mode = 'device';
  S.cloudLoaded = true;
  const a = AICFG();
  // `aiProviderSample` gets hooked via `registerProviderSample` from ai.ts
  S.caps = {
    sample: a.key && a.provider !== 'none' ? _providerSample : null,
    tts: null,
    dictation: makeDictation(),
  };
  refreshBadges();
  emitStore();
  try {
    navigator.storage?.persist?.();
  } catch {
    // ignore
  }
  Sync.init();
  await checkStudyReminderOnReturn();
}

let _providerSample: (prompt: string, opts?: any) => Promise<{ text: string; truncated?: boolean }> = async () => {
  throw { code: 'not_available', message: 'Chưa cài AI' };
};
export function registerProviderSample(fn: typeof _providerSample): void {
  _providerSample = fn;
  const a = AICFG();
  if (a.key && a.provider !== 'none') {
    S.caps.sample = fn;
  }
}