export const DAY = 864e5;
export const MIN = 6e4;

export const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document): T | null => r.querySelector<T>(s);
export const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document): T[] => [...r.querySelectorAll<T>(s)];

export const esc = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));

export const rid = (p = 'w'): string => p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const now = (): number => Date.now();
export const clamp = (x: number, a: number, b: number): number => Math.max(a, Math.min(b, x));
export const sleep = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms));
export const escRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const S_ = (v: unknown): string => String(v ?? '').trim();

export const arr = (v: unknown): string[] =>
  Array.isArray(v)
    ? v.map(x => String(x ?? '').trim()).filter(Boolean)
    : v
      ? String(v).split(/\s*[/\n]\s*/).map(s => s.trim()).filter(Boolean)
      : [];

export function dayKey(t = now()): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function keyToDate(k: string): Date {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((keyToDate(b).getTime() - keyToDate(a).getTime()) / DAY);
}

export function startOfDay(t = now()): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export const endOfToday = (): number => startOfDay() + DAY;

export function fmtIvl(ms: number): string {
  if (ms < MIN) return '<1 phút';
  if (ms < 3600e3) return Math.round(ms / MIN) + ' phút';
  if (ms < DAY) return Math.round(ms / 3600e3) + ' giờ';
  const d = ms / DAY;
  if (d < 30) return Math.round(d) + ' ngày';
  if (d < 365) return Math.round((d / 30) * 10) / 10 + ' tháng';
  return Math.round((d / 365) * 10) / 10 + ' năm';
}

export function fmtDue(t: number): string {
  const d = t - now();
  if (d <= 0) return 'cần ôn';
  return 'sau ' + fmtIvl(d);
}

export function shuffle<T>(a: readonly T[]): T[] {
  const out = [...a];
  for (let i = out.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export const pick = <T>(a: readonly T[], n: number): T[] => shuffle(a).slice(0, n);

export const norm = (s: unknown): string =>
  String(s || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘`]/g, "'")
    .replace(/[^a-z0-9' -]/g, '')
    .replace(/[-\s]+/g, ' ')
    .trim();

export function debounce<T extends (...args: any[]) => void>(fn: T, ms: number): (...args: Parameters<T>) => void {
  let t: ReturnType<typeof setTimeout> | undefined;
  return (...a: Parameters<T>) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
}

export function stripTags(html: unknown): string {
  try {
    return new DOMParser().parseFromString(String(html), 'text/html').body.textContent?.trim() || '';
  } catch {
    return String(html).replace(/<[^>]+>/g, '');
  }
}

export function clone<T>(o: T): T {
  return JSON.parse(JSON.stringify(o));
}

export function variants(t: string): string[] {
  t = String(t || '').trim();
  if (!t) return [];
  const v = new Set([t, t + 's', t + 'es', t + "'s", t + 'ed', t + 'd', t + 'ing', t + 'er']);
  if (/y$/i.test(t)) {
    v.add(t.slice(0, -1) + 'ies');
    v.add(t.slice(0, -1) + 'ied');
  }
  if (/e$/i.test(t)) v.add(t.slice(0, -1) + 'ing');
  if (/[^aeiou][aeiou][bdgmnpt]$/i.test(t)) {
    const c = t.slice(-1);
    v.add(t + c + 'ed');
    v.add(t + c + 'ing');
  }
  return [...v];
}

export function termRegex(terms: string[]): RegExp | null {
  const all = [...new Set(terms.flatMap(variants))]
    .filter(x => x.length > 1)
    .sort((a, b) => b.length - a.length)
    .map(escRe);
  if (!all.length) return null;
  return new RegExp('(^|[^\\p{L}])(' + all.join('|') + ')(?![\\p{L}])', 'giu');
}

export function hl(text: unknown, terms: string[], cls = 'hl'): string {
  const s = String(text ?? '');
  const re = termRegex(terms.filter(Boolean));
  if (!re) return esc(s);
  let out = '';
  let last = 0;
  s.replace(re, (m, pre, word, off) => {
    const st = off + pre.length;
    out += esc(s.slice(last, st)) + `<mark class="${cls}">${esc(word)}</mark>`;
    last = st + word.length;
    return m;
  });
  return out + esc(s.slice(last));
}

export function clozeSplit(text: string, word: string): [string, string, string] | null {
  const s = String(text || '');
  const re = termRegex([word]);
  if (!re) return null;
  const m = re.exec(s);
  if (!m) return null;
  const st = m.index + m[1].length;
  return [s.slice(0, st), m[2], s.slice(st + m[2].length)];
}

export const phraseCore = (w: { word?: string }): string =>
  String(w.word || '')
    .split(/\s\+\s|\s*\+\s*(?=[A-Z])/)[0]
    .replace(/\.\.\.|…/g, '')
    .replace(/\s*\/.*$/, '')
    .trim();

export const looseEq = (a: unknown, b: unknown): boolean => norm(a).replace(/'/g, '') === norm(b).replace(/'/g, '');
export const shortVi = (w: { vi?: string }): string => String(w.vi || '').split(';')[0].trim();

export type PosGroup = 'n' | 'v' | 'adj' | 'adv' | 'prep' | 'conj' | 'phr' | '';

export function posGroup(pos?: string): PosGroup {
  const s = String(pos || '').toLowerCase().trim();
  if (!s) return '';
  if (/(\bphr\.?\s*v\b|phrasal\s*verb|\bverb\b|\bv\b|động từ)/.test(s)) return 'v';
  if (/(\bphrase\b|\bphr\b|\bidiom\b|cụm|mẫu câu|thành ngữ)/.test(s)) return 'phr';
  if (/(\badj\b|adjective|tính từ)/.test(s)) return 'adj';
  if (/(\badv\b|adverb|trạng từ)/.test(s)) return 'adv';
  if (/(\bnoun\b|\bn\b|danh từ)/.test(s)) return 'n';
  if (/(\bprep\b|preposition|giới từ)/.test(s)) return 'prep';
  if (/(\bconj\b|conjunction|liên từ|từ nối)/.test(s)) return 'conj';
  return '';
}

export function lev(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 2) return 9;
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return d[m][n];
}

const ALLOWED = new Set([
  'B', 'I', 'U', 'BR', 'P', 'UL', 'OL', 'LI', 'SPAN', 'DIV', 'STRONG', 'EM',
  'H3', 'H4', 'H5', 'SMALL', 'MARK', 'SUB', 'SUP', 'TABLE', 'TR', 'TD', 'TH', 'TBODY', 'THEAD', 'FONT',
]);

export function sanitizeHtml(html: string): string {
  const doc = new DOMParser().parseFromString('<div>' + String(html || '') + '</div>', 'text/html');
  const walk = (el: Element) => {
    [...el.children].forEach(ch => {
      walk(ch);
      if (!ALLOWED.has(ch.tagName)) {
        ch.replaceWith(...ch.childNodes);
        return;
      }
      const style = ch.getAttribute('style');
      const color = ch.getAttribute('color');
      [...ch.attributes].forEach(a => ch.removeAttribute(a.name));
      if (style && !/url\(|expression|position|@import/i.test(style)) {
        ch.setAttribute('style', style.replace(/font-size[^;]*;?/gi, ''));
      }
      if (color && /^#?[\w]+$/.test(color)) ch.setAttribute('style', 'color:' + color);
    });
  };
  const root = doc.body.firstElementChild;
  if (!root) return '';
  walk(root);
  return root.innerHTML;
}

export function sanitizeSvg(text: string): string {
  const m = String(text || '').match(/<svg[\s\S]*<\/svg>/i);
  if (!m) throw new Error('no svg');
  const doc = new DOMParser().parseFromString(m[0], 'image/svg+xml');
  if (doc.querySelector('parsererror')) throw new Error('bad svg');
  const root = doc.documentElement;
  root.querySelectorAll('script,foreignObject,image,iframe,a,style,animate,animateTransform,set').forEach(n => n.remove());
  [root, ...root.querySelectorAll('*')].forEach(el =>
    [...el.attributes].forEach(a => {
      const n = a.name.toLowerCase();
      if (n.startsWith('on') || ((n === 'href' || n === 'xlink:href') && !a.value.startsWith('#')) || /url\((?!#)/i.test(a.value)) {
        el.removeAttribute(a.name);
      }
    }),
  );
  if (!root.getAttribute('xmlns')) root.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const out = new XMLSerializer().serializeToString(root);
  if (out.length > 40000) throw new Error('svg too big');
  return 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(out)));
}

export function parseJSON<T = any>(text: string): T {
  const t = String(text || '').replace(/```(?:json)?/gi, '').trim();
  const a = t.indexOf('[');
  const o = t.indexOf('{');
  const start = a < 0 ? o : o < 0 ? a : Math.min(a, o);
  if (start < 0) throw new Error('no json');
  const close = t[start] === '[' ? ']' : '}';
  const end = t.lastIndexOf(close);
  return JSON.parse(t.slice(start, end + 1));
}

export async function fileToDataUrl(file: File, max = 360): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const sc = Math.min(1, max / Math.max(img.width, img.height));
    const cv = document.createElement('canvas');
    cv.width = Math.round(img.width * sc);
    cv.height = Math.round(img.height * sc);
    cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height);
    return cv.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}
