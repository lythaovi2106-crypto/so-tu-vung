import type { SrsState } from './types';
import { clamp, DAY, MIN, now } from './utils';

const W = [
  0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046,
  1.54575, 0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315,
  2.9898, 0.51655, 0.6621,
];
const DECAY = -0.5;
const FACTOR = 19 / 81;

const R = (t: number, s: number) => Math.pow(1 + (FACTOR * t) / s, DECAY);
const ivlFor = (s: number, r: number) => (s / FACTOR) * (Math.pow(r, 1 / DECAY) - 1);
const D0 = (g: number) => clamp(W[4] - Math.exp(W[5] * (g - 1)) + 1, 1, 10);
const nextD = (d: number, g: number) => {
  const dp = d + (-W[6] * (g - 3) * (10 - d)) / 9;
  return clamp(W[7] * D0(4) + (1 - W[7]) * dp, 1, 10);
};
const sRecall = (d: number, s: number, r: number, g: number) =>
  s * (1 + Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp(W[10] * (1 - r)) - 1) * (g === 2 ? W[15] : 1) * (g === 4 ? W[16] : 1));
const sForget = (d: number, s: number, r: number) =>
  Math.min(s, W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r)));
const sShort = (s: number, g: number) => s * Math.exp(W[17] * (g - 3 + W[18]));

export const FSRS = {
  R,
  blank: (): SrsState => ({ state: 0, due: 0, s: 0, d: 0, reps: 0, lapses: 0, last: 0, ivl: 0 }),

  schedule(card: Partial<SrsState> | undefined, g: number, t: number, retention = 0.9, fuzz = true): SrsState {
    const c: SrsState = { ...FSRS.blank(), ...(card || {}) };
    const days = (s: number) => clamp(Math.round(ivlFor(s, retention)), 1, 36500);
    const fz = (i: number) => (fuzz && i >= 3 ? Math.max(1, Math.round(i * (0.95 + Math.random() * 0.1))) : i);
    if (!c.state) {
      c.s = W[g - 1];
      c.d = D0(g);
      if (g === 4) {
        c.state = 2;
        c.ivl = fz(days(c.s));
        c.due = t + c.ivl * DAY;
      } else {
        c.state = 1;
        c.ivl = 0;
        c.due = t + (g === 1 ? 1 : g === 2 ? 5 : 10) * MIN;
      }
    } else if (c.state === 1 || c.state === 3) {
      c.s = sShort(c.s, g);
      c.d = nextD(c.d, g);
      if (g >= 3) {
        let i = days(c.s);
        if (g === 4) i = Math.max(i, 2);
        c.state = 2;
        c.ivl = fz(i);
        c.due = t + c.ivl * DAY;
      } else {
        c.ivl = 0;
        c.due = t + (g === 1 ? 1 : 6) * MIN;
      }
    } else {
      const el = Math.max(0, (t - c.last) / DAY);
      const r = R(el, c.s);
      const d0 = c.d;
      const s0 = c.s;
      c.d = nextD(d0, g);
      if (g === 1) {
        c.s = Math.max(0.1, sForget(d0, s0, r));
        c.lapses++;
        c.state = 3;
        c.ivl = 0;
        c.due = t + 10 * MIN;
        if (c.lapses >= 6) c.leech = true;
      } else {
        const sH = el < 1 ? sShort(s0, 2) : sRecall(d0, s0, r, 2);
        const sG = el < 1 ? sShort(s0, 3) : sRecall(d0, s0, r, 3);
        const sE = el < 1 ? sShort(s0, 4) : sRecall(d0, s0, r, 4);
        let iH = days(sH);
        let iG = days(sG);
        let iE = days(sE);
        iH = Math.min(iH, iG);
        iG = Math.max(iG, iH + 1);
        iE = Math.max(iE, iG + 1);
        c.s = g === 2 ? sH : g === 3 ? sG : sE;
        c.ivl = fz(g === 2 ? iH : g === 3 ? iG : iE);
        c.due = t + c.ivl * DAY;
      }
    }
    c.reps++;
    c.last = t;
    return c;
  },

  retr(c: Partial<SrsState> | undefined, t = now()): number | null {
    if (!c || !c.state) return null;
    if (c.state === 1) return 0.5;
    return R(Math.max(0, (t - (c.last || 0)) / DAY), c.s || 1);
  },

  preview(c: Partial<SrsState> | undefined, t: number, retention: number): number[] {
    return [1, 2, 3, 4].map(g => FSRS.schedule(c, g, t, retention, false).due - t);
  },
};
