import type { ProfileSettings, RepeatSessionState } from './types';
import { clamp, sleep } from './utils';

interface SpeechBridge {
  getSettings: () => Partial<ProfileSettings>;
  toast: (msg: string, kind?: string) => void;
}

let bridge: SpeechBridge = {
  getSettings: () => ({ rate: 0.95, accent: 'uk', sfx: true, voice: 'auto', voiceName: '' }),
  toast: () => {},
};

export function configureSpeech(next: SpeechBridge): void {
  bridge = next;
}

export const Speech = {
  voices: [] as SpeechSynthesisVoice[],
  warned: false,
  _inited: false,
  init(): void {
    if (this._inited || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    this._inited = true;
    const load = () => {
      try {
        this.voices = speechSynthesis.getVoices().filter(v => /^en(-|_|$)/i.test(v.lang));
      } catch {
        this.voices = [];
      }
    };
    load();
    try {
      speechSynthesis.addEventListener('voiceschanged', load);
    } catch {
      // ignore
    }
  },
  voice(): SpeechSynthesisVoice | null {
    const st = bridge.getSettings();
    const vs = this.voices;
    if (!vs.length) return null;
    return (
      vs.find(v => v.name === st.voiceName) ||
      vs.find(v => (st.accent === 'us' ? /en[-_]US/i : /en[-_]GB/i).test(v.lang)) ||
      vs[0]
    );
  },
  engine(): 'browser' | null {
    const st = bridge.getSettings();
    if (st.voice === 'browser' && this.voices.length) return 'browser';
    if (this.voices.length) return 'browser';
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) return 'browser';
    return null;
  },
  cancel(): void {
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        speechSynthesis.cancel();
      }
    } catch {
      // ignore
    }
  },
  async speak(text: string, rate?: number): Promise<void> {
    const clean = String(text || '').trim();
    if (!clean) return;
    // Always cancel ongoing speech before starting new playback to prevent audio overlap
    this.cancel();
    const st = bridge.getSettings();
    const useRate = clamp(rate || st.rate || 0.95, 0.5, 1.8);
    const eng = this.engine();
    if (eng === 'browser') {
      return new Promise(res => {
        try {
          speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(clean);
          const v = this.voice();
          if (v) {
            u.voice = v;
            u.lang = v.lang;
          } else {
            u.lang = st.accent === 'us' ? 'en-US' : 'en-GB';
          }
          u.rate = useRate;
          const timeoutMs = Math.max(8000, Math.min(28000, clean.length * 110));
          const timer = setTimeout(res, timeoutMs);
          u.onend = () => {
            clearTimeout(timer);
            res();
          };
          u.onerror = () => {
            clearTimeout(timer);
            res();
          };
          speechSynthesis.speak(u);
        } catch {
          res();
        }
      });
    }
    if (!this.warned) {
      this.warned = true;
      bridge.toast('Thiết bị này chưa hỗ trợ giọng đọc tiếng Anh.', 'err');
    }
  },
};

export interface DictationHandle {
  onPartial: (cb: (e: { text: string }) => void) => void;
  onFinal: (cb: (e: { text: string }) => void) => void;
  onState: (cb: (e: { state: 'listening' | 'idle'; reason?: string }) => void) => void;
  start: () => Promise<void>;
  stop: () => Promise<void>;
}

export function makeDictation(): DictationHandle | null {
  if (typeof window === 'undefined') return null;
  const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  if (!SR) return null;
  let rec: any = null;
  const L: {
    p: ((e: { text: string }) => void)[];
    f: ((e: { text: string }) => void)[];
    s: ((e: { state: 'listening' | 'idle'; reason?: string }) => void)[];
  } = { p: [], f: [], s: [] };
  return {
    onPartial(cb) {
      L.p.push(cb);
    },
    onFinal(cb) {
      L.f.push(cb);
    },
    onState(cb) {
      L.s.push(cb);
    },
    start() {
      return new Promise((res, rej) => {
        try {
          const st = bridge.getSettings();
          rec = new SR();
          rec.lang = st.accent === 'us' ? 'en-US' : 'en-GB';
          rec.interimResults = true;
          rec.continuous = false;
          rec.maxAlternatives = 3;
          rec.onstart = () => {
            L.s.forEach(f => f({ state: 'listening' }));
            res();
          };
          rec.onresult = (e: any) => {
            for (let i = e.resultIndex; i < e.results.length; i++) {
              const r = e.results[i];
              const t = [...r].map((a: any) => a.transcript).join(' ');
              (r.isFinal ? L.f : L.p).forEach(f => f({ text: r.isFinal ? t : r[0].transcript }));
            }
          };
          rec.onerror = (e: any) => {
            if (e.error === 'not-allowed' || e.error === 'service-not-allowed') rej({ code: 'not_granted' });
          };
          rec.onend = () => L.s.forEach(f => f({ state: 'idle', reason: 'stopped' }));
          rec.start();
        } catch (err) {
          rej(err);
        }
      });
    },
    stop() {
      try {
        rec && rec.stop();
      } catch {
        // ignore
      }
      return Promise.resolve();
    },
  };
}

export const Sfx = {
  ctx: null as AudioContext | null,
  play(type: 'ok' | 'bad' | 'win' | 'flap' | string): void {
    const st = bridge.getSettings();
    if (!st.sfx) return;
    try {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      if (!AC) return;
      this.ctx = this.ctx || new AC();
      const c = this.ctx;
      const notes =
        type === 'ok'
          ? [660, 880]
          : type === 'bad'
            ? [200, 150]
            : type === 'win'
              ? [523, 659, 784, 1047]
              : type === 'flap'
                ? [520]
                : [440];
      notes.forEach((f, i) => {
        const o = c.createOscillator();
        const g = c.createGain();
        o.type = type === 'bad' ? 'triangle' : 'sine';
        o.frequency.value = f;
        const t = c.currentTime + i * 0.09;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(type === 'flap' ? 0.04 : 0.12, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
        o.connect(g).connect(c.destination);
        o.start(t);
        o.stop(t + 0.18);
      });
    } catch {
      // ignore
    }
  },
};

/* ================= Audio Repeat Controller ================= */
const DEFAULT_REPEAT: RepeatSessionState = {
  active: false,
  text: '',
  wordId: undefined,
  times: 3,
  pauseMs: 1500,
  alternate: true,
  currentIter: 0,
  phase: 'idle',
  currentRate: 1.0,
};

let repeatToken = 0;
let repeatState: RepeatSessionState = { ...DEFAULT_REPEAT };
const repeatSubs = new Set<(st: RepeatSessionState) => void>();

function emitRepeat() {
  const snap = { ...repeatState };
  repeatSubs.forEach(fn => {
    try {
      fn(snap);
    } catch {
      // ignore
    }
  });
}

export function splitSentences(text: string): string[] {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const parts = clean
    .split(/(?<=[.!?])\s+(?=[A-Z“"'(0-9])/)
    .map(s => s.trim())
    .filter(Boolean);
  return parts.length ? parts : [clean];
}

export const RepeatController = {
  getState(): RepeatSessionState {
    return { ...repeatState };
  },
  subscribe(fn: (st: RepeatSessionState) => void): () => void {
    repeatSubs.add(fn);
    return () => repeatSubs.delete(fn);
  },
  stop(): void {
    repeatToken++;
    Speech.cancel();
    repeatState = { ...repeatState, active: false, phase: 'idle', currentIter: 0, sentenceIdx: undefined };
    emitRepeat();
  },
  async start(opts: {
    text: string;
    wordId?: string;
    times?: number;
    pauseMs?: number;
    alternate?: boolean;
    rate?: number;
  }): Promise<void> {
    const clean = String(opts.text || '').trim();
    if (!clean) return;
    const myToken = ++repeatToken;
    Speech.cancel();

    const times = opts.times ?? 3;
    const pauseMs = opts.pauseMs ?? 1500;
    const alternate = opts.alternate ?? true;
    const baseRate = clamp(opts.rate ?? 1.0, 0.5, 1.5);
    const maxLoops = times === Infinity ? 999 : Math.max(1, times);

    repeatState = {
      active: true,
      text: clean,
      wordId: opts.wordId,
      times,
      pauseMs,
      alternate,
      currentIter: 0,
      phase: 'speaking',
      currentRate: baseRate,
      sentenceIdx: undefined,
    };
    emitRepeat();

    for (let i = 0; i < maxLoops; i++) {
      if (myToken !== repeatToken) return;
      const rate = alternate ? (i % 2 === 1 ? 0.8 : 1.0) : baseRate;
      repeatState = {
        ...repeatState,
        active: true,
        currentIter: i + 1,
        phase: 'speaking',
        currentRate: rate,
      };
      emitRepeat();

      await Speech.speak(clean, rate);
      if (myToken !== repeatToken) return;

      if (i < maxLoops - 1) {
        repeatState = { ...repeatState, phase: 'pausing' };
        emitRepeat();
        await sleep(pauseMs);
        if (myToken !== repeatToken) return;
      }
    }

    if (myToken === repeatToken) {
      repeatState = { ...repeatState, active: false, phase: 'idle', sentenceIdx: undefined };
      emitRepeat();
    }
  },
  async speakSentences(
    sentences: string[],
    opts: { rate?: 0.8 | 1.0; pauseMs?: number; wordId?: string; tagText?: string } = {},
  ): Promise<void> {
    const list = sentences.map(s => String(s || '').trim()).filter(Boolean);
    if (!list.length) return;
    const myToken = ++repeatToken;
    Speech.cancel();

    const rate = clamp(opts.rate ?? 1.0, 0.5, 1.5);
    const pauseMs = opts.pauseMs ?? 1100;
    const tagText = opts.tagText || list.join(' ');

    repeatState = {
      active: true,
      text: tagText,
      wordId: opts.wordId,
      times: list.length,
      pauseMs,
      alternate: false,
      currentIter: 1,
      phase: 'speaking',
      currentRate: rate,
      sentenceIdx: 0,
    };
    emitRepeat();

    for (let i = 0; i < list.length; i++) {
      if (myToken !== repeatToken) return;
      repeatState = {
        ...repeatState,
        active: true,
        currentIter: i + 1,
        phase: 'speaking',
        currentRate: rate,
        sentenceIdx: i,
      };
      emitRepeat();

      await Speech.speak(list[i], rate);
      if (myToken !== repeatToken) return;

      if (i < list.length - 1) {
        repeatState = { ...repeatState, phase: 'pausing', sentenceIdx: i };
        emitRepeat();
        await sleep(pauseMs);
        if (myToken !== repeatToken) return;
      }
    }

    if (myToken === repeatToken) {
      repeatState = { ...repeatState, active: false, phase: 'idle', sentenceIdx: undefined };
      emitRepeat();
    }
  },
  async speakSentence(sentence: string, rate: 0.8 | 1.0 = 1.0, wordId?: string, repeatCount = 2): Promise<void> {
    const clean = String(sentence || '').trim();
    if (!clean) return;
    const myToken = ++repeatToken;
    Speech.cancel();

    const maxLoops = Math.max(1, repeatCount);
    for (let i = 0; i < maxLoops; i++) {
      if (myToken !== repeatToken) return;
      repeatState = {
        active: true,
        text: clean,
        wordId,
        times: maxLoops,
        pauseMs: 800,
        alternate: false,
        currentIter: i + 1,
        phase: 'speaking',
        currentRate: rate,
        sentenceIdx: undefined,
      };
      emitRepeat();

      await Speech.speak(clean, rate);
      if (myToken !== repeatToken) return;

      if (i < maxLoops - 1) {
        repeatState = { ...repeatState, phase: 'pausing' };
        emitRepeat();
        await sleep(800);
        if (myToken !== repeatToken) return;
      }
    }

    if (myToken === repeatToken) {
      repeatState = { ...repeatState, active: false, phase: 'idle', sentenceIdx: undefined };
      emitRepeat();
    }
  },
  async speakParagraph(text: string, rate: 0.8 | 1.0 = 1.0, wordId?: string): Promise<void> {
    const sentences = splitSentences(text);
    if (sentences.length > 1) {
      await this.speakSentences(sentences, { rate, wordId, tagText: text });
    } else {
      await this.speakOnce(text, rate, wordId);
    }
  },
  async speakOnce(text: string, rate = 1.0, wordId?: string): Promise<void> {
    const clean = String(text || '').trim();
    if (!clean) return;
    const myToken = ++repeatToken;
    Speech.cancel();
    repeatState = {
      active: true,
      text: clean,
      wordId,
      times: 1,
      pauseMs: 1000,
      alternate: false,
      currentIter: 1,
      phase: 'speaking',
      currentRate: rate,
      sentenceIdx: undefined,
    };
    emitRepeat();
    await Speech.speak(clean, rate);
    if (myToken === repeatToken) {
      repeatState = { ...repeatState, active: false, phase: 'idle', sentenceIdx: undefined };
      emitRepeat();
    }
  },
};
