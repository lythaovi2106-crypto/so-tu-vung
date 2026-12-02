import { aiGrade, aiOn } from '../core/ai';
import { FSRS } from '../core/fsrs';
import { GK, INTRO_TIP, MODE_LABEL, isLexical, typeOf } from '../core/sampleData';
import { Sfx, Speech } from '../core/speech';
import {
  S,
  STUDY_PRESET,
  addCoins,
  addLog,
  celebrate,
  counts,
  currentStreak,
  newLeft,
  persistWord,
  saveLog,
  saveProfile,
  scopeLabel,
  scopeOptions,
  setScope,
  setStudyPreset,
  toast,
  today,
  wordsInDeck,
} from '../core/store';
import type { WordItem } from '../core/types';
import { $, $$, MIN, clamp, clone, clozeSplit, dayKey, esc, fmtDue, fmtIvl, hl, looseEq, now, phraseCore, pick, shuffle } from '../core/utils';
import {
  StudySession,
  buildSession,
  cardMode,
  clozeHtml,
  clozeSources,
  collocTarget,
  frontPic,
  hintBlock,
  hintLetter,
  liveCheck,
  memoryHtml,
  openCustomStudy,
  openEditor,
  renderFull,
  sayBtn,
  shiftTapWatcher,
  smartSort,
  wordDistractors,
} from './modals';

/* ================= STUDY (spaced repetition) ================= */
let SESS: StudySession | null = null;

export function viewStudy(main: HTMLElement): void {
  SESS = STUDY_PRESET ? STUDY_PRESET() : buildSession();
  setStudyPreset(null);
  main.innerHTML = `<div class="page narrow" id="study"></div>`;
  nextStudy();
}

function pickNext(): { id: string; intro?: boolean; test?: boolean } | null {
  const sess = SESS;
  if (!sess) return null;
  if (sess.forceNext) {
    const id = sess.forceNext;
    sess.forceNext = null;
    const i = sess.main.findIndex(x => x.id === id);
    return i >= 0 ? sess.main.splice(i, 1)[0] : { id };
  }
  const t = now();
  const lw = [...sess.learn].map(id => S.words.get(id)).filter((w): w is WordItem => !!w);
  if (sess.smart) smartSort(lw, t);
  else lw.sort((a, b) => a.srs.due - b.srs.due);
  const ready = lw.find(w => w.srs.due <= t && w.id !== sess.lastId);
  if (ready) return { id: ready.id };
  if (sess.main.length) return sess.main.shift() || null;
  if (lw.length) {
    const w = lw.find(x => x.id !== sess.lastId) || lw[0];
    return { id: w.id };
  }
  return null;
}

function studyTop(): string {
  if (!SESS) return '';
  const nNew = SESS.main.filter(x => x.intro).length;
  const nDue = SESS.main.filter(x => !x.intro).length;
  const nL = SESS.learn.size;
  const total = SESS.done + nNew + nDue + nL;
  const pct = total ? (SESS.done / total) * 100 : 100;
  return `<div class="row between small" style="margin-bottom:8px"><span class="muted">${
    SESS.practice
      ? '<span class="pill learn">Luyện tập</span> ' + esc(SESS.label || '') + ' · không đổi lịch ôn'
      : 'Đang ôn: <b>' +
        esc(scopeLabel()) +
        '</b>' +
        (SESS.smart ? ' · <span class="pill young">SRS thông minh</span>' : '') +
        (SESS.label ? ' · ' + esc(SESS.label) : '')
  }</span><button class="btn sm ghost" id="custom">Ôn tuỳ chọn</button></div>
  <div class="study-top">
    <a class="icon-btn" href="#home" aria-label="Thoát" title="Thoát">✕</a>
    <div class="progress" title="${SESS.done} / ${total}"><i style="width:${pct}%"></i></div>
    <div class="counts"><span class="c-new" title="Từ mới">${nNew}</span><span class="c-learn" title="Đang học">${nL}</span><span class="c-due" title="Cần ôn">${nDue}</span></div>
    <button class="icon-btn" id="bury" title="Để mai: ẩn từ này đến hết hôm nay" aria-label="Để mai">⏭</button>
    <button class="icon-btn" id="undo" title="Hoàn tác (Z)" aria-label="Hoàn tác" ${SESS.history.length && !SESS.practice ? '' : 'disabled'}>↶</button>
  </div>`;
}

function bindTop(root: HTMLElement): void {
  const u = $('#undo', root);
  if (u) u.onclick = undoRate;
  const c = $('#custom', root);
  if (c) c.onclick = () => openCustomStudy();
  const b = $('#bury', root);
  if (b) {
    b.onclick = () => {
      if (!SESS) return;
      const w = SESS.cur && S.words.get(SESS.cur.id);
      if (!w) return;
      w.bury = dayKey();
      persistWord(w);
      SESS.learn.delete(w.id);
      SESS.main = SESS.main.filter(x => x.id !== w.id);
      toast('"' + w.word + '" sẽ quay lại vào ngày mai.');
      nextStudy();
    };
  }
}

function nextStudy(): void {
  const root = $('#study');
  if (!root || !SESS) return;
  S.cleanup.forEach(f => f());
  S.cleanup = [];
  S.onKey = null;
  const it = pickNext();
  if (!it) return studyDone(root);
  const w = S.words.get(it.id);
  if (!w) return nextStudy();
  SESS.cur = it;
  SESS.lastId = w.id;
  SESS.shownAt = now();
  if (it.intro) return renderIntro(root, w);
  renderTest(root, w);
}

function renderIntro(root: HTMLElement, w: WordItem): void {
  const t = typeOf(w);
  root.innerHTML =
    studyTop() +
    `<section class="card flash">
    <div class="row between"><span class="pill new">${t === 'gcard' ? 'Thẻ ngữ pháp mới' : t === 'grammar' ? 'Ngữ pháp mới' : t === 'phrase' ? 'Cụm từ mới' : 'Từ mới'}</span><button class="btn sm ghost" id="ed">✎ Sửa thẻ</button></div>
    <p class="encode-tip">${INTRO_TIP[t]}</p>
    ${renderFull(w)}
    ${
      isLexical(w)
        ? `<label class="field copy-type">Nghe rồi gõ lại ${t === 'phrase' ? 'cả cụm' : 'từ'} một lần
      <input type="text" id="copy" class="type-in" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${esc(t === 'phrase' ? phraseCore(w) : w.word)}"></label>`
        : ''
    }
    <div class="row" style="justify-content:flex-end"><button class="btn" id="know">Tôi biết rồi</button><button class="btn primary big" id="go">Đã hiểu → Kiểm tra <span class="kbd">Enter</span></button></div>
  </section>`;
  bindTop(root);
  if (S.profile.settings.autoplay && isLexical(w)) Speech.speak(w.word);
  const cp = $<HTMLInputElement>('#copy', root);
  if (cp) {
    cp.addEventListener('input', () => liveCheck(cp, t === 'phrase' ? phraseCore(w) : w.word));
  }
  const mark = () => {
    w.introDay = dayKey();
    addLog('n', 1);
  };
  const go = () => {
    if (!SESS) return;
    mark();
    persistWord(w);
    SESS.main.splice(Math.min(2, SESS.main.length), 0, { id: w.id, test: true });
    nextStudy();
  };
  $('#go', root)!.onclick = go;
  $('#know', root)!.onclick = () => {
    if (!SESS) return;
    mark();
    SESS.curMode = 'intro';
    doRate(w, 4);
  };
  $('#ed', root)!.onclick = () => openEditor(w.id);
  S.onKey = e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      go();
    } else if ((e.target as HTMLElement).tagName !== 'INPUT' && e.key.toLowerCase() === 'z') undoRate();
  };
}

function typedRound(
  fc: HTMLElement,
  _w: WordItem,
  answer: string,
  { accept = [], onDone, hintable = true }: { accept?: string[]; onDone: (ok: boolean, val: string, hints: number) => void; hintable?: boolean },
): (giveUp?: boolean) => void {
  const inp = $<HTMLInputElement>('#ans', fc)!;
  let hints = 0;
  setTimeout(() => inp && inp.focus(), 30);
  if (hintable && inp) {
    inp.addEventListener('input', () => liveCheck(inp, answer));
    const hint = () => {
      hints++;
      hintLetter(inp, answer);
    };
    shiftTapWatcher(hint);
    const hb = $('#hint', fc);
    if (hb) hb.onclick = hint;
  }
  const submit = (giveUp = false) => {
    const val = giveUp ? '' : inp.value;
    if (!giveUp && !val.trim()) {
      inp.focus();
      return;
    }
    const ok = !giveUp && [answer, ...accept].some(a => looseEq(val, a));
    Sfx.play(ok ? 'ok' : 'bad');
    onDone(ok, val, hints);
  };
  $('#check', fc)!.onclick = () => submit(false);
  const gu = $('#giveup', fc);
  if (gu) gu.onclick = () => submit(true);
  return submit;
}

function renderTest(root: HTMLElement, w: WordItem): void {
  if (!SESS) return;
  const mode = cardMode(w);
  SESS.curMode = mode;
  const st = S.profile.settings;
  const t = typeOf(w);
  const keysBar = `<div class="keys"><span class="pill enc">${MODE_LABEL[mode] || mode}</span><span><span class="kbd">1</span>–<span class="kbd">4</span> chấm điểm</span><span><span class="kbd">R</span> nghe lại</span><span><span class="kbd">Z</span> hoàn tác</span></div>`;
  root.innerHTML = studyTop() + `<section class="card flash" id="fc"></section>` + keysBar;
  bindTop(root);
  const fc = $('#fc', root)!;

  const verdictTyped = (ok: boolean, val: string, ans: string, hints: number, extra = '') =>
    ok
      ? `<div class="verdict ok">Chính xác!${hints ? ` (dùng ${hints} gợi ý)` : ''} ${extra}</div>`
      : `<div class="verdict no">${val ? `Bạn viết: <s>${esc(val)}</s> ·` : ''} Đáp án: <span class="ans">${esc(ans)}</span> ${extra}</div>`;

  const typeBox = (ph = '') =>
    `<input type="text" class="type-in" id="ans" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Câu trả lời" placeholder="${esc(ph)}">
      <div class="row" style="justify-content:center"><button class="btn sm" id="hint">Gợi ý 1 chữ <span class="kbd">Shift</span></button><button class="btn sm" id="giveup">Không nhớ</button><button class="btn primary" id="check">Kiểm tra <span class="kbd">Enter</span></button></div>`;

  const enterSubmit = (submit: (giveUp?: boolean) => void) => {
    S.onKey = e => {
      const tag = (e.target as HTMLElement).tagName;
      if (e.key === 'Enter') {
        e.preventDefault();
        submit(false);
      } else if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
        if (e.key.toLowerCase() === 'r') Speech.speak(w.word);
        if (e.key.toLowerCase() === 'z') undoRate();
      }
    };
  };

  const choiceRound = <T,>(opts: T[], isRight: (o: T) => boolean, labelOf: (o: T) => string, cls = '', extra = '') => {
    fc.querySelector('.front')!.insertAdjacentHTML(
      'beforeend',
      `<div class="choices">${opts.map((o, i) => `<button class="choice ${cls}" data-i="${i}"><span class="k">${i + 1}</span>${esc(labelOf(o))}</button>`).join('')}</div>`,
    );
    let done = false;
    const answer = (i: number) => {
      if (done || !opts[i]) return;
      done = true;
      const ok = isRight(opts[i]);
      $$<HTMLButtonElement>('.choice', fc).forEach((b, k) => {
        b.disabled = true;
        if (isRight(opts[k])) b.classList.add('right');
        else if (k === i) b.classList.add('wrong');
      });
      Sfx.play(ok ? 'ok' : 'bad');
      setTimeout(
        () =>
          showBack(
            root,
            w,
            ok ? 3 : 1,
            ok ? (extra ? `<div class="verdict ok">Chính xác! ${extra}</div>` : '') : `<div class="verdict no">Chưa đúng. ${extra}</div>`,
          ),
        ok ? 450 : 1000,
      );
    };
    fc.addEventListener('click', e => {
      const b = (e.target as Element).closest<HTMLElement>('.choice');
      if (b && b.dataset.i !== undefined) answer(+b.dataset.i);
    });
    S.onKey = e => {
      if (/^[1-4]$/.test(e.key)) answer(+e.key - 1);
      else if (e.key.toLowerCase() === 'z') undoRate();
    };
  };

  if (mode === 'gq') {
    const k = GK[w.gkind] || GK.use;
    const ans = String(w.vi || '');
    const typed = w.gkind !== 'concept' && ans.length <= 80 && ans.split(/\s+/).length <= 14;
    fc.innerHTML = `<div class="front"><div class="eyebrow">${k.ic} ${k.l}${w.topic ? ' · ' + esc(w.topic) : ''}</div><div class="gq">${esc(w.word).replace(/_{2,}/g, '<span class="blank"></span>')}</div>
      ${typed ? typeBox() : '<p class="muted">Tự trả lời trong đầu (hoặc nói thành tiếng) trước, rồi lật thẻ để so.</p><button class="btn primary big" id="flip">Hiện đáp án <span class="kbd">Space</span></button>'}</div>`;
    if (!typed) {
      $('#flip', fc)!.onclick = () => showBack(root, w, 3, '', false);
      S.onKey = e => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          showBack(root, w, 3, '', false);
        } else if (e.key.toLowerCase() === 'z') undoRate();
      };
      return;
    }
    const submit = typedRound(fc, w, ans, {
      onDone: (ok, val, hints) => {
        showBack(
          root,
          w,
          !ok ? 1 : hints ? 2 : 3,
          verdictTyped(ok, val, ans, hints) + (!ok && val ? '<button class="btn sm" id="override">Câu của tôi cũng đúng → chấm lại là Nhớ</button>' : ''),
          false,
        );
        const ov = $('#override', root);
        if (ov) ov.onclick = () => doRate(w, 3);
      },
    });
    enterSubmit(submit);
    return;
  }

  if (mode === 'recog' || mode === 'grecog') {
    fc.innerHTML =
      mode === 'grecog'
        ? `<div class="front"><div class="eyebrow">Nhớ lại cấu trúc này</div><div class="big long">${esc(w.word)}</div><p class="muted">Tự nói ra: công thức, khi nào dùng, và một câu ví dụ của bạn. Rồi lật thẻ để so.</p><button class="btn primary big" id="flip">Hiện đáp án <span class="kbd">Space</span></button></div>`
        : `<div class="front"><div class="eyebrow">Bạn nhớ nghĩa ${t === 'phrase' ? 'của cụm này' : 'của từ này'} chứ?</div><div class="big ${t !== 'word' ? 'long' : ''}">${esc(w.word)}</div>
      <div class="meta-row" style="justify-content:center">${w.pos ? `<span class="pos">${esc(w.pos)}</span>` : ''}${w.ipa ? `<span class="ipa">${esc(w.ipa)}</span>` : ''}${sayBtn(w.word)}</div>
      <button class="btn primary big" id="flip">Hiện đáp án <span class="kbd">Space</span></button></div>`;
    if (st.autoplay && isLexical(w)) Speech.speak(w.word);
    $('#flip', fc)!.onclick = () => showBack(root, w, 3, '', false);
    S.onKey = e => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        showBack(root, w, 3, '', false);
      } else if (e.key.toLowerCase() === 'r') Speech.speak(w.word);
      else if (e.key.toLowerCase() === 'z') undoRate();
    };
    return;
  }

  if (mode === 'choice') {
    fc.innerHTML = `<div class="front"><div class="eyebrow">Chọn ${t === 'phrase' ? 'cụm' : 'từ'} tiếng Anh đúng</div>${frontPic(w)}<div class="prompt">${esc(w.vi)}</div>${w.pos ? `<span class="pos">${esc(w.pos)}</span>` : ''}</div>`;
    choiceRound(shuffle([w, ...wordDistractors(w, 3)]), o => o.id === w.id, o => o.word, 'en');
    return;
  }

  if (mode === 'sense') {
    const k = (Math.random() * w.senses.length) | 0;
    const sn = w.senses[k];
    fc.innerHTML = `<div class="front"><div class="eyebrow">Trong câu này, “${esc(w.word)}” mang nghĩa nào?</div><div class="cloze">${hl(sn.example, [w.word])} ${sayBtn(sn.example)}</div></div>`;
    choiceRound(
      shuffle(w.senses.map((x, i) => ({ ...x, i }))),
      o => o.i === k,
      o => o.vi,
      '',
      `Nghĩa trong câu: <b>${esc(sn.vi)}</b>`,
    );
    return;
  }

  if (mode === 'produce') {
    const ans = t === 'phrase' ? phraseCore(w) : w.word;
    fc.innerHTML = `<div class="front"><div class="eyebrow">Gõ ${t === 'phrase' ? 'cụm' : 'từ'} tiếng Anh</div>${frontPic(w)}
      ${st.showVi || t === 'phrase' ? `<div class="prompt">${esc(w.vi)}</div>` : ''}${t === 'phrase' && w.func ? `<div class="muted">${esc(w.func)}</div>` : ''}
      <div class="meta-row" style="justify-content:center">${w.pos ? `<span class="pos">${esc(w.pos)}</span>` : ''}${w.ipa ? `<span class="ipa">${esc(w.ipa)}</span>` : ''}<button class="say" id="say-hid" title="Nghe (R)" aria-label="Nghe">🔊</button></div>
      ${t === 'word' ? hintBlock(w) + clozeHtml(w) : ''}${typeBox()}</div>`;
    $('#say-hid', fc)!.onclick = () => {
      Speech.speak(w.word);
      $<HTMLInputElement>('#ans', fc)?.focus();
    };
    const submit = typedRound(fc, w, ans, {
      onDone: (ok, val, hints) => showBack(root, w, !ok ? 1 : hints ? 2 : 3, verdictTyped(ok, val, ans, hints)),
    });
    enterSubmit(submit);
    return;
  }

  if (mode === 'cloze') {
    const src = pick(clozeSources(w), 1)[0];
    const term = t === 'phrase' ? phraseCore(w) : w.word;
    const parts = clozeSplit(src.en, term)!;
    const ans = parts[1];
    fc.innerHTML = `<div class="front"><div class="eyebrow">Điền vào chỗ trống (ngữ cảnh mới)</div>
      <div class="cloze">${esc(parts[0])}<span class="blank"></span>${esc(parts[2])}</div>${src.vi ? `<div class="muted">${esc(src.vi)}</div>` : ''}
      <div class="small muted">${ans.split(' ').length > 1 ? ans.split(' ').length + ' từ' : ans.length + ' chữ cái'} · bắt đầu bằng “${esc(ans[0])}”</div>${typeBox()}</div>`;
    const submit = typedRound(fc, w, ans, {
      accept: [term],
      onDone: (ok, val, hints) =>
        showBack(root, w, !ok ? 1 : hints ? 2 : 3, verdictTyped(ok, val, ans, hints, `<span class="small">${hl(src.en, [term])}</span>`)),
    });
    enterSubmit(submit);
    return;
  }

  if (mode === 'colloc') {
    const cs = (w.collocations || [])
      .map(c => ({ c, tg: collocTarget(c, w) }))
      .filter((x): x is { c: typeof x.c; tg: NonNullable<typeof x.tg> } => !!x.tg);
    const pool = cs.filter(x => x.c.diff).length && Math.random() < 0.7 ? cs.filter(x => x.c.diff) : cs;
    const { c, tg } = pool[(Math.random() * pool.length) | 0];
    const shown = tg.toks.map((tk, i) => (i === tg.i ? '<span class="blank"></span>' : esc(tk))).join(' ');
    fc.innerHTML = `<div class="front"><div class="eyebrow">Hoàn thành collocation</div>
      <div class="cloze" style="font-size:26px">${shown}</div><div class="prompt" style="font-size:18px">${esc(c.vi)}</div>
      ${c.diff ? '<div class="small" style="color:var(--warn)">Cụm này khác cách nói tiếng Việt, đừng dịch từng chữ.</div>' : ''}${typeBox()}</div>`;
    const submit = typedRound(fc, w, tg.answer, {
      onDone: (ok, val, hints) =>
        showBack(
          root,
          w,
          !ok ? 1 : hints ? 2 : 3,
          verdictTyped(ok, val, tg.answer, hints, `→ <b>${esc(c.en)}</b>${c.note ? ` <span class="small">(${esc(c.note)})</span>` : ''}`),
        ),
    });
    enterSubmit(submit);
    return;
  }

  if (mode === 'form') {
    const fs = w.family.filter(f => f.example && normCheck(f.w, w.word) && clozeSplit(f.example, f.w));
    const f = fs[(Math.random() * fs.length) | 0];
    const parts = clozeSplit(f.example!, f.w)!;
    fc.innerHTML = `<div class="front"><div class="eyebrow">Điền dạng đúng của từ</div><div class="big" style="font-size:34px">${esc(w.word.toUpperCase())}</div>
      <div class="cloze">${esc(parts[0])}<span class="blank"></span>${esc(parts[2])}</div><div class="small muted">Cần một ${esc(f.pos)} · ${esc(f.vi)}</div>${typeBox()}</div>`;
    const submit = typedRound(fc, w, parts[1], {
      accept: [f.w],
      onDone: (ok, val, hints) =>
        showBack(root, w, !ok ? 1 : hints ? 2 : 3, verdictTyped(ok, val, parts[1], hints, `(${esc(f.w)} · ${esc(f.pos)})`)),
    });
    enterSubmit(submit);
    return;
  }

  if (mode === 'gex') {
    const exs = w.exercises;
    const a = w.asp || {};
    const idx = (a.gexi || 0) % exs.length;
    w.asp = { ...a, gexi: idx + 1 };
    const ex = exs[idx];
    const kindLbl =
      { mcq: 'Chọn đáp án đúng', cloze: 'Điền vào chỗ trống', fix: 'Tìm và sửa lỗi sai, viết lại cả câu', transform: 'Viết lại câu' }[ex.kind] || 'Bài luyện';
    fc.innerHTML = `<div class="front"><div class="eyebrow">${esc(typeOf(w) === 'gcard' ? w.topic || '' : w.word)} · ${kindLbl}</div><div class="cloze" style="text-align:left;width:100%">${esc(ex.q).replace(/_{2,}/g, '<span class="blank"></span>')}</div></div>`;
    const explain = ex.explain ? `<div class="small" style="margin-top:4px;font-weight:500">${esc(ex.explain)}</div>` : '';
    if (ex.kind === 'mcq' && (ex.options || []).length >= 2) {
      choiceRound(shuffle(ex.options), o => looseEq(o, ex.answer), o => o, '', `Đáp án: <b>${esc(ex.answer)}</b>${explain}`);
      return;
    }
    const long = ex.kind === 'fix' || ex.kind === 'transform';
    fc.querySelector('.front')!.insertAdjacentHTML(
      'beforeend',
      long
        ? `<textarea id="ans" rows="2" class="type-in" style="font-size:18px!important;text-align:left" aria-label="Câu trả lời"></textarea><div class="row" style="justify-content:center"><button class="btn sm" id="giveup">Không biết</button><button class="btn primary" id="check">Kiểm tra <span class="kbd">Enter</span></button></div>`
        : typeBox(),
    );
    const submit = typedRound(fc, w, ex.answer, {
      accept: ex.accept,
      hintable: !long,
      onDone: (ok, val, hints) => {
        showBack(
          root,
          w,
          !ok ? 1 : hints ? 2 : 3,
          verdictTyped(ok, val, ex.answer, hints, explain) +
            (!ok && val ? `<button class="btn sm" id="override">Câu của tôi cũng đúng → chấm lại là Nhớ</button>` : ''),
        );
        const ov = $('#override', root);
        if (ov) ov.onclick = () => doRate(w, 3);
      },
    });
    if (long) {
      $('#ans', fc)!.addEventListener('keydown', e => {
        if ((e as KeyboardEvent).key === 'Enter' && !(e as KeyboardEvent).shiftKey) {
          e.preventDefault();
          submit(false);
        }
      });
    } else enterSubmit(submit);
    return;
  }

  if (mode === 'gprod') {
    fc.innerHTML = `<div class="front"><div class="eyebrow">Tự viết một câu dùng ${t === 'grammar' ? 'cấu trúc' : 'cụm'} này</div><div class="big long">${esc(w.word)}</div><div class="muted">${esc(w.vi)}</div>
      <textarea id="ans" rows="3" placeholder="Viết về chính bạn, công việc hay việc học của bạn sẽ nhớ lâu hơn." style="font-family:var(--font-word);font-size:17px"></textarea>
      <div class="row" style="justify-content:center"><button class="btn sm" id="giveup">Bỏ qua</button><button class="btn primary" id="check">AI chấm <span class="kbd">Ctrl+Enter</span></button></div></div>`;
    const ta = $<HTMLTextAreaElement>('#ans', fc)!;
    setTimeout(() => ta.focus(), 30);
    const go = async () => {
      if (!aiOn()) {
        toast('Chưa bật AI trong Cài đặt.', 'err');
        return;
      }
      const s = ta.value.trim();
      if (s.split(/\s+/).length < 3) {
        toast('Viết một câu hoàn chỉnh nhé.', 'err');
        return;
      }
      const b = $<HTMLButtonElement>('#check', fc)!;
      b.disabled = true;
      b.innerHTML = '<span class="spin"></span> AI đang chấm…';
      try {
        const r = await aiGrade(w, s);
        const sc = clamp(+r.score || 0, 0, 10);
        const ok = sc >= 7 && r.uses_word !== false;
        Sfx.play(ok ? 'ok' : 'bad');
        if (ok && t !== 'grammar' && !w.mysentence) w.mysentence = s;
        const v = document.createElement('div');
        v.className = 'verdict ' + (ok ? 'ok' : 'no');
        v.innerHTML = `<b style="font-size:20px">${sc}/10</b> <span class="fb"></span>${r.better ? `<div style="width:100%" class="small">Tự nhiên hơn: <span class="bt"></span></div>` : ''}`;
        v.querySelector('.fb')!.textContent = r.feedback || '';
        if (r.better) v.querySelector('.bt')!.textContent = r.better;
        showBack(root, w, ok ? 3 : sc >= 5 ? 2 : 1, v.outerHTML);
      } catch {
        showBack(root, w, 3, '<div class="verdict no">Chưa chấm được bằng AI, bạn tự đánh giá nhé.</div>');
      }
    };
    $('#check', fc)!.onclick = go;
    $('#giveup', fc)!.onclick = () => showBack(root, w, 1, '');
    S.onKey = e => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        go();
      }
    };
    return;
  }
}

function normCheck(a: string, b: string): boolean {
  return !looseEq(a, b);
}

function showBack(root: HTMLElement, w: WordItem, sugg: number, verdict = '', speak = true): void {
  if (!SESS) return;
  S.cleanup.forEach(f => f());
  S.cleanup = [];
  const pv = FSRS.preview(w.srs, now(), S.profile.settings.retention);
  const labels = ['Quên', 'Khó', 'Nhớ', 'Dễ'];
  const sub = (i: number) => (SESS?.practice ? (i < 2 ? 'lặp lại' : 'xong') : fmtIvl(pv[i]));
  const failed = sugg === 1;
  const askSentence = !SESS.practice && isLexical(w) && !failed && w.srs?.state === 2 && (w.srs.reps || 0) >= 2 && !w.mysentence;
  const fc = $('#fc', root)!;
  fc.innerHTML = `${verdict}
    ${failed && memoryHtml(w) ? '<p class="encode-tip">Bạn vừa quên, nên mẹo nhớ đã được mở sẵn. Đọc lại một lần rồi chấm điểm.</p>' : ''}
    ${renderFull(w, { memoOpen: failed || !w.srs?.state })}
    ${
      askSentence
        ? `<label class="field my-sent">✍️ Bạn đã nhớ ${typeOf(w) === 'phrase' ? 'cụm' : 'từ'} này. Giờ là lúc tốt nhất để đặt một câu về chính bạn với nó (không bắt buộc):
      <input type="text" id="mys" placeholder="Ví dụ: My sister always ${esc(w.word)}…"></label>`
        : ''
    }
    <div class="rate">${labels.map((l, i) => `<button class="r${i + 1} ${sugg === i + 1 ? 'sugg' : ''}" data-g="${i + 1}">${l}<small>${sub(i)}</small></button>`).join('')}</div>
    <div class="row between"><button class="btn sm ghost" id="ed">✎ Sửa thẻ</button><span class="small muted">Enter = <b>${labels[sugg - 1]}</b> (gợi ý)</span></div>`;
  SESS.mysInput = $<HTMLInputElement>('#mys', root);
  if (speak && S.profile.settings.autoplay && isLexical(w)) Speech.speak(w.word);
  fc.querySelector('.rate')!.addEventListener('click', e => {
    const b = (e.target as Element).closest<HTMLElement>('[data-g]');
    if (b && b.dataset.g) doRate(w, +b.dataset.g);
  });
  $('#ed', root)!.onclick = () => openEditor(w.id);
  const shownAt = now();
  S.onKey = e => {
    if (now() - shownAt < 350 || e.repeat) return;
    if ((e.target as HTMLElement).id === 'mys' && e.key !== 'Enter') return;
    if (/^[1-4]$/.test(e.key)) doRate(w, +e.key);
    else if (e.key === 'Enter' || (e.key === ' ' && (e.target as HTMLElement).tagName !== 'INPUT')) {
      e.preventDefault();
      doRate(w, sugg);
    } else if (e.key.toLowerCase() === 'r') Speech.speak(w.word);
    else if (e.key.toLowerCase() === 'z') undoRate();
  };
  fc.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

function doRate(w: WordItem, g: number): void {
  if (!SESS) return;
  S.onKey = null;
  if (SESS.practice) {
    w.enc = (w.enc || 0) + 1;
    persistWord(w);
    addLog('g', 1);
    addCoins(1);
    SESS.coins++;
    SESS.done++;
    if (g > 1) SESS.ok++;
    if (g <= 2) {
      const n = (SESS.requeue[w.id] || 0) + 1;
      SESS.requeue[w.id] = n;
      if (n <= 3) SESS.main.splice(Math.min(SESS.main.length, 3 + ((Math.random() * 3) | 0)), 0, { id: w.id });
    }
    if (g === 1) Sfx.play('bad');
    return nextStudy();
  }
  const prev = clone(w.srs || FSRS.blank());
  const mys = SESS.mysInput?.value?.trim();
  SESS.mysInput = null;
  if (mys) w.mysentence = mys;
  const md = SESS.curMode || 'recog';
  w.enc = (w.enc || 0) + 1;
  w.asp = { ...(w.asp || {}), [md]: ((w.asp || {})[md] || 0) + 1 };
  w.srs = FSRS.schedule(w.srs, g as 1 | 2 | 3 | 4, now(), S.profile.settings.retention);
  persistWord(w);
  addLog('r', 1);
  if (g > 1) addLog('c', 1);
  addCoins(1);
  SESS.coins++;
  SESS.done++;
  if (g > 1) SESS.ok++;
  SESS.history.push({ id: w.id, prev, g, wasLearn: SESS.learn.has(w.id) });
  if (w.srs.state === 1 || w.srs.state === 3) SESS.learn.add(w.id);
  else SESS.learn.delete(w.id);
  if (g === 1) Sfx.play('bad');
  nextStudy();
}

function undoRate(): void {
  if (!SESS || SESS.practice) return;
  const h = SESS.history.pop();
  if (!h) return;
  const w = S.words.get(h.id);
  if (!w) return;
  w.srs = h.prev;
  persistWord(w);
  const d = today();
  d.r = Math.max(0, (d.r || 0) - 1);
  if (h.g > 1) d.c = Math.max(0, (d.c || 0) - 1);
  saveLog();
  S.profile.coins = Math.max(0, S.profile.coins - 1);
  saveProfile();
  SESS.done--;
  if (h.g > 1) SESS.ok--;
  SESS.coins--;
  if (h.wasLearn) SESS.learn.add(w.id);
  else SESS.learn.delete(w.id);
  SESS.forceNext = w.id;
  SESS.lastId = null;
  toast('Đã hoàn tác lần chấm "' + w.word + '".');
  nextStudy();
}

function studyDone(root: HTMLElement): void {
  if (!SESS) return;
  S.onKey = null;
  const all = wordsInDeck();
  const c = counts(all);
  const nextDue = all
    .filter(w => w.srs?.state)
    .map(w => w.srs.due)
    .sort((a, b) => a - b)[0];
  const mins = Math.max(1, Math.round((now() - SESS.start) / MIN));
  if (SESS.done) {
    Sfx.play('win');
    celebrate();
  }
  const deckSel = `<select id="st-deck" style="width:auto" aria-label="Phạm vi ôn">${scopeOptions()}</select>`;
  root.innerHTML = `<section class="card done-card">
    ${
      SESS.done
        ? `<div class="big-n">${SESS.done}</div><h2>${SESS.practice ? 'lượt luyện tập' : 'thẻ đã ôn'} trong ${mins} phút</h2>
      <p class="muted">Nhớ đúng ${Math.round((SESS.ok / SESS.done) * 100)}% · nhận ${SESS.coins} $ · chuỗi 🔥 ${currentStreak()} ngày</p>`
        : `<h2>${S.words.size ? 'Không còn thẻ nào cần ôn lúc này' : 'Sổ từ đang trống'}</h2>
      <p class="muted">${
        S.words.size
          ? (nextDue ? 'Lượt ôn tiếp theo ' + fmtDue(nextDue) + '.' : '') +
            (c.nw && !newLeft() ? ` Bạn đã học đủ ${S.profile.settings.newPerDay} từ mới hôm nay.` : '')
          : 'Thêm vài từ để bắt đầu.'
      }</p>`
    }
    <div class="row" style="justify-content:center">${S.words.size ? '' : '<a class="btn primary" href="#add">＋ Thêm từ</a>'}
      ${c.nw ? `<button class="btn" id="more-new">Học thêm 5 từ mới</button>` : ''}
      <button class="btn" id="cs-open">Ôn tuỳ chọn</button><a class="btn" href="#games">Luyện bằng trò chơi</a><a class="btn ghost" href="#home">Về trang chủ</a></div>
    <div class="row small muted" style="justify-content:center">Ôn theo bộ: ${deckSel}</div>
  </section>`;
  const mn = $('#more-new', root);
  if (mn) {
    mn.onclick = () => {
      SESS = buildSession(5);
      nextStudy();
    };
  }
  $<HTMLSelectElement>('#st-deck', root)!.onchange = e => {
    setScope((e.target as HTMLSelectElement).value);
    SESS = buildSession();
    nextStudy();
  };
  $('#cs-open', root)!.onclick = () => openCustomStudy();
}
