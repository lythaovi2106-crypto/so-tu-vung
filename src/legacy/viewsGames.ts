import { aiComposition, aiGrade, aiOn } from '../core/ai';
import { FSRS } from '../core/fsrs';
import { GAMES, isLexical, typeOf } from '../core/sampleData';
import { Sfx, Speech } from '../core/speech';
import {
  S,
  addCoins,
  addLog,
  celebrate,
  isDue,
  persistWord,
  readiness,
  recordMasterySnapshot,
  render,
  scopeOptions,
  setScope,
  toast,
  wordsInDeck,
} from '../core/store';
import type { WordItem } from '../core/types';
import { $, $$, clamp, esc, hl, looseEq, norm, now, pick, shortVi, shuffle } from '../core/utils';
import {
  clozeHtml,
  collocTarget,
  frontPic,
  hintLetter,
  liveCheck,
  openWord,
  sayBtn,
  shiftTapWatcher,
  wordDistractors,
} from './modals';

/* ================= GAMES ================= */
interface GameSession {
  type: string;
  items: WordItem[];
  i: number;
  ok: number;
  wrong: string[];
  start: number;
  reward: number;
  total: number;
  limit: number;
  filter: string;
  next?: () => void;
}

let G: GameSession | null = null;
let GAME_FILTER = 'all';

function grammarExercises(w: WordItem): WordItem['exercises'] {
  if (w.exercises?.length) return w.exercises;
  const generated: WordItem['exercises'] = [];
  for (const form of w.form || []) {
    if (!form.label || !form.formula) continue;
    generated.push({
      kind: 'cloze',
      q: `Công thức ${form.label} của ${w.word || w.topic} là gì?`,
      options: [],
      answer: form.formula,
      accept: [],
      explain: w.explain || '',
    });
  }
  for (const use of w.uses || []) {
    if (!use.when || !use.example) continue;
    generated.push({
      kind: 'cloze',
      q: `Khi nào dùng ${w.word || w.topic}? Ví dụ: ${use.example}`,
      options: [],
      answer: use.when,
      accept: [],
      explain: use.example_vi || '',
    });
  }
  for (const mistake of w.mistakes || []) {
    if (!mistake.wrong || !mistake.right) continue;
    generated.push({
      kind: 'fix',
      q: `Sửa lỗi: ${mistake.wrong}`,
      options: [],
      answer: mistake.right,
      accept: [],
      explain: mistake.why || '',
    });
  }
  return generated;
}

export function gamePool(kind = 'word', filter = 'all'): WordItem[] {
  let ws = wordsInDeck();
  if (kind === 'grammar') ws = ws.filter(w => ['grammar', 'gcard'].includes(typeOf(w)) && grammarExercises(w).length);
  else {
    ws = ws.filter(w => isLexical(w));
    if (kind === 'single') ws = ws.filter(w => typeOf(w) === 'word' && /^[a-z' -]{2,18}$/i.test(w.word));
    if (kind === 'colloc') ws = ws.filter(w => (w.collocations || []).some(c => collocTarget(c, w)));
  }
  const hard = (w: WordItem) =>
    (w.srs?.lapses || 0) > 0 || (w.srs?.d || 0) >= 7 || !!w.srs?.leech || (FSRS.retr(w.srs) ?? 1) <= 0.45;
  const wrong = (w: WordItem) => (w.gameWrong || 0) > 0;
  if (filter === 'hard') ws = ws.filter(hard);
  if (filter === 'wrong') ws = ws.filter(wrong);
  if (filter === 'hardwrong') ws = ws.filter(w => hard(w) && wrong(w));
  if (filter !== 'all') return ws;
  const learned = ws.filter(w => w.srs?.state);
  return learned.length >= 6 ? learned : ws;
}

function poolKind(type: string): string {
  return type === 'gram'
    ? 'grammar'
    : type === 'colloc'
      ? 'colloc'
      : ['monkey', 'flappy', 'listen', 'speak'].includes(type)
        ? 'single'
        : 'word';
}

function pickItems(n: number, kind = 'word', filter = GAME_FILTER): WordItem[] {
  const t = now();
  const scored = gamePool(kind, filter).map(w => ({
    w,
    k: isDue(w) ? -1 : (FSRS.retr(w.srs, t) ?? 0.6) + Math.random() * 0.4,
  }));
  scored.sort((a, b) => a.k - b.k);
  return shuffle(scored.slice(0, n).map(x => x.w));
}

export function viewGames(main: HTMLElement): void {
  G = null;
  const ws = wordsInDeck();
  const rd = readiness(ws);
  const enough = ws.filter(w => isLexical(w)).length >= 4;
  const lexicalCount = gamePool('word', GAME_FILTER).length;

  const tile = (k: string, g: (typeof GAMES)[string]) => {
    const missing = g.need === 'dictation' ? !S.caps.dictation : g.need === 'sample' ? !aiOn() : false;
    const poolN = k === 'gram' ? gamePool('grammar').length : k === 'colloc' ? gamePool('colloc').length : null;
    const off = k === 'gram' ? (poolN ?? 0) < 1 : k === 'colloc' ? (poolN ?? 0) < 3 : !enough;
    if (poolN !== null && off && !missing) {
      return `<button class="tile" disabled><span class="t-ic" style="background:${g.bg}">${g.ic}</span><h3>${g.name}</h3><p>${g.desc}</p><span class="reward">${
        k === 'gram' ? 'Thêm thẻ Ngữ pháp để mở' : 'Cần thẻ có collocation (tạo bằng AI)'
      }</span></button>`;
    }
    return `<button class="tile ${g.special ? 'special' : ''}" data-game="${k}" ${off || missing ? 'disabled' : ''}>
      ${k === 'mix' ? '<span class="hot">HOT 🔥</span>' : ''}
      <span class="t-ic" style="background:${g.bg}">${g.ic}</span><h3>${g.name}</h3><p>${g.desc}</p>
      <span class="reward">${
        missing
          ? g.need === 'dictation'
            ? 'Trình duyệt này chưa hỗ trợ nhận giọng nói'
            : 'Cần cài AI'
          : '+' + g.reward + ' $'
      }</span></button>`;
  };

  main.innerHTML = `<div class="page">
    <div class="page-head"><div><h1>Chọn game</h1><p>Mỗi câu trả lời đúng ở từ đến hạn ôn được tính luôn vào lịch lặp lại ngắt quãng.</p></div>
      <div class="row"><span class="small muted">Phạm vi</span><select id="g-deck" style="width:auto" aria-label="Phạm vi">${scopeOptions()}</select></div></div>
    <section class="card ready">
      <div class="row between"><b>Mức sẵn sàng</b><span><b>${rd.pct}%</b> <span class="muted">·</span> <b>${rd.n}</b> <span class="muted">từ sẵn sàng</span></span></div>
      <div class="progress"><i style="width:${rd.pct}%"></i></div>
      ${enough ? '' : `<p class="notice">Cần ít nhất 4 từ trong bộ để chơi. <a href="#add">Thêm từ</a> hoặc chọn bộ khác.</p>`}
    </section>
    <section class="game-config" aria-label="Phạm vi và số lượng từ mỗi lượt chơi">
      <label class="field"><span>Lọc từ để ôn</span><select id="g-filter">
        <option value="all" ${GAME_FILTER === 'all' ? 'selected' : ''}>Tất cả từ phù hợp</option>
        <option value="hard" ${GAME_FILTER === 'hard' ? 'selected' : ''}>Từ khó / hay quên</option>
        <option value="wrong" ${GAME_FILTER === 'wrong' ? 'selected' : ''}>Từng trả lời sai</option>
        <option value="hardwrong" ${GAME_FILTER === 'hardwrong' ? 'selected' : ''}>Vừa khó vừa từng sai</option>
      </select></label>
      <label class="field"><span>Số từ mỗi lượt chơi</span><input id="g-count" type="number" min="1" max="${Math.max(1, lexicalCount)}" value="${Math.min(10, Math.max(1, lexicalCount))}" inputmode="numeric"></label>
      <label class="all-toggle"><input id="g-all" type="checkbox"> <span>Ôn tất cả <b class="num">(${lexicalCount})</b> từ phù hợp</span></label>
      <span class="small muted" style="flex-basis:100%">Chọn “Ôn tất cả” để chơi hết bộ thẻ, ví dụ toàn bộ 500 từ. Với game đặc thù, số câu thực tế phụ thuộc vào dữ liệu phù hợp.</span>
    </section>
    <div class="tiles">${Object.entries(GAMES)
      .filter(([, g]) => !g.special)
      .map(([k, g]) => tile(k, g))
      .join('')}</div>
    <div class="row between"><h2 style="font-size:20px">Đặc biệt <span style="color:var(--word)">HOT 🔥</span></h2><span class="small muted">Hỗn hợp, Flappy Word, Giải cứu khỉ, Đặt câu, Viết đoạn văn</span></div>
    <div class="tiles">${Object.entries(GAMES)
      .filter(([, g]) => g.special)
      .map(([k, g]) => tile(k, g))
      .join('')}</div>
  </div>`;

  $<HTMLSelectElement>('#g-deck', main)!.onchange = e => {
    setScope((e.target as HTMLSelectElement).value);
    render();
  };
  $<HTMLSelectElement>('#g-filter', main)!.onchange = e => {
    GAME_FILTER = (e.target as HTMLSelectElement).value;
    render();
  };
  main.addEventListener('click', e => {
    const t = (e.target as Element).closest<HTMLButtonElement>('[data-game]');
    if (t && !t.disabled && t.dataset.game) {
      const all = $<HTMLInputElement>('#g-all', main)?.checked;
      const input = $<HTMLInputElement>('#g-count', main);
      const max = Number(input?.max || 1);
      const n = all ? null : Math.max(1, Math.min(max, Number(input?.value) || 10));
      if (input && !all) input.value = String(n);
      startGame(t.dataset.game, n);
    }
  });
}

export function startGame(type: string, requestedCount?: number | null): void {
  const kind = poolKind(type);
  const filter = GAME_FILTER;
  const available = gamePool(kind, filter).length;
  const legacyDefault =
    type === 'monkey' || type === 'sentence' ? 5 : type === 'match' ? 12 : type === 'essay' ? 4 : type === 'gram' ? 40 : 10;
  const n =
    requestedCount === null
      ? available
      : Math.min(available, Math.max(1, Number(requestedCount ?? legacyDefault) || legacyDefault));
  const items = pickItems(n, kind, filter);
  if (items.length < (type === 'match' ? 4 : 1)) {
    toast('Chưa đủ thẻ phù hợp để chơi trò này.', 'err');
    return;
  }
  G = {
    type,
    items,
    i: 0,
    ok: 0,
    wrong: [],
    start: now(),
    reward: GAMES[type].reward,
    total: items.length,
    limit: items.length,
    filter,
  };
  S.busy = true;
  const main = $('#main')!;
  main.innerHTML = `<div class="game-shell">
    <div class="g-top"><button class="icon-btn" id="g-exit" aria-label="Thoát">✕</button><b>${GAMES[type].name}</b><div class="progress"><i id="g-prog" style="width:0%"></i></div><span class="g-score" id="g-score">0 ✓</span></div>
    <section class="card" id="g-body"></section></div>`;
  $('#g-exit')!.onclick = () => {
    stopGame();
    render();
  };
  const body = $('#g-body')!;
  if (type === 'match') return runMatch(body);
  if (type === 'flappy') return runFlappy(body);
  if (type === 'monkey') return runMonkey(body);
  if (type === 'sentence') return runSentence(body);
  if (type === 'flash') return runFlash(body);
  if (type === 'colloc') return runColloc(body);
  if (type === 'gram') return runGram(body);
  if (type === 'essay') return runEssay(body);
  nextQ();
}

export function stopGame(): void {
  S.cleanup.forEach(f => f());
  S.cleanup = [];
  S.onKey = null;
  S.busy = false;
  try {
    speechSynthesis.cancel();
  } catch {
    // ignore
  }
}

function gProgress(): void {
  if (!G) return;
  const p = $('#g-prog');
  if (p) p.style.width = (G.i / G.total) * 100 + '%';
  const s = $('#g-score');
  if (s) s.textContent = G.ok + ' ✓';
}

function gameAnswer(w: WordItem, ok: boolean): void {
  if (!G) return;
  if (ok) G.ok++;
  else if (!G.wrong.includes(w.id)) G.wrong.push(w.id);
  if (!ok) w.gameWrong = (w.gameWrong || 0) + 1;
  addLog('g', 1);
  w.enc = (w.enc || 0) + 1;
  persistWord(w);
  if (isDue(w)) {
    w.srs = FSRS.schedule(w.srs, ok ? 3 : 1, now(), S.profile.settings.retention);
    persistWord(w);
    addLog('r', 1);
    if (ok) addLog('c', 1);
  }
  recordMasterySnapshot();
  gProgress();
}

function miniCard(w: WordItem): string {
  return `<div class="stack" style="align-items:center;text-align:center;gap:6px"><div class="row" style="justify-content:center"><b style="font-family:var(--font-word);font-size:26px;color:var(--word)">${esc(w.word)}</b>${sayBtn(w.word)}</div>
    <div class="meta-row" style="justify-content:center">${w.ipa ? `<span class="ipa">${esc(w.ipa)}</span>` : ''}${w.pos ? `<span class="pos">${esc(w.pos)}</span>` : ''}</div>
    <div style="font-weight:700">${esc(w.vi)}</div>${w.example ? `<div class="muted" style="font-family:var(--font-word)">${hl(w.example, [w.word])}</div>` : ''}</div>`;
}

function feedback(body: HTMLElement, w: WordItem, ok: boolean, extra = ''): void {
  S.cleanup.forEach(f => f());
  S.cleanup = [];
  Sfx.play(ok ? 'ok' : 'bad');
  const fb = document.createElement('div');
  fb.className = 'stack';
  fb.style.marginTop = '16px';
  fb.innerHTML = `<div class="verdict ${ok ? 'ok' : 'no'}">${ok ? 'Chính xác!' : 'Chưa đúng.'} ${extra}</div>${miniCard(w)}
    <div class="row" style="justify-content:center"><button class="btn primary" id="g-next">Tiếp tục <span class="kbd">Enter</span></button></div>`;
  body.appendChild(fb);
  if (G && S.profile.settings.autoplay && G.type !== 'listen' && isLexical(w)) Speech.speak(w.word);
  let moved = false;
  let tm: ReturnType<typeof setTimeout> | null = null;
  const go = () => {
    if (moved || !G) return;
    moved = true;
    if (tm) clearTimeout(tm);
    G.i++;
    (G.next || nextQ)();
  };
  $('#g-next', body)!.onclick = go;
  tm = ok ? setTimeout(go, 1500) : null;
  const shownAt = now();
  S.onKey = e => {
    if ((e.key === 'Enter' || e.key === ' ') && now() - shownAt > 250) {
      e.preventDefault();
      go();
    }
  };
  S.cleanup.push(() => {
    if (tm) clearTimeout(tm);
  });
  fb.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function nextQ(): void {
  const body = $('#g-body');
  if (!body || !G) return;
  S.cleanup.forEach(f => f());
  S.cleanup = [];
  S.onKey = null;
  gProgress();
  if (G.i >= G.items.length) return gameEnd(body);
  const w = G.items[G.i];
  let t = G.type;
  if (t === 'mix') t = ['quiz', 'quiz', 'type', 'listen'][(Math.random() * 4) | 0];
  if (t === 'listen' && !Speech.engine()) t = 'type';
  const handlers: Record<string, (b: HTMLElement, w: WordItem) => void> = {
    quiz: qQuiz,
    type: qType,
    listen: qListen,
    speak: qSpeak,
  };
  (handlers[t] || qQuiz)(body, w);
}

function qQuiz(body: HTMLElement, w: WordItem): void {
  const kinds = ['en2vi', 'vi2en', 'vi2en'];
  if ((w.suggest || []).length) kinds.push('clue');
  if (Speech.engine()) kinds.push('audio');
  const kind = kinds[(Math.random() * kinds.length) | 0];
  const opts = shuffle([w, ...wordDistractors(w, 3)]);
  const asVi = kind === 'en2vi';
  let q = '';
  if (kind === 'en2vi') {
    q = `<div class="q-lbl">Nghĩa của từ này là gì?</div><div class="big" style="font-family:var(--font-word);font-size:44px;font-weight:700;color:var(--word)">${esc(w.word)}</div><div class="meta-row" style="justify-content:center">${w.ipa ? `<span class="ipa">${esc(w.ipa)}</span>` : ''}${sayBtn(w.word)}</div>`;
  } else if (kind === 'vi2en') {
    q = `<div class="q-lbl">Từ tiếng Anh nào có nghĩa là</div>${frontPic(w)}<div class="prompt" style="font-size:22px;font-weight:800">${esc(w.vi)}</div>`;
  } else if (kind === 'clue') {
    q = `<div class="q-lbl">Gợi ý này nói về từ nào?</div><div class="hintbox">${w.suggest.map(s => `<div>• ${esc(s)}</div>`).join('')}</div>`;
  } else if (kind === 'audio') {
    q = `<div class="q-lbl">Nghe và chọn từ đúng</div><button class="mic" id="play" aria-label="Nghe lại">🔊</button>`;
  }
  body.innerHTML = `<div class="g-q">${q}<div class="choices">${opts
    .map((o, i) => `<button class="choice ${asVi ? '' : 'en'}" data-i="${i}"><span class="k">${i + 1}</span>${esc(asVi ? shortVi(o) : o.word)}</button>`)
    .join('')}</div></div>`;
  if (kind === 'audio') {
    Speech.speak(w.word);
    $('#play', body)!.onclick = () => Speech.speak(w.word);
  }
  let done = false;
  const answer = (i: number) => {
    if (done || !opts[i]) return;
    done = true;
    const ok = opts[i].id === w.id;
    $$<HTMLButtonElement>('.choice', body).forEach((b, k) => {
      b.disabled = true;
      if (opts[k].id === w.id) b.classList.add('right');
      else if (k === i) b.classList.add('wrong');
    });
    gameAnswer(w, ok);
    feedback(body, w, ok);
  };
  body.querySelector('.choices')!.addEventListener('click', e => {
    const b = (e.target as Element).closest<HTMLElement>('.choice');
    if (b && b.dataset.i !== undefined) answer(+b.dataset.i);
  });
  S.onKey = e => {
    if (/^[1-4]$/.test(e.key)) answer(+e.key - 1);
  };
}

function typeRound(body: HTMLElement, w: WordItem, html: string, opts: { extraBtns?: string } = {}): HTMLInputElement {
  body.innerHTML = `<div class="g-q">${html}
    <input type="text" class="type-in" id="g-in" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Câu trả lời">
    <div class="row" style="justify-content:center">${opts.extraBtns || ''}<button class="btn sm" id="g-hint">Gợi ý 1 chữ <span class="kbd">Shift</span></button><button class="btn sm" id="g-skip">Không biết</button><button class="btn primary" id="g-ok">Kiểm tra <span class="kbd">Enter</span></button></div></div>`;
  const inp = $<HTMLInputElement>('#g-in', body)!;
  setTimeout(() => inp.focus(), 30);
  let hints = 0;
  let done = false;
  inp.addEventListener('input', () => liveCheck(inp, w.word));
  const hint = () => {
    if (done) return;
    hints++;
    hintLetter(inp, w.word);
  };
  shiftTapWatcher(hint);
  $('#g-hint', body)!.onclick = hint;
  const submit = (skip = false) => {
    if (done) return;
    const v = inp.value;
    if (!skip && !v.trim()) {
      inp.focus();
      return;
    }
    done = true;
    inp.disabled = true;
    $$<HTMLButtonElement>('.g-q .btn', body).forEach(b => {
      b.disabled = true;
    });
    const ok = !skip && norm(v) === norm(w.word) && hints < Math.max(2, Math.ceil(w.word.length / 2));
    gameAnswer(w, ok);
    feedback(body, w, ok, ok ? (hints ? `(dùng ${hints} gợi ý)` : '') : v ? `Bạn gõ: <s>${esc(v)}</s>` : '');
  };
  $('#g-ok', body)!.onclick = () => submit(false);
  $('#g-skip', body)!.onclick = () => submit(true);
  S.onKey = e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submit(false);
    }
  };
  return inp;
}

function qType(body: HTMLElement, w: WordItem): void {
  typeRound(
    body,
    w,
    `<div class="q-lbl">Gõ từ tiếng Anh</div>${frontPic(w)}<div class="prompt" style="font-size:22px;font-weight:800">${esc(w.vi)}</div>${
      w.pos ? `<span class="pos">${esc(w.pos)}</span>` : ''
    }${clozeHtml(w)}<div class="small muted">${w.word.length} chữ cái · bắt đầu bằng "${esc(w.word[0])}"</div>`,
  );
}

function qListen(body: HTMLElement, w: WordItem): void {
  typeRound(
    body,
    w,
    `<div class="q-lbl">Nghe và viết lại từ</div><button class="mic" id="play" aria-label="Nghe lại">🔊</button><div class="small muted">Bấm loa để nghe lại · <span class="kbd">Ctrl</span> nghe chậm</div>`,
    { extraBtns: `<button class="btn sm" id="slow">🐢 Nghe chậm</button>` },
  );
  Speech.speak(w.word);
  $('#play', body)!.onclick = () => {
    Speech.speak(w.word);
    $<HTMLInputElement>('#g-in', body)?.focus();
  };
  $('#slow', body)!.onclick = () => {
    Speech.speak(w.word, 0.6);
    $<HTMLInputElement>('#g-in', body)?.focus();
  };
  const prev = S.onKey;
  S.onKey = e => {
    if (e.key === 'Control') Speech.speak(w.word, 0.6);
    else if (prev) prev(e);
  };
}

/* ---- speaking ---- */
const SPK: {
  partial: ((t: string) => void) | null;
  final: ((t: string) => void) | null;
  state: ((st: { state: string }) => void) | null;
  bound: boolean;
} = { partial: null, final: null, state: null, bound: false };

function bindDict(): void {
  const d = S.caps.dictation;
  if (!d || SPK.bound) return;
  try {
    d.onPartial(x => SPK.partial && SPK.partial(x.text));
    d.onFinal(x => SPK.final && SPK.final(x.text));
    d.onState(x => SPK.state && SPK.state(x));
    SPK.bound = true;
  } catch {
    // ignore
  }
}

function qSpeak(body: HTMLElement, w: WordItem): void {
  bindDict();
  const d = S.caps.dictation;
  if (!d) {
    toast('Trình duyệt không hỗ trợ micro nhận diện giọng nói.', 'err');
    gameAnswer(w, false);
    feedback(body, w, false);
    return;
  }
  body.innerHTML = `<div class="g-q"><div class="q-lbl">Đọc to từ này</div>
    <div style="font-family:var(--font-word);font-size:46px;font-weight:700;color:var(--word)">${esc(w.word)}</div>
    <div class="meta-row" style="justify-content:center">${w.ipa ? `<span class="ipa">${esc(w.ipa)}</span>` : ''}<button class="btn sm" data-say="${esc(w.word)}">Nghe mẫu</button></div>
    <div class="muted">${esc(w.vi)}</div>
    <button class="mic" id="mic" aria-label="Bắt đầu nói">🎤</button>
    <div class="heard" id="heard"></div><div class="small muted" id="spk-st">Bấm micro rồi đọc từ.</div>
    <div class="row" style="justify-content:center"><button class="btn sm" id="skip">Bỏ qua</button></div></div>`;
  let heard = '';
  let live = false;
  let tries = 0;
  let done = false;
  const mic = $('#mic', body)!;
  const out = $('#heard', body)!;
  const stEl = $('#spk-st', body)!;

  const finish = (ok: boolean) => {
    if (done) return;
    done = true;
    SPK.partial = SPK.final = SPK.state = null;
    if (live) {
      try {
        d.stop();
      } catch {
        // ignore
      }
    }
    gameAnswer(w, ok);
    feedback(body, w, ok, ok ? '' : `Máy nghe được: "${esc(heard.trim() || '…')}"`);
  };
  const check = () => {
    if (norm(heard).includes(norm(w.word))) finish(true);
  };
  SPK.partial = t => {
    out.textContent = (heard + ' ' + t).trim();
  };
  SPK.final = t => {
    heard += ' ' + t;
    out.textContent = heard.trim();
    check();
  };
  SPK.state = ({ state }) => {
    live = state === 'listening';
    mic.classList.toggle('on', live);
    if (!live && !done) {
      tries++;
      if (heard.trim()) {
        stEl.textContent = tries >= 3 ? '' : 'Chưa khớp, thử đọc lại rõ hơn nhé.';
        if (tries >= 3) finish(false);
        heard = '';
      }
    }
  };
  mic.onclick = () => {
    if (live) {
      d.stop().catch(() => {});
      return;
    }
    d.start().catch((e: any) => {
      if (e && e.code === 'not_granted') stEl.textContent = 'Bạn chưa cho phép dùng micro.';
    });
  };
  $('#skip', body)!.onclick = () => finish(false);
  S.cleanup.push(() => {
    SPK.partial = SPK.final = SPK.state = null;
    if (live) {
      try {
        d.stop();
      } catch {
        // ignore
      }
    }
  });
}

/* ---- flashcard ---- */
function runFlash(body: HTMLElement): void {
  const draw = () => {
    if (!G) return;
    S.cleanup.forEach(f => f());
    S.cleanup = [];
    gProgress();
    if (G.i >= G.items.length) return gameEnd(body);
    const w = G.items[G.i];
    body.innerHTML = `<div class="stack" style="gap:16px"><div class="fc-wrap"><div class="fc" id="fcard" tabindex="0" role="button" aria-label="Lật thẻ">
      <div class="fc-face">${frontPic(w)}<div style="font-family:var(--font-word);font-size:46px;font-weight:700;color:var(--word)">${esc(w.word)}</div><div class="meta-row" style="justify-content:center">${w.ipa ? `<span class="ipa">${esc(w.ipa)}</span>` : ''}${sayBtn(w.word)}</div><span class="small muted">Chạm để lật · <span class="kbd">Space</span></span></div>
      <div class="fc-face fc-back"><div style="font-size:24px;font-weight:800">${esc(w.vi)}</div>${w.example ? `<div style="font-family:var(--font-word);font-size:17px">${hl(w.example, [w.word])}</div>` : ''}${w.mnemonic ? `<div class="mnemo small">${esc(w.mnemonic)}</div>` : ''}</div>
    </div></div>
    <div class="row" style="justify-content:center"><button class="btn big" id="no" style="color:var(--danger)">✗ Chưa nhớ <span class="kbd">←</span></button><button class="btn big primary" id="yes">✓ Đã nhớ <span class="kbd">→</span></button></div></div>`;
    const card = $('#fcard', body)!;
    if (S.profile.settings.autoplay) Speech.speak(w.word);
    const flip = () => card.classList.toggle('flip');
    const ans = (ok: boolean) => {
      if (!G) return;
      gameAnswer(w, ok);
      Sfx.play(ok ? 'ok' : 'bad');
      G.i++;
      draw();
    };
    card.onclick = e => {
      if (!(e.target as Element).closest('[data-say]')) flip();
    };
    $('#no', body)!.onclick = () => ans(false);
    $('#yes', body)!.onclick = () => ans(true);
    let x0: number | null = null;
    card.onpointerdown = e => {
      x0 = e.clientX;
    };
    card.onpointerup = e => {
      if (x0 == null) return;
      const dx = e.clientX - x0;
      x0 = null;
      if (Math.abs(dx) > 80) ans(dx > 0);
    };
    S.onKey = e => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        flip();
      } else if (e.key === 'ArrowRight' || e.key === '2') ans(true);
      else if (e.key === 'ArrowLeft' || e.key === '1') ans(false);
    };
  };
  draw();
}

/* ---- matching ---- */
function runMatch(body: HTMLElement): void {
  if (!G) return;
  const per = 6;
  const rounds: WordItem[][] = [];
  for (let i = 0; i < G.items.length; i += per) {
    const r = G.items.slice(i, i + per);
    if (r.length >= 3) rounds.push(r);
  }
  if (!rounds.length) rounds.push(G.items);
  G.total = rounds.reduce((a, r) => a + r.length, 0);
  let ri = 0;
  const t0 = now();
  let tick: ReturnType<typeof setInterval> | undefined;

  const drawRound = () => {
    const ws = rounds[ri];
    let sel: HTMLElement | null = null;
    const missed = new Set<string>();
    let left = ws.length;
    const L = shuffle(ws);
    const R = shuffle(ws);
    body.innerHTML = `<div class="stack"><div class="row between"><span class="muted small">Vòng ${ri + 1}/${rounds.length} · chọn một từ rồi chọn nghĩa của nó</span><span class="g-score" id="m-time">0s</span></div>
      <div class="match"><div class="col">${L.map(w => `<button class="mt en" data-side="L" data-id="${esc(w.id)}">${esc(w.word)}</button>`).join('')}</div>
      <div class="col">${R.map(w => `<button class="mt" data-side="R" data-id="${esc(w.id)}">${esc(shortVi(w))}</button>`).join('')}</div></div></div>`;
    if (tick) clearInterval(tick);
    tick = setInterval(() => {
      const el = $('#m-time');
      if (el) el.textContent = Math.round((now() - t0) / 1000) + 's';
    }, 500);
    S.cleanup.push(() => {
      if (tick) clearInterval(tick);
    });
    body.querySelector('.match')!.addEventListener('click', e => {
      const b = (e.target as Element).closest<HTMLElement>('.mt');
      if (!b || b.classList.contains('right')) return;
      if (!sel || sel.dataset.side === b.dataset.side) {
        $$('.mt.sel', body).forEach(x => x.classList.remove('sel'));
        sel = b;
        b.classList.add('sel');
        if (b.dataset.side === 'L') Speech.speak(b.textContent || '');
        return;
      }
      const a = sel;
      sel = null;
      a.classList.remove('sel');
      if (a.dataset.id === b.dataset.id) {
        a.classList.add('right');
        b.classList.add('right');
        Sfx.play('ok');
        const w = S.words.get(a.dataset.id || '');
        if (w && G) {
          gameAnswer(w, !missed.has(w.id));
          G.i++;
          gProgress();
        }
        if (--left === 0) {
          ri++;
          setTimeout(() => {
            if (ri < rounds.length) drawRound();
            else {
              if (tick) clearInterval(tick);
              gameEnd(body, `Hoàn thành trong ${Math.round((now() - t0) / 1000)} giây`);
            }
          }, 450);
        }
      } else {
        Sfx.play('bad');
        [a, b].forEach(x => {
          x.classList.add('wrong');
          setTimeout(() => x.classList.remove('wrong'), 400);
        });
        if (a.dataset.id) missed.add(a.dataset.id);
        if (b.dataset.id) missed.add(b.dataset.id);
      }
    });
  };
  drawRound();
}

/* ---- flappy word ---- */
function runFlappy(body: HTMLElement): void {
  if (!G) return;
  body.style.padding = '10px';
  body.innerHTML = `<div class="canvas-wrap" id="fw"><canvas id="fcv"></canvas><div class="flappy-hud"><div><div class="small" style="color:#cfe3ef">Bay qua cửa có từ tiếng Anh mang nghĩa:</div><div class="q" id="fq"></div></div><div class="lives" id="fl"></div></div></div>
    <p class="small muted" style="text-align:center;margin-top:8px">Nhấn <span class="kbd">Space</span>, click hoặc chạm vào khung để vỗ cánh. Chạm cột hoặc vào sai cửa mất 1 tim.</p>`;
  const wrap = $('#fw', body)!;
  const cv = $<HTMLCanvasElement>('#fcv', body)!;
  const ctx = cv.getContext('2d')!;
  const H = 460;
  const GROUND = 40;
  const PIPE = 78;
  const GAP = 120;
  const SPEED = 125;
  const GRAV = 1250;
  const FLAP = -390;
  const SPACING = 360;
  let W = 600;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const size = () => {
    W = Math.max(300, wrap.clientWidth);
    cv.width = W * dpr;
    cv.height = H * dpr;
    cv.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  size();
  const ro = new ResizeObserver(size);
  ro.observe(wrap);
  const g1 = (H - GROUND) * 0.29;
  const g2 = (H - GROUND) * 0.73;
  const bird = { x: Math.min(120, W * 0.24), y: (g1 + g2) / 2, vy: 0, r: 15, inv: 0 };
  const cols = G.items.map((w, i) => {
    const d = wordDistractors(w, 1)[0];
    const top = Math.random() < 0.5;
    const other = d ? d.word : '???';
    return {
      x: W + 160 + i * SPACING,
      w,
      top: top ? w.word : other,
      bot: top ? other : w.word,
      correctTop: top,
      judged: false,
      done: false,
      collided: false,
      chosenTop: false,
    };
  });
  const clouds = Array.from({ length: 6 }, () => ({
    x: Math.random() * 1200,
    y: 30 + Math.random() * 160,
    s: 0.6 + Math.random() * 0.8,
  }));
  let lives = 3;
  let started = false;
  let over = false;
  let last = performance.now();
  let raf = 0;
  let tAll = 0;

  const current = () => cols.find(c => !c.judged);
  const hud = () => {
    const c = current();
    const fq = $('#fq', body);
    const fl = $('#fl', body);
    if (fq) fq.textContent = c ? `${shortVi(c.w)} ${c.w.emoji || ''}` : '';
    if (fl) fl.textContent = '❤️'.repeat(Math.max(0, lives)) + '🤍'.repeat(3 - Math.max(0, lives));
  };
  const finish = () => {
    if (over) return;
    over = true;
    cols.forEach(c => {
      if (!c.judged) {
        c.judged = true;
        gameAnswer(c.w, false);
      }
    });
    setTimeout(() => {
      cancelAnimationFrame(raf);
      gameEnd(body, lives > 0 ? 'Bay về đích an toàn!' : 'Hết tim mất rồi!');
    }, 700);
  };
  const hit = () => {
    if (bird.inv > 0) return false;
    lives--;
    bird.inv = 1.3;
    Sfx.play('bad');
    hud();
    if (lives <= 0) finish();
    return true;
  };
  const flap = () => {
    if (over) return;
    started = true;
    bird.vy = FLAP;
    Sfx.play('flap');
  };

  function step(dt: number) {
    tAll += dt;
    clouds.forEach(c => {
      c.x -= SPEED * 0.25 * c.s * dt;
      if (c.x < -120) c.x = W + 100;
    });
    if (!started) {
      bird.y = (g1 + g2) / 2 + Math.sin(tAll * 4) * 6;
      return;
    }
    if (over) {
      bird.vy += GRAV * dt;
      bird.y = Math.min(H - GROUND - bird.r, bird.y + bird.vy * dt);
      return;
    }
    bird.vy += GRAV * dt;
    bird.y += bird.vy * dt;
    bird.inv = Math.max(0, bird.inv - dt);
    if (bird.y + bird.r > H - GROUND) {
      bird.y = H - GROUND - bird.r;
      bird.vy = FLAP * 0.9;
      hit();
    }
    if (bird.y - bird.r < 0) {
      bird.y = bird.r;
      bird.vy = 20;
    }
    for (const c of cols) {
      c.x -= SPEED * dt;
      if (c.done) continue;
      const inX = bird.x + bird.r > c.x && bird.x - bird.r < c.x + PIPE;
      if (inX && !c.judged) {
        const inTop = bird.y - bird.r > g1 - GAP / 2 && bird.y + bird.r < g1 + GAP / 2;
        const inBot = bird.y - bird.r > g2 - GAP / 2 && bird.y + bird.r < g2 + GAP / 2;
        if (!inTop && !inBot) {
          if (hit()) c.collided = true;
        }
      }
      if (!c.judged && bird.x > c.x + PIPE / 2) {
        c.judged = true;
        const top = Math.abs(bird.y - g1) < Math.abs(bird.y - g2);
        const ok = !c.collided && top === c.correctTop;
        if (!ok && !c.collided) hit();
        c.chosenTop = top;
        if (ok) Sfx.play('ok');
        gameAnswer(c.w, ok);
        if (G) G.i++;
        gProgress();
        hud();
      }
      if (c.x + PIPE < bird.x - bird.r) c.done = true;
    }
    if (cols.every(c => c.judged) && !over) finish();
  }

  function pill(text: string, x: number, y: number, state: string) {
    ctx.font = '700 15px "Be Vietnam Pro", system-ui, sans-serif';
    const t = text.length > 18 ? text.slice(0, 17) + '…' : text;
    const tw = ctx.measureText(t).width + 22;
    ctx.fillStyle = state === 'ok' ? '#2fbf62' : state === 'bad' ? '#e5484d' : state === 'cur' ? '#ffffff' : 'rgba(255,255,255,.75)';
    const h = 30;
    const r = 15;
    const x0 = x - tw / 2;
    const y0 = y - h / 2;
    ctx.beginPath();
    ctx.moveTo(x0 + r, y0);
    ctx.arcTo(x0 + tw, y0, x0 + tw, y0 + h, r);
    ctx.arcTo(x0 + tw, y0 + h, x0, y0 + h, r);
    ctx.arcTo(x0, y0 + h, x0, y0, r);
    ctx.arcTo(x0, y0, x0 + tw, y0, r);
    ctx.fill();
    ctx.fillStyle = state === 'ok' || state === 'bad' ? '#fff' : '#0e1a24';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(t, x, y + 1);
  }

  function draw() {
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#0f2f47');
    sky.addColorStop(1, '#2d6f86');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.12)';
    clouds.forEach(c => {
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, 50 * c.s, 16 * c.s, 0, 0, Math.PI * 2);
      ctx.ellipse(c.x + 30 * c.s, c.y - 8 * c.s, 30 * c.s, 14 * c.s, 0, 0, Math.PI * 2);
      ctx.fill();
    });
    const cur = current();
    for (const c of cols) {
      if (c.x > W + 40 || c.x + PIPE < -200) continue;
      const pg = ctx.createLinearGradient(c.x, 0, c.x + PIPE, 0);
      pg.addColorStop(0, '#3e9e2a');
      pg.addColorStop(0.5, '#6ad13f');
      pg.addColorStop(1, '#2f7d1f');
      ctx.fillStyle = pg;
      const segs: [number, number][] = [
        [0, g1 - GAP / 2],
        [g1 + GAP / 2, g2 - GAP / 2],
        [g2 + GAP / 2, H - GROUND],
      ];
      segs.forEach(([a, b]) => {
        ctx.fillRect(c.x, a, PIPE, b - a);
        ctx.fillStyle = '#245f17';
        if (a > 0) ctx.fillRect(c.x - 5, a, PIPE + 10, 12);
        if (b < H - GROUND) ctx.fillRect(c.x - 5, b - 12, PIPE + 10, 12);
        ctx.fillStyle = pg;
      });
      const st = (isTop: boolean) =>
        c.judged ? (isTop === c.correctTop ? 'ok' : c.chosenTop === isTop ? 'bad' : 'dim') : c === cur ? 'cur' : 'dim';
      pill(c.top, c.x + PIPE / 2, g1, st(true));
      pill(c.bot, c.x + PIPE / 2, g2, st(false));
    }
    ctx.fillStyle = '#5b3d22';
    ctx.fillRect(0, H - GROUND, W, GROUND);
    ctx.fillStyle = '#7bc043';
    ctx.fillRect(0, H - GROUND, W, 8);
    ctx.save();
    ctx.translate(bird.x, bird.y);
    ctx.rotate(clamp(bird.vy / 700, -0.5, 0.9));
    ctx.globalAlpha = bird.inv > 0 && Math.floor(tAll * 12) % 2 ? 0.35 : 1;
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath();
    ctx.arc(0, 0, bird.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffb000';
    ctx.beginPath();
    ctx.ellipse(-4, 3 + Math.sin(tAll * 20) * 3, 9, 5, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(6, -5, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(7.5, -5, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff6a3d';
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(22, 3);
    ctx.lineTo(12, 7);
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
    if (!started) {
      ctx.fillStyle = 'rgba(8,16,24,.55)';
      ctx.fillRect(0, H / 2 + 50, W, 46);
      ctx.fillStyle = '#fff';
      ctx.font = '800 18px "Be Vietnam Pro", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Chạm hoặc nhấn Space để bắt đầu', W / 2, H / 2 + 74);
    }
  }

  const frame = (t: number) => {
    const dt = Math.min(0.033, (t - last) / 1000);
    last = t;
    step(dt);
    draw();
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  const pd = (e: Event) => {
    e.preventDefault();
    flap();
  };
  wrap.addEventListener('pointerdown', pd);
  S.onKey = e => {
    if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w') {
      e.preventDefault();
      flap();
    }
  };
  hud();
  S.cleanup.push(() => {
    cancelAnimationFrame(raf);
    ro.disconnect();
    wrap.removeEventListener('pointerdown', pd);
  });
}

/* ---- monkey rescue (hangman) ---- */
const MK: { guess: ((l: string) => void) | null; hint: (() => void) | null } = { guess: null, hint: null };
function runMonkey(body: HTMLElement): void {
  const MAX = 6;
  body.addEventListener('click', e => {
    const b = (e.target as Element).closest<HTMLElement>('[data-l]');
    if (b && b.dataset.l && MK.guess) {
      MK.guess(b.dataset.l);
      return;
    }
    if ((e.target as Element).closest('#mk-hint') && MK.hint) MK.hint();
  });
  const round = () => {
    if (!G) return;
    S.cleanup.forEach(f => f());
    S.cleanup = [];
    S.onKey = null;
    gProgress();
    if (G.i >= G.items.length) return gameEnd(body);
    const w = G.items[G.i];
    const word = w.word;
    const letters = new Set(word.toLowerCase().replace(/[^a-z]/g, '').split(''));
    const got = new Set<string>();
    let miss = 0;
    let done = false;

    const scene = (state: string) => {
      const my = state === 'win' ? 44 : state === 'lose' ? 222 : 70 + miss * 21;
      const cs = 40 + miss * 4;
      return `<svg class="scene" viewBox="0 0 520 260" role="img" aria-label="Chú khỉ đang treo trên dây, còn ${MAX - miss} lượt">
        <rect width="520" height="260" fill="#11303f"/>
        <circle cx="450" cy="46" r="22" fill="#ffe08a" opacity=".9"/>
        <path d="M0 40 Q120 20 300 36" stroke="#6b4a2b" stroke-width="16" fill="none" stroke-linecap="round"/>
        <circle cx="70" cy="28" r="34" fill="#2f6b3a"/><circle cx="130" cy="20" r="26" fill="#3a8247"/>
        ${state === 'win' ? '' : `<line x1="260" y1="34" x2="260" y2="${my - 18}" stroke="#c9a46a" stroke-width="4" stroke-dasharray="${miss > 3 ? '6 4' : '0'}"/>`}
        <rect y="206" width="520" height="54" fill="#1f6f8b"/><path d="M0 214 q20 -8 40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0" stroke="#5fb4cf" stroke-width="3" fill="none"/>
        <text x="${state === 'win' ? 300 : 260}" y="${my}" font-size="44" text-anchor="middle" dominant-baseline="middle">🐒</text>
        ${state === 'win' ? '<text x="345" y="40" font-size="30" text-anchor="middle">🍌</text>' : ''}
        ${state === 'lose' ? '<text x="260" y="214" font-size="40" text-anchor="middle">💦</text>' : ''}
        <text x="${310 - miss * 6}" y="226" font-size="${cs}" text-anchor="middle" dominant-baseline="middle">🐊</text>
      </svg>`;
    };
    const slots = (reveal: boolean) =>
      [...word]
        .map(c =>
          /[a-z]/i.test(c)
            ? `<span>${reveal || got.has(c.toLowerCase()) ? esc(c) : '&nbsp;'}</span>`
            : `<span class="sp">${esc(c === ' ' ? '' : c)}</span>`,
        )
        .join('');
    const tried = new Set<string>();
    const draw = (state: string) => {
      body.innerHTML = `<div class="g-q">${scene(state)}
        <div class="row" style="justify-content:center">${w.emoji ? `<span style="font-size:28px">${esc(w.emoji)}</span>` : ''}<b style="font-size:19px">${esc(w.vi)}</b>${w.pos ? `<span class="pos">${esc(w.pos)}</span>` : ''}</div>
        <div class="monkey-word">${slots(state === 'lose')}</div>
        <div class="small muted">Còn ${MAX - miss} lượt sai · ${word.replace(/[^a-z]/gi, '').length} chữ cái</div>
        ${
          state
            ? ''
            : `<div class="kb">${'abcdefghijklmnopqrstuvwxyz'
                .split('')
                .map(
                  l =>
                    `<button data-l="${l}" class="${tried.has(l) ? (letters.has(l) ? 'hit' : 'miss') : ''}" ${tried.has(l) ? 'disabled' : ''}>${l}</button>`,
                )
                .join('')}</div>
        <div class="row" style="justify-content:center"><button class="btn sm" id="mk-hint" ${miss >= MAX - 1 ? 'disabled' : ''}>Mở 1 chữ (mất 1 lượt)</button><button class="btn sm" data-say="${esc(word)}">🔊 Nghe từ</button></div>`
        }</div>`;
    };
    const feedbackMonkey = (win: boolean) => {
      const fb = document.createElement('div');
      fb.className = 'stack';
      fb.style.marginTop = '14px';
      fb.innerHTML = `<div class="verdict ${win ? 'ok' : 'no'}">${win ? 'Khỉ đã được cứu! 🍌' : 'Ôi không, cá sấu đớp mất rồi!'}</div>${miniCard(w)}<div class="row" style="justify-content:center"><button class="btn primary" id="mk-next">Từ tiếp theo <span class="kbd">Enter</span></button></div>`;
      body.appendChild(fb);
      if (win) Sfx.play('win');
      Speech.speak(word);
      const go = () => {
        if (G) G.i++;
        round();
      };
      $('#mk-next', body)!.onclick = go;
      const t = now();
      S.onKey = e => {
        if (e.key === 'Enter' && now() - t > 300) go();
      };
    };
    const guess = (l: string) => {
      if (done || tried.has(l)) return;
      tried.add(l);
      if (letters.has(l)) {
        got.add(l);
        Sfx.play('ok');
      } else {
        miss++;
        Sfx.play('bad');
      }
      const win = [...letters].every(x => got.has(x));
      if (win || miss >= MAX) {
        done = true;
        draw(win ? 'win' : 'lose');
        gameAnswer(w, win && miss < 3);
        feedbackMonkey(win);
        return;
      }
      draw('');
    };
    draw('');
    MK.guess = guess;
    MK.hint = () => {
      if (done) return;
      const rest = [...letters].filter(x => !got.has(x));
      if (rest.length > 1 && miss < MAX - 1) {
        const l = rest[(Math.random() * rest.length) | 0];
        tried.add(l);
        got.add(l);
        miss++;
        draw('');
      }
    };
    S.onKey = e => {
      if (/^[a-z]$/i.test(e.key) && !e.ctrlKey && !e.metaKey) guess(e.key.toLowerCase());
    };
  };
  round();
}

/* ---- sentence writing (AI graded) ---- */
function runSentence(body: HTMLElement): void {
  const round = () => {
    if (!G) return;
    S.onKey = null;
    gProgress();
    if (G.i >= G.items.length) return gameEnd(body);
    const w = G.items[G.i];
    body.innerHTML = `<div class="stack">
      <div class="q-lbl eyebrow">Viết một câu tiếng Anh có dùng từ</div>
      <div class="row"><b style="font-family:var(--font-word);font-size:34px;color:var(--word)">${esc(w.word)}</b>${sayBtn(w.word)}${w.pos ? `<span class="pos">${esc(w.pos)}</span>` : ''}</div>
      <div><b>${esc(w.vi)}</b></div>
      <details><summary class="small muted" style="cursor:pointer">Xem gợi ý cụm từ</summary><ul class="clean small" style="margin-top:6px">${(w.collocations || []).slice(0, 4).map(c => `<li>${hl(c.en, [w.word])} <span class="muted">(${esc(c.vi)})</span></li>`).join('')}</ul></details>
      <textarea id="sen" rows="3" placeholder="Ví dụ: We always have breakfast on the ${esc(w.word)} in summer." style="font-family:var(--font-word);font-size:17px"></textarea>
      <div class="row" style="justify-content:flex-end"><button class="btn sm" id="sk">Bỏ qua</button><button class="btn primary" id="grade">Chấm điểm <span class="kbd">Ctrl+Enter</span></button></div>
      <div id="res"></div></div>`;
    const ta = $<HTMLTextAreaElement>('#sen', body)!;
    setTimeout(() => ta.focus(), 30);
    const next = () => {
      if (G) G.i++;
      round();
    };
    $('#sk', body)!.onclick = () => {
      gameAnswer(w, false);
      next();
    };
    const grade = async () => {
      const s = ta.value.trim();
      if (s.split(/\s+/).length < 3) {
        toast('Viết một câu hoàn chỉnh nhé (ít nhất 3 từ).', 'err');
        return;
      }
      const btn = $<HTMLButtonElement>('#grade', body)!;
      btn.disabled = true;
      btn.innerHTML = '<span class="spin"></span> AI đang chấm…';
      try {
        const r = await aiGrade(w, s);
        const score = clamp(+r.score || 0, 0, 10);
        const ok = score >= 7 && r.uses_word !== false;
        gameAnswer(w, ok);
        Sfx.play(ok ? 'ok' : 'bad');
        const res = $('#res', body)!;
        res.innerHTML = `<div class="stack">
          <div class="verdict ${ok ? 'ok' : 'no'}"><span style="font-size:22px">${score}/10</span> <span></span></div>
          ${r.corrected && norm(r.corrected) !== norm(s) ? `<div><div class="eyebrow">Câu đã sửa</div><div style="font-family:var(--font-word);font-size:17px"></div></div>` : ''}
          ${r.better ? `<div><div class="eyebrow">Cách nói tự nhiên hơn</div><div class="row"><span style="font-family:var(--font-word);font-size:17px" class="bt"></span></div></div>` : ''}
          <div class="row" style="justify-content:flex-end"><button class="btn primary" id="nx">Câu tiếp theo <span class="kbd">Enter</span></button></div></div>`;
        res.querySelector('.verdict span:last-child')!.textContent = r.feedback || '';
        const cor = res.querySelector('.eyebrow + div');
        if (cor && r.corrected && norm(r.corrected) !== norm(s)) cor.textContent = r.corrected;
        const bt = res.querySelector('.bt');
        if (bt && r.better) {
          bt.textContent = r.better;
          bt.insertAdjacentHTML('afterend', sayBtn(r.better));
        }
        ta.disabled = true;
        btn.remove();
        $('#sk', body)?.remove();
        $('#nx', body)!.onclick = next;
        const t = now();
        S.onKey = e => {
          if (e.key === 'Enter' && now() - t > 300) {
            e.preventDefault();
            next();
          }
        };
      } catch (e: any) {
        btn.disabled = false;
        btn.innerHTML = 'Chấm điểm';
        if (!e?.code) toast('AI chưa chấm được, thử lại nhé.', 'err');
      }
    };
    $('#grade', body)!.onclick = grade;
    S.onKey = e => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        grade();
      }
    };
  };
  round();
}

/* ---- end screen ---- */
function gameEnd(body: HTMLElement, note = ''): void {
  if (!G) return;
  S.cleanup.forEach(f => f());
  S.cleanup = [];
  S.onKey = null;
  S.busy = false;
  body = $('#g-body') || body;
  const total = G.total || G.items.length;
  const acc = total ? G.ok / total : 0;
  const coins = Math.round(G.reward * acc) + (G.ok === total && total ? 5 : 0);
  addCoins(coins);
  if (acc >= 0.8) {
    Sfx.play('win');
    celebrate();
  }
  const pb = $('#g-prog');
  if (pb) pb.style.width = '100%';
  const wrong = G.wrong.map(id => S.words.get(id)).filter((w): w is WordItem => !!w);
  body.innerHTML = `<div class="done-card">
    <div class="big-n">${G.ok}/${total}</div><h2>${acc >= 0.9 ? 'Xuất sắc!' : acc >= 0.7 ? 'Làm tốt lắm!' : acc >= 0.4 ? 'Cố thêm chút nữa!' : 'Đừng nản, ôn lại nhé!'}</h2>
    <p class="muted">${note ? esc(note) + ' · ' : ''}Nhận <b style="color:var(--coin)">+${coins} $</b>${G.ok === total && total ? ' (gồm thưởng tuyệt đối +5 $)' : ''}</p>
    ${
      wrong.length
        ? `<div class="stack" style="align-items:center"><span class="small muted">Từ cần xem lại</span><div class="word-chips" style="justify-content:center">${wrong
            .map(w => `<button class="wchip" data-open="${esc(w.id)}"><b>${esc(w.word)}</b><span>${esc(shortVi(w))}</span></button>`)
            .join('')}</div></div>`
        : ''
    }
    <div class="row" style="justify-content:center"><button class="btn primary" id="again">Chơi lại</button><button class="btn" id="other">Chọn game khác</button><a class="btn ghost" href="#study">Ôn tập</a></div></div>`;
  body.addEventListener('click', e => {
    const o = (e.target as Element).closest<HTMLElement>('[data-open]');
    if (o && o.dataset.open) openWord(o.dataset.open);
  });
  const type = G.type;
  $('#again', body)!.onclick = () => startGame(type);
  $('#other', body)!.onclick = () => render();
  S.onKey = e => {
    if (e.key === 'Enter') startGame(type);
  };
}

/* ---- collocation game ---- */
const PREPS = ['in', 'on', 'at', 'for', 'with', 'to', 'of', 'by', 'from', 'about', 'into', 'over', 'under', 'up', 'out', 'off'];
const COMMON_V = ['make', 'do', 'take', 'have', 'give', 'get', 'put', 'keep', 'catch', 'pay', 'run', 'hold', 'set', 'break', 'come', 'go', 'raise', 'reach'];

function collocQuestions(items: WordItem[]) {
  const qs: { w: WordItem; c: WordItem['collocations'][number]; tg: NonNullable<ReturnType<typeof collocTarget>>; opts?: string[] }[] = [];
  for (const w of items) {
    const cs = (w.collocations || [])
      .map(c => ({ c, tg: collocTarget(c, w) }))
      .filter((x): x is { c: typeof x.c; tg: NonNullable<typeof x.tg> } => !!x.tg);
    if (!cs.length) continue;
    const pref = cs.filter(x => x.c.diff);
    const { c, tg } = (pref.length ? pref : cs)[(Math.random() * (pref.length || cs.length)) | 0];
    qs.push({ w, c, tg });
  }
  const allAns = qs.map(q => q.tg.answer.toLowerCase());
  for (const q of qs) {
    const a = q.tg.answer.toLowerCase();
    let pool = PREPS.includes(a) ? PREPS : COMMON_V.includes(a) ? COMMON_V : [...allAns, ...COMMON_V];
    pool = [...new Set(pool.filter(x => x !== a && !q.c.en.toLowerCase().split(/\s+/).includes(x)))];
    q.opts = shuffle([q.tg.answer, ...pick(pool, 3)]);
  }
  return qs;
}

function runColloc(body: HTMLElement): void {
  if (!G) return;
  const qs = collocQuestions(G.items);
  G.total = qs.length;
  G.items = qs.map(q => q.w);
  if (!qs.length) {
    body.innerHTML = '<div class="empty">Chưa có từ nào có collocation. Hãy tạo thẻ bằng AI để có collocation.</div>';
    return;
  }
  const draw = () => {
    if (!G) return;
    S.cleanup.forEach(f => f());
    S.cleanup = [];
    S.onKey = null;
    gProgress();
    if (G.i >= qs.length) return gameEnd(body);
    const q = qs[G.i];
    const opts = q.opts || [];
    const shown = q.tg.toks.map((tk, i) => (i === q.tg.i ? '<span class="blank"></span>' : esc(tk))).join(' ');
    body.innerHTML = `<div class="g-q"><div class="q-lbl">Chọn từ đi kèm đúng</div><div class="cloze" style="font-size:28px">${shown}</div><div class="prompt" style="font-weight:700">${esc(q.c.vi)}</div>
      ${q.c.diff ? '<div class="small" style="color:var(--warn)">Bẫy: dịch từng chữ từ tiếng Việt sẽ sai</div>' : ''}
      <div class="choices">${opts.map((o, i) => `<button class="choice en" data-i="${i}"><span class="k">${i + 1}</span>${esc(o)}</button>`).join('')}</div></div>`;
    let done = false;
    const answer = (i: number) => {
      if (done || !opts[i]) return;
      done = true;
      const ok = looseEq(opts[i], q.tg.answer);
      $$<HTMLButtonElement>('.choice', body).forEach((b, k) => {
        b.disabled = true;
        if (looseEq(opts[k], q.tg.answer)) b.classList.add('right');
        else if (k === i) b.classList.add('wrong');
      });
      gameAnswer(q.w, ok);
      feedback(body, q.w, ok, `<b>${hl(q.c.en, [q.w.word])}</b>${q.c.note ? ' · ' + esc(q.c.note) : ''}`);
    };
    body.querySelector('.choices')!.addEventListener('click', e => {
      const b = (e.target as Element).closest<HTMLElement>('.choice');
      if (b && b.dataset.i !== undefined) answer(+b.dataset.i);
    });
    S.onKey = e => {
      if (/^[1-4]$/.test(e.key)) answer(+e.key - 1);
    };
  };
  G.next = draw;
  draw();
}

/* ---- interleaved grammar drill ---- */
function runGram(body: HTMLElement): void {
  if (!G) return;
  const gws = shuffle(gamePool('grammar', G.filter));
  const exerciseMap = new Map(gws.map(w => [w, grammarExercises(w)]));
  const qs: { w: WordItem; ex: WordItem['exercises'][number] }[] = [];
  let round = 0;
  const target = Math.max(1, G.limit || 10);
  while (qs.length < target && [...exerciseMap.values()].some(exercises => exercises.length > round)) {
    for (const w of gws) {
      if (qs.length >= target) break;
      const exercises = exerciseMap.get(w) || [];
      const ex = exercises[(round + (w.asp?.gexi || 0)) % exercises.length];
      if (round < exercises.length) qs.push({ w, ex });
    }
    round++;
  }
  G.total = qs.length;
  G.items = qs.map(q => q.w);
  const draw = () => {
    if (!G) return;
    S.cleanup.forEach(f => f());
    S.cleanup = [];
    S.onKey = null;
    gProgress();
    if (G.i >= qs.length) return gameEnd(body);
    const { w, ex } = qs[G.i];
    const isMcq = ex.kind === 'mcq' && (ex.options || []).length >= 2;
    const long = ex.kind === 'fix' || ex.kind === 'transform';
    body.innerHTML = `<div class="g-q"><div class="q-lbl">Câu ${G.i + 1} · trộn nhiều cấu trúc</div><div class="cloze" style="text-align:left;width:100%">${esc(ex.q).replace(/_{2,}/g, '<span class="blank"></span>')}</div>
      ${
        isMcq
          ? `<div class="choices">${shuffle(ex.options).map((o, i) => `<button class="choice" data-o="${esc(o)}"><span class="k">${i + 1}</span>${esc(o)}</button>`).join('')}</div>`
          : `${
              long
                ? '<textarea id="g-in" rows="2" class="type-in" style="font-size:18px!important;text-align:left"></textarea>'
                : '<input type="text" class="type-in" id="g-in" autocomplete="off" autocapitalize="off" spellcheck="false">'
            }<div class="row" style="justify-content:center"><button class="btn sm" id="g-skip">Không biết</button><button class="btn primary" id="g-ok">Kiểm tra <span class="kbd">Enter</span></button></div>`
      }</div>`;
    let done = false;
    const finish = (ok: boolean, val: string) => {
      if (done) return;
      done = true;
      gameAnswer(w, ok);
      feedback(
        body,
        w,
        ok,
        `${!ok && val ? `Bạn: <s>${esc(val)}</s> · ` : ''}Đáp án: <b>${esc(ex.answer)}</b>${
          ex.explain ? `<div class="small" style="font-weight:500;width:100%">${esc(ex.explain)}</div>` : ''
        }<div class="small muted" style="width:100%">Chủ điểm: ${esc(w.topic || w.word)}</div>`,
      );
    };
    if (isMcq) {
      const bs = $$<HTMLButtonElement>('.choice', body);
      const pickO = (b: HTMLButtonElement) => {
        bs.forEach(x => {
          x.disabled = true;
          if (looseEq(x.dataset.o, ex.answer)) x.classList.add('right');
          else if (x === b) x.classList.add('wrong');
        });
        finish(looseEq(b.dataset.o, ex.answer), b.dataset.o || '');
      };
      body.querySelector('.choices')!.addEventListener('click', e => {
        const b = (e.target as Element).closest<HTMLButtonElement>('.choice');
        if (b) pickO(b);
      });
      S.onKey = e => {
        if (/^[1-4]$/.test(e.key) && bs[+e.key - 1]) pickO(bs[+e.key - 1]);
      };
    } else {
      const inp = $<HTMLInputElement | HTMLTextAreaElement>('#g-in', body)!;
      setTimeout(() => inp.focus(), 30);
      const sub = (skip = false) => {
        const v = skip ? '' : inp.value;
        if (!skip && !v.trim()) return;
        inp.disabled = true;
        finish(!skip && [ex.answer, ...(ex.accept || [])].some(a => looseEq(v, a)), v);
      };
      $('#g-ok', body)!.onclick = () => sub(false);
      $('#g-skip', body)!.onclick = () => sub(true);
      if (long) {
        inp.addEventListener('keydown', e => {
          if ((e as KeyboardEvent).key === 'Enter' && !(e as KeyboardEvent).shiftKey) {
            e.preventDefault();
            sub(false);
          }
        });
      } else {
        S.onKey = e => {
          if (e.key === 'Enter') {
            e.preventDefault();
            sub(false);
          }
        };
      }
    }
  };
  G.next = draw;
  draw();
}

/* ---- paragraph writing: highest involvement load ---- */
function runEssay(body: HTMLElement): void {
  if (!G) return;
  const ws = G.items.slice(0, 4);
  G.items = ws;
  G.total = ws.length;
  body.innerHTML = `<div class="stack">
    <div class="q-lbl eyebrow">Viết một đoạn ngắn (4–6 câu) dùng cả ${ws.length} ${ws.some(w => typeOf(w) === 'phrase') ? 'mục' : 'từ'} dưới đây</div>
    <div class="word-chips">${ws.map(w => `<span class="wchip" style="cursor:default"><b>${esc(w.word)}</b><span>${esc(shortVi(w))}</span></span>`).join('')}</div>
    <p class="small muted">Viết về chính bạn: công việc, việc học, gia đình, một chuyến đi. Viết đoạn văn buộc bạn chọn nghĩa, chọn cụm đi kèm và ghép câu, nên là hoạt động giúp nhớ từ sâu nhất.</p>
    <textarea id="essay" rows="7" style="font-family:var(--font-word);font-size:17px" placeholder="Last weekend I…"></textarea>
    <div class="row between"><span class="small muted" id="e-count">0 từ</span><button class="btn primary" id="e-go">AI chấm đoạn văn <span class="kbd">Ctrl+Enter</span></button></div>
    <div id="e-res"></div></div>`;
  const ta = $<HTMLTextAreaElement>('#essay', body)!;
  setTimeout(() => ta.focus(), 30);
  ta.addEventListener('input', () => {
    $('#e-count', body)!.textContent = ta.value.trim().split(/\s+/).filter(Boolean).length + ' từ';
  });
  const go = async () => {
    if (!aiOn()) {
      toast('Chưa bật AI trong Cài đặt.', 'err');
      return;
    }
    const text = ta.value.trim();
    if (text.split(/\s+/).length < 25) {
      toast('Viết dài thêm một chút (ít nhất khoảng 25 từ).', 'err');
      return;
    }
    const b = $<HTMLButtonElement>('#e-go', body)!;
    b.disabled = true;
    b.innerHTML = '<span class="spin"></span> AI đang đọc…';
    try {
      const r = await aiComposition(ws, text);
      const used = Array.isArray(r.used) ? r.used : [];
      const comments: { ok: boolean; comment: string }[] = [];
      ws.forEach((w, i) => {
        const u = used[i] || used.find((x: any) => norm(x.word) === norm(w.word)) || {};
        gameAnswer(w, !!u.ok);
        comments.push({ ok: !!u.ok, comment: u.comment || '' });
      });
      const res = $('#e-res', body)!;
      res.innerHTML = `<div class="stack"><div class="verdict ${(+r.score || 0) >= 7 ? 'ok' : 'no'}"><b style="font-size:22px">${clamp(+r.score || 0, 0, 10)}/10</b> <span class="fb"></span></div>
        <div class="stack" style="gap:6px">${ws.map((w, idx) => `<div class="inbox-item"><b>${comments[idx].ok ? '✓' : '✗'} ${esc(w.word)}</b><span class="ctx"></span></div>`).join('')}</div>
        <div><div class="eyebrow">Đoạn văn đã sửa</div><div class="ai-answer cor"></div></div>
        <div class="row" style="justify-content:flex-end"><button class="btn primary" id="e-done">Xem kết quả</button></div></div>`;
      res.querySelector('.fb')!.textContent = r.feedback || '';
      res.querySelector('.cor')!.textContent = r.corrected || text;
      $$('.inbox-item .ctx', res).forEach((el, i) => {
        el.textContent = comments[i].comment;
      });
      ta.disabled = true;
      b.remove();
      if (G) G.i = ws.length;
      $('#e-done', body)!.onclick = () => gameEnd(body, 'Đoạn văn của bạn');
    } catch {
      b.disabled = false;
      b.textContent = 'AI chấm đoạn văn';
      toast('AI chưa chấm được, thử lại nhé.', 'err');
    }
  };
  $('#e-go', body)!.onclick = go;
  S.onKey = e => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      go();
    }
  };
}
