import { aiGenerate, aiOn, askAI } from '../core/ai';
import { FSRS } from '../core/fsrs';
import { Sfx, Speech } from '../core/speech';
import {
  HK,
  HK_LV,
  HK_LV_ICON,
  HK_PASS,
  HkEntry,
  S,
  addCoins,
  addLog,
  celebrate,
  closeModal,
  confirmBox,
  hkAddCards,
  hkCards,
  hkCkOpen,
  hkCurrentDay,
  hkData,
  hkDay,
  hkDayData,
  hkDeck,
  hkFolder,
  hkLearnPct,
  hkOpen,
  hkPad,
  hkPassed,
  hkProgress,
  hkSearch,
  hkStarHtml,
  hkStarStr,
  hkStars,
  hkState,
  isDue,
  makeWord,
  newLeft,
  openModal,
  persistWord,
  render,
  saveProfile,
  setScope,
  setStudyPreset,
  toast,
} from '../core/store';
import type { WordItem } from '../core/types';
import { $, $$, S_, clamp, debounce, esc, lev, norm, now, parseJSON, pick, shuffle } from '../core/utils';
import { buildSession, openMindMap, openWord, sayBtn } from './modals';
import { goStudy } from './viewsDecksGrammar';

/* ================= HACKERS TOEIC 30 NGÀY ================= */
function ring(pct: number, label: string): string {
  const r = 40;
  const c = 2 * Math.PI * r;
  const p = clamp(pct, 0, 1);
  return `<svg class="ring" viewBox="0 0 100 100" role="img" aria-label="${esc(label)}"><circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--surface-2)" stroke-width="10"/><circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--accent)" stroke-width="10" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p)}" transform="rotate(-90 50 50)"/><text x="50" y="56" text-anchor="middle" style="fill:var(--text);font-weight:800;font-size:20px">${Math.round(p * 100)}%</text></svg>`;
}

export function hkHomeCard(): string {
  try {
    hkData();
    const cur = hkCurrentDay();
    const d = hkDayData(cur);
    if (!d) return '';
    const passed = Array.from({ length: 30 }, (_, i) => hkPassed(i + 1)).filter(Boolean).length;
    const pr = hkProgress(cur);
    return `<a class="card hk-home" href="#hackers" data-hkhome="${cur}"><span class="hk-daybig">DAY<b>${hkPad(cur)}</b></span>
      <span class="stack" style="gap:4px;min-width:0;flex:1"><span class="eyebrow">🏆 Hackers TOEIC · lộ trình 30 ngày · ${passed}/30 chặng</span><b style="font-size:18px">${esc(d.topic)} · ${esc(d.t)}</b>
      <span class="progress"><i style="width:${pr}%"></i></span><span class="small muted">${pr ? 'Đã xong ' + pr + '% chặng hôm nay' : d.H.length + ' từ chính · ' + d.L.length + ' từ mở rộng đang chờ'}</span></span><span class="btn primary">${pr ? 'Học tiếp' : 'Bắt đầu'} →</span></a>`;
  } catch {
    return '';
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', e => {
    const a = (e.target as Element).closest<HTMLElement>('[data-hkhome]');
    if (a && a.dataset.hkhome) {
      const n = +a.dataset.hkhome;
      HK.day = hkOpen(n) ? n : null;
    }
  });
}

export function viewHackers(main: HTMLElement): void {
  hkData();
  hkState();
  if (HK.day) return hkDayView(main, HK.day);
  const cards = hkCards();
  const st = hkState();
  const passed = Array.from({ length: 30 }, (_, i) => hkPassed(i + 1)).filter(Boolean).length;
  const inSrs = cards.size;
  const dk = new Set(Object.values(st.decks));
  const due = [...S.words.values()].filter(w => w.hk && dk.has(w.deck) && isDue(w)).length;
  const missN = Object.values(st.miss).filter(v => v > 0).length;
  const cur = hkCurrentDay();
  const cd = hkDayData(cur);
  if (!cd) return;
  const totalH = hkData().days.reduce((a, d) => a + d.H.length, 0);
  const totalL = hkData().days.reduce((a, d) => a + d.L.length, 0);

  const node = (n: number) => {
    const d = hkDayData(n);
    if (!d) return '';
    const open = hkOpen(n);
    const pr = hkProgress(n, cards);
    const ds = hkDay(n);
    const stars = hkStars(ds.test || 0);
    const isCur = n === cur && open;
    const x = [0, 34, 52, 34, 0, -34, -52, -34][(n - 1) % 8];
    return `<button class="hk-node ${open ? '' : 'locked'} ${isCur ? 'cur' : ''} ${hkPassed(n) ? 'done' : ''}" data-day="${n}" style="--x:${x}px;--p:${pr}" aria-label="Day ${n}: ${esc(d.topic)}${open ? '' : ' (đang khóa)'}">
      <span class="hk-dot"><span class="hk-num">${open ? hkPad(n) : '🔒'}</span></span>
      <span class="hk-lbl"><b>Day ${hkPad(n)}</b><span>${esc(d.topic)}</span><span class="hk-st">${stars ? hkStarHtml(stars) : pr ? pr + '%' : ''}</span></span></button>`;
  };

  const ck = (k: number) => {
    const open = hkCkOpen(k);
    const sc = (st as Record<string, any>)['ck' + k] || 0;
    return `<button class="hk-ck ${open ? '' : 'locked'} ${sc >= HK_PASS ? 'done' : ''}" data-ck="${k}"><span class="hk-ck-ic">${open ? '🏆' : '🔒'}</span><span><b>Kiểm tra tổng hợp ${k}</b><span class="small muted">Day ${hkPad(k * 10 - 9)}–${hkPad(k * 10)} · 30 câu${sc ? ' · cao nhất ' + sc + '% ' + hkStarHtml(hkStars(sc)) : ''}</span></span></button>`;
  };

  main.innerHTML = `<div class="page hk">
    <div class="page-head"><div><div class="eyebrow">Hackers TOEIC Vocabulary</div><h1>Lộ trình 30 ngày</h1>
      <p>${totalH.toLocaleString('vi')} từ chính và ${totalL.toLocaleString('vi')} từ mở rộng (Cơ bản · 800 · 900 điểm), chia thành 30 chặng theo chủ đề. Mỗi ngày một chặng: học, luyện, Daily Checkup rồi kiểm tra để mở chặng tiếp theo.</p></div>
      <div class="hk-search"><input id="hk-q" type="search" placeholder="Tìm từ trong sách…" aria-label="Tìm từ trong sách" autocomplete="off"><div id="hk-res" class="hk-res" hidden></div></div></div>
    <section class="card hk-hero">
      <div class="ring-wrap">${ring(passed / 30, passed + '/30 chặng')}<div class="stack" style="gap:4px"><span class="eyebrow">Chặng hiện tại</span><h2 style="margin:0">Day ${hkPad(cur)} · ${esc(cd.topic)}</h2><span class="muted small">${esc(cd.t)} · ${cd.H.length} từ chính · ${cd.L.length} từ mở rộng</span>
        <div class="row" style="margin-top:6px"><button class="btn primary" data-day="${cur}">${hkProgress(cur, cards) ? 'Học tiếp' : 'Bắt đầu'} Day ${hkPad(cur)} →</button></div></div></div>
      <div class="hk-kpis">
        <div><b>${inSrs.toLocaleString('vi')}</b><span>từ đã đưa vào ôn tập</span></div>
        <div><b>${due}</b><span>từ đến hạn hôm nay</span>${due ? '<button class="btn sm" id="hk-due">Ôn ngay</button>' : ''}</div>
        <div><b>${missN}</b><span>từ hay trả lời sai</span>${missN >= 4 ? '<button class="btn sm" id="hk-miss">Luyện lại</button>' : ''}</div>
      </div>
    </section>
    ${[1, 2, 3]
      .map(
        k => `<section class="hk-part"><div class="row between"><h2>Phần ${k} · Day ${hkPad(k * 10 - 9)}–${hkPad(k * 10)}</h2><span class="small muted">${Array.from({ length: 10 }, (_, i) => hkPassed(k * 10 - 9 + i)).filter(Boolean).length}/10 chặng đã qua</span></div>
      <div class="hk-road">${Array.from({ length: 10 }, (_, i) => node(k * 10 - 9 + i)).join('')}</div>${ck(k)}</section>`,
      )
      .join('')}
    <section class="card stack" style="gap:10px">
      <label class="row" style="gap:10px;cursor:pointer"><input type="checkbox" id="hk-unlock" ${st.unlockAll ? 'checked' : ''} style="width:auto"> <span><b>Mở khóa tất cả chặng</b> <span class="small muted">· mặc định phải đạt ${HK_PASS}% bài kiểm tra chặng trước</span></span></label>
      <p class="small muted" style="margin:0">Danh sách từ được lấy từ sách <i>Hackers TOEIC Vocabulary</i> (bản tiếng Việt) bằng nhận dạng chữ (OCR). Nghĩa của từ chính do app soạn ngắn gọn; nghĩa từ mở rộng lấy theo sách. Có thể còn vài lỗi nhỏ: bấm vào thẻ để sửa. Bản PDF thiếu trang 301–311, nên phần cuối Day 18 được bổ sung từ mục lục của sách.</p>
    </section>
  </div>`;

  main.addEventListener('click', e => {
    const target = e.target as Element;
    const n = target.closest<HTMLElement>('[data-day]');
    if (n && n.dataset.day) {
      const k = +n.dataset.day;
      if (!hkOpen(k)) {
        toast(`Hoàn thành bài kiểm tra Day ${hkPad(k - 1)} (≥ ${HK_PASS}%) để mở chặng này, hoặc bật "Mở khóa tất cả".`, 'err');
        return;
      }
      HK.day = k;
      render();
      window.scrollTo(0, 0);
      return;
    }
    const c = target.closest<HTMLElement>('[data-ck]');
    if (c && c.dataset.ck) {
      const k = +c.dataset.ck;
      if (!hkCkOpen(k)) {
        toast(`Qua hết 10 chặng của phần ${k} để mở bài tổng hợp.`, 'err');
        return;
      }
      hkStartCheckpoint(k);
      return;
    }
    const r = target.closest<HTMLElement>('[data-hkres]');
    if (r && r.dataset.hkres) {
      HK.day = +r.dataset.hkres;
      render();
      window.scrollTo(0, 0);
    }
  });

  $<HTMLInputElement>('#hk-unlock', main)!.onchange = e => {
    st.unlockAll = (e.target as HTMLInputElement).checked;
    saveProfile();
    render();
  };
  const dueB = $('#hk-due', main);
  if (dueB) dueB.onclick = () => goStudy('f:' + hkFolder().id);
  const missB = $('#hk-miss', main);
  if (missB) missB.onclick = () => hkStartMiss();
  const q = $<HTMLInputElement>('#hk-q', main)!;
  const res = $('#hk-res', main)!;
  q.oninput = debounce(() => {
    const hits = hkSearch(q.value);
    res.hidden = !q.value.trim();
    res.innerHTML = hits.length
      ? hits
          .map(
            e =>
              `<button class="hk-hit" data-hkres="${e.day}"><b>${esc(e.word)}</b>${e.pos ? `<span class="pos">${esc(e.pos)}</span>` : ''}<span class="v">${esc(e.vi)}</span><span class="d">Day ${hkPad(e.day)} · ${HK_LV[e.lv]}</span></button>`,
          )
          .join('')
      : '<div class="small muted" style="padding:10px">Không thấy từ này trong sách.</div>';
  }, 150);
}

/* ---------- day page ---------- */
function hkDayView(main: HTMLElement, n: number): void {
  const d = hkDayData(n);
  if (!d) {
    HK.day = null;
    viewHackers(main);
    return;
  }
  const ds = hkDay(n);
  const cards = hkCards();
  const learn = hkLearnPct(n, cards);
  const inH = d.H.filter(e => cards.has(e.id)).length;
  const lvCount = (k: string | number) => d.L.filter(e => e.lv === String(k)).length;
  const lvIn = (k: string | number) => d.L.filter(e => e.lv === String(k) && cards.has(e.id)).length;
  const best = (v?: number) => (v ? `<span class="pill ${v >= HK_PASS ? 'mature' : 'learn'}">Cao nhất ${v}%</span>` : '');
  const aiSet = (hkState().ai[n] || []).length;
  const step = (i: number, ic: string, title: string, desc: string, body: string, done: boolean) =>
    `<section class="card hk-step ${done ? 'done' : ''}"><div class="hk-step-n">${done ? '✓' : i}</div><div class="stack" style="gap:10px;min-width:0"><div><h3 style="margin:0">${ic} ${title}</h3><p class="small muted" style="margin:2px 0 0">${desc}</p></div>${body}</div></section>`;
  const lvRow = (k: string | number) =>
    lvCount(k)
      ? `<div class="hk-lv"><span><b>${HK_LV_ICON[k]} ${HK_LV[k]}</b> <span class="small muted">${lvCount(k)} từ · ${lvIn(k)} trong ôn tập</span> ${best((ds.ext || {})[String(k)])}</span>
      <span class="row" style="gap:6px"><button class="btn sm" data-list="${k}">Xem</button><button class="btn sm" data-ext="${k}">Luyện</button><button class="btn sm" data-addlv="${k}" ${lvIn(k) >= lvCount(k) ? 'disabled' : ''}>＋ Ôn tập</button></span></div>`
      : '';

  main.innerHTML = `<div class="page hk">
    <div class="crumbs"><a href="#hackers" id="hk-back">← Lộ trình 30 ngày</a></div>
    <section class="card hk-dayhead">
      <div class="hk-daybig">DAY<b>${hkPad(n)}</b></div>
      <div class="stack" style="gap:6px;flex:1;min-width:0"><span class="eyebrow">${esc(d.topic)}</span><h1 style="margin:0">${esc(d.t)}</h1>
        <div class="row small muted"><span>${d.H.length} từ chính · ${d.L.length} từ mở rộng</span>${hkStarHtml(hkStars(ds.test || 0))}</div>
        <div class="progress"><i style="width:${hkProgress(n, cards)}%"></i></div></div>
      <div class="row hk-dayact" style="gap:6px;align-self:flex-start"><button class="btn sm primary" id="hk-create-deck">＋ Tạo bộ & thêm tất cả</button><button class="btn sm" id="hk-map">🗺 Sơ đồ</button>${n > 1 ? `<button class="icon-btn" data-go="${n - 1}" aria-label="Chặng trước">‹</button>` : ''}${n < 30 ? `<button class="icon-btn" data-go="${n + 1}" aria-label="Chặng sau">›</button>` : ''}</div>
    </section>
    ${n === 18 ? '<p class="notice">Bản PDF thiếu trang 301–311 (phần cuối Day 18). Các từ trên những trang này được lấy từ mục lục của sách, nghĩa do app soạn.</p>' : ''}
    ${step(
      1,
      '📘',
      'Học từ chính',
      `Đưa ${d.H.length} từ chính vào sổ ôn tập (lặp lại ngắt quãng) rồi học từng từ: nghe, nhớ nghĩa, gõ lại.`,
      `<div class="row small"><span>Đã đưa vào ôn tập <b>${inH}/${d.H.length}</b></span><span>· Đã học <b>${learn}%</b></span></div>
      <div class="progress"><i style="width:${learn}%"></i></div>
      <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn primary" data-learn="10">Học 10 từ</button><button class="btn" data-learn="20">Học 20 từ</button><button class="btn" data-learn="999">Học hết</button><button class="btn ghost" data-list="h">Xem danh sách</button><button class="btn ghost" id="hk-flash">🃏 Lật thẻ nhanh</button>
      ${inH && aiOn() ? '<button class="btn ghost" id="hk-enrich">✨ Thêm ví dụ, collocation bằng AI</button>' : ''}</div>`,
      learn >= 80,
    )}
    ${step(
      2,
      '🎯',
      'Luyện tập từ chính',
      'Trắc nghiệm hai chiều, nghe chọn từ, gõ từ và nối từ. Không ảnh hưởng tiến độ nếu làm sai, làm lại thoải mái.',
      `<div class="row">${best(ds.prac)}<button class="btn primary" id="hk-prac">Bắt đầu · 16 câu</button></div>`,
      (ds.prac || 0) >= HK_PASS,
    )}
    ${step(
      3,
      '✅',
      'Daily Checkup',
      'Như trang Daily Checkup cuối mỗi ngày trong sách: nối từ với nghĩa, rồi chọn từ đúng điền vào chỗ trống.',
      `<div class="row">${best(ds.check)}<button class="btn primary" id="hk-check">Làm bài</button>
      ${aiOn() ? `<button class="btn ghost" id="hk-ai">${aiSet ? '↺ Tạo lại' : '✨ Tạo'} câu kiểu TOEIC Part 5 bằng AI</button>${aiSet ? `<span class="small muted">Đã có ${aiSet} câu</span>` : ''}` : `<span class="small muted">Có AI thì bài sẽ có thêm câu kiểu Part 5.</span>`}</div>`,
      (ds.check || 0) >= HK_PASS,
    )}
    ${step(
      4,
      '📗',
      'Từ vựng TOEIC hoàn chỉnh',
      'Từ mở rộng theo mức điểm, kèm phần thi hay gặp (LC, Part 5–6, Part 7). Mỗi mức đạt ≥ ' + HK_PASS + '% là hoàn thành.',
      `<div class="stack" style="gap:8px">${(['b', 8, 9, 'x'] as const).map(lvRow).join('')}</div>`,
      (['b', 8, 9] as const).every(k => !lvCount(k) || ((ds.ext || {})[String(k)] || 0) >= HK_PASS),
    )}
    ${step(
      5,
      '🏁',
      'Kiểm tra chặng',
      `20 câu trộn từ chính và từ mở rộng. Đạt ≥ ${HK_PASS}% để mở Day ${hkPad(Math.min(30, n + 1))}. 90% trở lên được 3 sao.`,
      `<div class="row">${best(ds.test)}${hkStarHtml(hkStars(ds.test || 0))}<button class="btn primary" id="hk-test">Làm bài kiểm tra</button></div>`,
      hkPassed(n),
    )}
  </div>`;

  $('#hk-back', main)!.onclick = e => {
    e.preventDefault();
    HK.day = null;
    render();
    window.scrollTo(0, 0);
  };

  main.addEventListener('click', e => {
    const target = e.target as Element;
    const g = target.closest<HTMLElement>('[data-go]');
    if (g && g.dataset.go) {
      const k = +g.dataset.go;
      if (!hkOpen(k)) {
        toast(`Day ${hkPad(k)} đang khóa.`, 'err');
        return;
      }
      HK.day = k;
      render();
      window.scrollTo(0, 0);
      return;
    }
    const l = target.closest<HTMLElement>('[data-learn]');
    if (l && l.dataset.learn) return hkLearn(n, +l.dataset.learn);
    const li = target.closest<HTMLElement>('[data-list]');
    if (li && li.dataset.list) return hkListModal(n, li.dataset.list);
    const x = target.closest<HTMLElement>('[data-ext]');
    if (x && x.dataset.ext) return hkStartExt(n, x.dataset.ext);
    const a = target.closest<HTMLElement>('[data-addlv]');
    if (a && a.dataset.addlv) {
      const k = a.dataset.addlv;
      const m = hkAddCards(
        n,
        d.L.filter(e2 => e2.lv === k),
      );
      toast(m ? `Đã thêm ${m} từ (${HK_LV[k]}) vào bộ Day ${hkPad(n)}.` : 'Các từ này đã có trong ôn tập.', 'ok');
      render();
    }
  });

  $('#hk-prac', main)!.onclick = () => hkStartPractice(n);
  $('#hk-check', main)!.onclick = () => hkStartCheckup(n);
  $('#hk-test', main)!.onclick = () => hkStartTest(n);
  $('#hk-flash', main)!.onclick = () => hkStartFlash(n);
  $('#hk-create-deck', main)!.onclick = () => {
    const m = hkAddCards(n, d.all);
    saveProfile();
    toast(`Đã tạo/liên kết bộ Day ${hkPad(n)} và thêm ${m || 0} từ mới.`, 'ok');
    render();
  };
  $('#hk-map', main)!.onclick = () => hkMap(n);
  const ai = $<HTMLButtonElement>('#hk-ai', main);
  if (ai) ai.onclick = () => hkGenAi(n, ai);
  const en = $<HTMLButtonElement>('#hk-enrich', main);
  if (en) en.onclick = () => hkEnrich(n, en);
}

function hkLearn(n: number, k: number): void {
  const d = hkDayData(n);
  if (!d) return;
  hkAddCards(n, d.H);
  const dk = hkDeck(n);
  const fresh = [...S.words.values()].filter(w => w.deck === dk.id && w.hkLv === 'h' && !w.srs?.state).length;
  setScope('d:' + dk.id);
  const want = Math.min(k, fresh);
  setStudyPreset(() => {
    const s = buildSession(Math.max(0, want - newLeft()));
    s.label = `Day ${hkPad(n)} · từ chính`;
    return s;
  });
  if (!fresh) toast('Bạn đã học hết từ chính của ngày này. Phiên này chỉ ôn các từ đến hạn.');
  location.hash = 'study';
}

function hkListModal(n: number, lv: string): void {
  const d = hkDayData(n);
  if (!d) return;
  const cards = hkCards();
  const list = lv === 'h' ? d.H : d.L.filter(e => e.lv === String(lv));
  const groups: [string, HkEntry[]][] =
    lv === 'h' ? [['', list]] : [...new Set(list.map(e => e.sec || ''))].map(s => [s, list.filter(e => (e.sec || '') === s)]);
  const row = (e: HkEntry) =>
    `<div class="hk-row"><span class="w"><b>${esc(e.word)}</b>${sayBtn(e.word)}</span><span class="pos">${esc(e.pos || '')}</span><span class="v">${esc(e.vi)}</span><span>${cards.has(e.id) ? `<button class="btn sm ghost" data-open="${cards.get(e.id)!.id}">Thẻ</button>` : `<button class="btn sm" data-add1="${e.id}">＋</button>`}</span></div>`;

  const m = openModal(
    `<div class="modal-head"><h3>Day ${hkPad(n)} · ${HK_LV[lv]} <span class="muted small">(${list.length})</span></h3><button class="icon-btn" data-x aria-label="Đóng">✕</button></div>
    <div class="row between" style="margin-bottom:10px"><input id="hk-f" type="search" placeholder="Lọc…" style="max-width:240px"><button class="btn sm primary" id="hk-addall">＋ Thêm tất cả vào ôn tập</button></div>
    <div class="hk-table" id="hk-tb">${groups.map(([s, es]) => `${s ? `<div class="hk-sec">${esc(s)}</div>` : ''}${es.map(row).join('')}`).join('')}</div>`,
    { cls: 'wide' },
  );

  m.addEventListener('click', (e: MouseEvent) => {
    const target = e.target as Element;
    if (target.closest('[data-x]')) return closeModal();
    const o = target.closest<HTMLElement>('[data-open]');
    if (o && o.dataset.open) {
      closeModal();
      openWord(o.dataset.open);
      return;
    }
    const a = target.closest<HTMLElement>('[data-add1]');
    if (a && a.dataset.add1) {
      const en = hkData().byId.get(a.dataset.add1);
      if (en) hkAddCards(n, [en]);
      a.outerHTML = '<span class="small" style="color:var(--ok)">✓</span>';
    }
  });
  $('#hk-addall', m)!.onclick = () => {
    const k = hkAddCards(n, list);
    toast(k ? `Đã thêm ${k} từ vào bộ Day ${hkPad(n)}.` : 'Tất cả đã có trong ôn tập.', 'ok');
    closeModal();
    render();
  };
  $<HTMLInputElement>('#hk-f', m)!.oninput = e => {
    const q = norm((e.target as HTMLInputElement).value);
    $$('.hk-row', m).forEach(r => {
      (r as HTMLElement).hidden = !!(q && !norm(r.textContent).includes(q));
    });
  };
}

function hkMap(n: number): void {
  const d = hkDayData(n);
  if (!d) return;
  const cards = hkCards();
  const POSN: Record<string, string> = {
    n: 'Danh từ',
    v: 'Động từ',
    adj: 'Tính từ',
    adv: 'Trạng từ',
    phr: 'Cụm từ',
    prep: 'Giới từ',
    conj: 'Liên từ',
  };
  const kids = Object.entries(POSN)
    .map(([p, label]) => {
      const es = d.H.filter(e => (e.pos || 'n') === p);
      return es.length
        ? { t: `${label} (${es.length})`, c: es.map(e => ({ t: `${e.word} – ${e.vi.split(/[;,]/)[0]}`, ref: cards.get(e.id)?.id })) }
        : null;
    })
    .filter((x): x is NonNullable<typeof x> => !!x);

  const ext = (['b', 8, 9] as const)
    .map(k => {
      const es = d.L.filter(e => e.lv === String(k));
      if (!es.length) return null;
      const secs = [...new Set(es.map(e => e.sec || 'Khác'))];
      return {
        t: `${HK_LV[k]} (${es.length})`,
        collapsed: true,
        c: secs.map(s => ({
          t: s,
          collapsed: true,
          c: es
            .filter(e => (e.sec || 'Khác') === s)
            .slice(0, 40)
            .map(e => ({ t: `${e.word} – ${e.vi.split(/[;,]/)[0]}`, ref: cards.get(e.id)?.id })),
        })),
      };
    })
    .filter((x): x is NonNullable<typeof x> => !!x);

  openMindMap(
    {
      t: `Day ${hkPad(n)} · ${d.topic}`,
      c: [{ t: 'Từ chính theo từ loại', c: kids.map((k, i) => (i ? { ...k, collapsed: true } : k)) }, { t: 'Từ vựng TOEIC hoàn chỉnh', c: ext }],
    },
    { title: `Day ${hkPad(n)} · ${d.t}`, sub: 'Sơ đồ từ vựng của chặng · bấm "Che & nhớ lại" để tự kiểm tra' },
  );
}

/* ---------- question builders ---------- */
const HK_PREPS = ['in', 'on', 'at', 'for', 'with', 'to', 'of', 'by', 'from', 'about', 'into', 'over', 'under', 'up', 'out', 'off', 'through', 'against', 'after', 'away', 'down', 'back'];

interface HkQMcq {
  t: 'mcq';
  e: HkEntry;
  dir: string;
  opts: HkEntry[];
}
interface HkQType {
  t: 'type';
  e: HkEntry;
}
interface HkQMatch {
  t: 'match';
  es: HkEntry[];
  lbl?: string;
}
interface HkQCloze {
  t: 'cloze';
  e: HkEntry;
  text: string;
  ans: string;
  opts: string[];
}
interface HkQAi {
  t: 'ai';
  q: string;
  opts: string[];
  ans: string;
  vi?: string;
  why?: string;
  e: HkEntry | null;
}
interface HkQFlash {
  t: 'flash';
  e: HkEntry;
}
type HkQuestion = HkQMcq | HkQType | HkQMatch | HkQCloze | HkQAi | HkQFlash;

function hkPool(n: number): HkEntry[] {
  const ds = [n - 1, n, n + 1]
    .filter(k => k >= 1 && k <= 30)
    .map(hkDayData)
    .filter((d): d is NonNullable<typeof d> => !!d);
  return ds.flatMap(d => d.all);
}

function hkDistract(e: HkEntry, k: number, pool: HkEntry[]): HkEntry[] {
  const vis = new Set([norm(e.vi)]);
  const ws = new Set([norm(e.word)]);
  const out: HkEntry[] = [];
  const p0 = (e.pos || '').split(/[ ,]/)[0];
  const tiers = [pool.filter(x => x.day === e.day && x.pos === p0 && x.lv === e.lv), pool.filter(x => x.pos === p0), pool];
  for (const t of tiers) {
    for (const x of shuffle(t)) {
      if (out.length >= k) break;
      if (vis.has(norm(x.vi)) || ws.has(norm(x.word))) continue;
      vis.add(norm(x.vi));
      ws.add(norm(x.word));
      out.push(x);
    }
    if (out.length >= k) break;
  }
  return out;
}

function hkCloze(e: HkEntry, pool: HkEntry[]): HkQCloze | null {
  const toks = e.word.split(/\s+/);
  if (toks.length < 2) return null;
  const bi = toks.findIndex((t: string, i: number) => i > 0 && HK_PREPS.includes(t.toLowerCase()));
  if (bi >= 0) {
    const ans = toks[bi];
    const opts = shuffle([ans, ...pick(HK_PREPS.filter(p => p !== ans.toLowerCase()), 3)]);
    return { t: 'cloze', e, text: toks.map((t: string, i: number) => (i === bi ? '_____' : t)).join(' '), ans, opts };
  }
  const cand = toks
    .map((t: string, i: number) => [t, i] as [string, number])
    .filter(([t]: [string, number]) => t.length >= 4 && !/one's|someone|A|B/.test(t) && /^[a-z-]+$/i.test(t))
    .sort((a: [string, number], b: [string, number]) => b[0].length - a[0].length);
  if (!cand.length) return null;
  const [ans, i] = cand[0];
  const others = shuffle(pool.filter(x => !/\s/.test(x.word) && x.word.toLowerCase() !== ans.toLowerCase() && Math.abs(x.word.length - ans.length) <= 4))
    .slice(0, 3)
    .map(x => x.word);
  if (others.length < 3) return null;
  return { t: 'cloze', e, text: toks.map((t: string, k: number) => (k === i ? '_____' : t)).join(' '), ans, opts: shuffle([ans, ...others]) };
}

function hkQ(e: HkEntry, pool: HkEntry[], kind: string): HkQuestion {
  if (kind === 'cloze') {
    const c = hkCloze(e, pool);
    if (c) return c;
    kind = 'vi2en';
  }
  if (kind === 'audio' && !Speech.engine()) kind = 'en2vi';
  if (kind === 'type') return { t: 'type', e };
  return { t: 'mcq', e, dir: kind, opts: shuffle([e, ...hkDistract(e, 3, pool)]) };
}

function hkMix(es: HkEntry[], pool: HkEntry[], kinds: string[]): HkQuestion[] {
  return es.map((e, i) => hkQ(e, pool, kinds[i % kinds.length]));
}

function hkTakeSome<T>(arr: T[], k: number): T[] {
  return shuffle(arr).slice(0, k);
}

function hkAiQs(n: number, k: number): HkQAi[] {
  const dayAll = hkData().days[n - 1]?.all || [];
  return hkTakeSome(hkState().ai[n] || [], k).map((q: any) => ({
    t: 'ai' as const,
    q: q.q,
    opts: shuffle(q.options || []),
    ans: q.answer,
    vi: q.vi,
    why: q.why,
    e: dayAll.find(x => norm(x.word) === norm(q.word)) || null,
  }));
}

function hkStartPractice(n: number): void {
  const d = hkDayData(n);
  if (!d) return;
  const pool = hkPool(n);
  const es = hkTakeSome(d.H, 15);
  const qs: HkQuestion[] = [{ t: 'match', es: hkTakeSome(d.H, 5) }, ...hkMix(es, pool, ['en2vi', 'vi2en', 'type', 'audio', 'vi2en'])];
  hkRun({
    title: `Day ${hkPad(n)} · Luyện tập`,
    qs,
    reward: 10,
    onEnd: pct => {
      const ds = hkDay(n);
      ds.prac = Math.max(ds.prac || 0, pct);
      saveProfile();
    },
    back: n,
  });
}

function hkStartCheckup(n: number): void {
  const d = hkDayData(n);
  if (!d) return;
  const pool = hkPool(n);
  const m1 = hkTakeSome(d.H, 10);
  const qs: HkQuestion[] = [
    { t: 'match', es: m1.slice(0, 5), lbl: 'Phần 1 · Nối từ với nghĩa' },
    { t: 'match', es: m1.slice(5, 10), lbl: 'Phần 1 · Nối từ với nghĩa' },
  ];
  const ai = hkAiQs(n, 5);
  if (ai.length) qs.push(...ai);
  const phr = d.L.filter(e => /\s/.test(e.word))
    .map(e => hkCloze(e, pool))
    .filter((x): x is HkQCloze => !!x);
  qs.push(...hkTakeSome(phr, Math.max(3, 8 - ai.length)));
  hkRun({
    title: `Day ${hkPad(n)} · Daily Checkup`,
    qs,
    reward: 15,
    onEnd: pct => {
      const ds = hkDay(n);
      ds.check = Math.max(ds.check || 0, pct);
      saveProfile();
    },
    back: n,
  });
}

function hkStartExt(n: number, lv: string): void {
  const d = hkDayData(n);
  if (!d) return;
  const pool = hkPool(n);
  const es = hkTakeSome(
    d.L.filter(e => e.lv === String(lv)),
    12,
  );
  if (es.length < 4) {
    toast('Mức này chưa đủ từ để luyện.', 'err');
    return;
  }
  const qs: HkQuestion[] = [{ t: 'match', es: es.slice(0, 5) }, ...hkMix(es, pool, ['en2vi', 'vi2en', 'cloze', 'audio', 'en2vi', 'type'])];
  hkRun({
    title: `Day ${hkPad(n)} · ${HK_LV[lv]}`,
    qs,
    reward: 10,
    onEnd: pct => {
      const ds = hkDay(n);
      ds.ext = ds.ext || {};
      ds.ext[lv] = Math.max(ds.ext[lv] || 0, pct);
      saveProfile();
    },
    back: n,
  });
}

function hkStartTest(n: number): void {
  const d = hkDayData(n);
  if (!d) return;
  const pool = hkPool(n);
  const h = hkTakeSome(d.H, 12);
  const l = hkTakeSome(
    d.L.filter(e => e.lv !== 'x' || n === 18),
    8,
  );
  let qs: HkQuestion[] = [...hkMix(h, pool, ['vi2en', 'type', 'en2vi', 'audio']), ...hkMix(l, pool, ['en2vi', 'cloze', 'vi2en'])];
  const aq = hkAiQs(n, 3);
  qs = [...shuffle(qs).slice(0, 20 - aq.length), ...aq];
  hkRun({
    title: `Day ${hkPad(n)} · Kiểm tra chặng`,
    qs,
    reward: 20,
    test: true,
    onEnd: pct => {
      const ds = hkDay(n);
      const was = hkPassed(n);
      ds.test = Math.max(ds.test || 0, pct);
      saveProfile();
      if (!was && hkPassed(n)) {
        addCoins(hkStars(pct) === 3 ? 15 : 5, `Hoàn thành Day ${hkPad(n)}! ${hkStarStr(hkStars(pct))}`);
        if (n < 30) toast(`Đã mở khóa Day ${hkPad(n + 1)}.`, 'ok');
      }
    },
    back: n,
  });
}

function hkStartCheckpoint(k: number): void {
  const pool = hkData().days.slice(k * 10 - 10, k * 10).flatMap(d => d.all);
  const miss = hkState().miss;
  const weak = pool.filter(e => (miss[e.id] || 0) > 0);
  const hs = pool.filter(e => e.lv === 'h');
  const es = [...hkTakeSome(weak, 10), ...hkTakeSome(hs, 30)]
    .filter((e, i, a) => a.findIndex(x => x.id === e.id) === i)
    .slice(0, 26);
  const qs: HkQuestion[] = [
    { t: 'match' as const, es: hkTakeSome(hs, 5) },
    ...hkMix(es, pool, ['vi2en', 'en2vi', 'type', 'cloze', 'audio', 'vi2en']),
    ...hkTakeSome(
      pool.filter(e => e.lv !== 'h' && /\s/.test(e.word)),
      6,
    )
      .map(e => hkCloze(e, pool))
      .filter((x): x is HkQCloze => !!x),
  ].slice(0, 30);
  hkRun({
    title: `Kiểm tra tổng hợp ${k} · Day ${hkPad(k * 10 - 9)}–${hkPad(k * 10)}`,
    qs,
    reward: 40,
    test: true,
    onEnd: pct => {
      const st = hkState() as Record<string, any>;
      st['ck' + k] = Math.max(st['ck' + k] || 0, pct);
      saveProfile();
    },
  });
}

function hkStartMiss(): void {
  const st = hkState();
  const ids = Object.entries(st.miss)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([id]) => id);
  const byId = hkData().byId;
  const es = ids.map(id => byId.get(id)).filter((x): x is HkEntry => !!x);
  if (es.length < 4) return;
  const pool = hkData().days.flatMap(d => d.all).filter(e => es.some(x => Math.abs(x.day - e.day) <= 1));
  hkRun({ title: 'Luyện lại từ hay sai', qs: hkMix(shuffle(es), pool, ['vi2en', 'type', 'en2vi', 'audio']), reward: 10 });
}

function hkStartFlash(n: number): void {
  const d = hkDayData(n);
  if (!d) return;
  hkRun({ title: `Day ${hkPad(n)} · Lật thẻ nhanh`, qs: d.H.map(e => ({ t: 'flash', e })), reward: 5, back: n });
}

/* ---------- runner ---------- */
interface HkRunOptions {
  title: string;
  qs: HkQuestion[];
  reward: number;
  test?: boolean;
  onEnd?: (pct: number) => void;
  back?: number;
}
interface HkSession extends HkRunOptions {
  i: number;
  pts: number;
  max: number;
  wrong: HkEntry[];
  start: number;
}

let HQ: HkSession | null = null;

function hkRun(o: HkRunOptions): void {
  if (!o.qs.length) {
    toast('Chưa đủ câu hỏi.', 'err');
    return;
  }
  HQ = { ...o, i: 0, pts: 0, max: 0, wrong: [], start: now() };
  S.busy = true;
  const main = $('#main')!;
  main.innerHTML = `<div class="game-shell">
    <div class="g-top"><button class="icon-btn" id="g-exit" aria-label="Thoát">✕</button><b>${esc(o.title)}</b><div class="progress"><i id="g-prog" style="width:0%"></i></div><span class="g-score" id="g-score">0/${o.qs.length}</span></div>
    <section class="card" id="g-body"></section></div>`;
  $('#g-exit')!.onclick = () => {
    hkStop();
    HK.day = o.back || HK.day;
    render();
  };
  hkNext();
}

export function hkStop(): void {
  S.cleanup.forEach(f => f());
  S.cleanup = [];
  S.onKey = null;
  S.busy = false;
  Speech.cancel();
}

function hkProg(): void {
  if (!HQ) return;
  const p = $('#g-prog');
  if (p) p.style.width = (HQ.i / HQ.qs.length) * 100 + '%';
  const s = $('#g-score');
  if (s) s.textContent = `${HQ.i}/${HQ.qs.length}`;
}

function hkMark(e: HkEntry | null, ok: boolean): void {
  if (!e || !HQ) return;
  const st = hkState();
  if (ok) {
    if (st.miss[e.id]) st.miss[e.id] = Math.max(0, st.miss[e.id] - 1);
  } else {
    st.miss[e.id] = (st.miss[e.id] || 0) + 1;
    if (!HQ.wrong.includes(e)) HQ.wrong.push(e);
  }
  addLog('g', 1);
  const w = hkCards().get(e.id);
  if (w) {
    w.enc = (w.enc || 0) + 1;
    if (isDue(w)) {
      w.srs = FSRS.schedule(w.srs, ok ? 3 : 1, now(), S.profile.settings.retention);
      addLog('r', 1);
      if (ok) addLog('c', 1);
    }
    persistWord(w);
  }
}

function hkFeedback(body: HTMLElement, ok: boolean, html: string, e: HkEntry | null, extra = ''): void {
  if (!HQ) return;
  Sfx.play(ok ? 'ok' : 'bad');
  const fb = document.createElement('div');
  fb.className = 'stack';
  fb.style.marginTop = '16px';
  fb.innerHTML = `<div class="verdict ${ok ? 'ok' : 'no'}">${ok ? 'Chính xác!' : 'Chưa đúng.'} ${html || ''}</div>
    ${e ? `<div class="hk-fb"><b>${esc(e.word)}</b>${sayBtn(e.word)}${e.pos ? `<span class="pos">${esc(e.pos)}</span>` : ''}<span>${esc(e.vi)}</span></div>` : ''}${extra}
    <div class="row" style="justify-content:center"><button class="btn primary" id="g-next">Tiếp tục <span class="kbd">Enter</span></button></div>`;
  body.appendChild(fb);
  if (e && S.profile.settings.autoplay) Speech.speak(e.word);
  let moved = false;
  const shown = now();
  const go = () => {
    if (moved || !HQ) return;
    moved = true;
    clearTimeout(tm);
    HQ.i++;
    hkNext();
  };
  $('#g-next', body)!.onclick = go;
  const tm = ok ? setTimeout(go, 1300) : undefined;
  S.cleanup.push(() => clearTimeout(tm));
  S.onKey = ev => {
    if ((ev.key === 'Enter' || ev.key === ' ') && now() - shown > 250) {
      ev.preventDefault();
      go();
    }
  };
  fb.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function hkNext(): void {
  const body = $('#g-body');
  if (!body || !HQ) return;
  S.cleanup.forEach(f => f());
  S.cleanup = [];
  S.onKey = null;
  hkProg();
  if (HQ.i >= HQ.qs.length) return hkEnd(body);
  const q = HQ.qs[HQ.i];
  if (q.t === 'mcq') return hkMcq(body, q);
  if (q.t === 'type') return hkType(body, q);
  if (q.t === 'match') return hkMatch(body, q);
  if (q.t === 'cloze') return hkClozeQ(body, q);
  if (q.t === 'ai') return hkAiQ(body, q);
  if (q.t === 'flash') return hkFlash(body, q);
}

function hkChoices(body: HTMLElement, labels: string[], correctIdx: number, onPick: (ok: boolean) => void, en: boolean): void {
  const box = $('.choices', body)!;
  box.innerHTML = labels.map((l, i) => `<button class="choice ${en ? 'en' : ''}" data-i="${i}"><span class="k">${i + 1}</span>${esc(l)}</button>`).join('');
  let done = false;
  const choose = (i: number) => {
    if (done) return;
    done = true;
    $$<HTMLButtonElement>('.choice', box).forEach((b, k) => {
      b.disabled = true;
      if (k === correctIdx) b.classList.add('right');
      else if (k === i) b.classList.add('wrong');
    });
    onPick(i === correctIdx);
  };
  box.onclick = e => {
    const b = (e.target as Element).closest<HTMLElement>('.choice');
    if (b && b.dataset.i !== undefined) choose(+b.dataset.i);
  };
  S.onKey = e => {
    const k = +e.key;
    if (k >= 1 && k <= labels.length) choose(k - 1);
  };
}

function hkMcq(body: HTMLElement, q: HkQMcq): void {
  const e = q.e;
  const en = q.dir !== 'en2vi';
  const head =
    q.dir === 'en2vi'
      ? `<div class="q-lbl">Nghĩa của từ này là gì?</div><div class="hk-big">${esc(e.word)}</div><div class="meta-row" style="justify-content:center">${e.pos ? `<span class="pos">${esc(e.pos)}</span>` : ''}${sayBtn(e.word)}</div>`
      : q.dir === 'audio'
        ? `<div class="q-lbl">Nghe và chọn từ đúng</div><button class="mic" id="play" aria-label="Nghe lại">🔊</button>`
        : `<div class="q-lbl">Từ tiếng Anh nào có nghĩa là</div><div class="prompt" style="font-size:22px;font-weight:800">${esc(e.vi)}</div>${e.pos ? `<span class="pos">${esc(e.pos)}</span>` : ''}`;
  body.innerHTML = `<div class="g-q">${head}<div class="choices"></div></div>`;
  if (q.dir === 'audio') {
    Speech.speak(e.word);
    $('#play', body)!.onclick = () => Speech.speak(e.word);
  }
  const labels = q.opts.map(o => (q.dir === 'en2vi' ? o.vi.split(';')[0] : o.word));
  hkChoices(
    body,
    labels,
    q.opts.indexOf(e),
    ok => {
      if (!HQ) return;
      hkMark(e, ok);
      HQ.pts += ok ? 1 : 0;
      HQ.max++;
      hkFeedback(body, ok, '', e);
    },
    en,
  );
}

function hkType(body: HTMLElement, q: HkQType): void {
  const e = q.e;
  body.innerHTML = `<div class="g-q"><div class="q-lbl">Gõ từ tiếng Anh</div><div class="prompt" style="font-size:22px;font-weight:800">${esc(e.vi)}</div>
    <div class="meta-row" style="justify-content:center">${e.pos ? `<span class="pos">${esc(e.pos)}</span>` : ''}<span class="small muted">${e.word.split(' ').length > 1 ? e.word.split(' ').length + ' từ · ' : ''}bắt đầu bằng "<b>${esc(e.word[0])}</b>" · ${e.word.replace(/\s/g, '').length} chữ cái</span></div>
    <form id="tf" class="row" style="justify-content:center;width:100%"><input id="ti" autocomplete="off" autocapitalize="off" spellcheck="false" style="max-width:360px;font-family:var(--font-word);font-size:20px;text-align:center" aria-label="Nhập từ"><button class="btn primary">Kiểm tra</button></form>
    <button class="btn sm ghost" id="skip">Không nhớ</button></div>`;
  const inp = $<HTMLInputElement>('#ti', body)!;
  setTimeout(() => inp.focus(), 50);
  let done = false;
  const finish = (v: string) => {
    if (done || !HQ) return;
    done = true;
    inp.disabled = true;
    const alts = e.word.split(/\s*\/\s*/).map(norm);
    const a = norm(v);
    const ok = alts.includes(a) || (a.length >= 6 && alts.some(x => lev(a, x) <= 1));
    const near = ok && !alts.includes(a);
    hkMark(e, ok);
    HQ.pts += ok ? 1 : 0;
    HQ.max++;
    hkFeedback(
      body,
      ok,
      near ? `Gần đúng, chú ý chính tả: <span class="ans">${esc(e.word)}</span>` : ok ? '' : `Đáp án: <span class="ans">${esc(e.word)}</span>`,
      e,
    );
  };
  $('#tf', body)!.onsubmit = ev => {
    ev.preventDefault();
    if (inp.value.trim()) finish(inp.value);
  };
  $('#skip', body)!.onclick = () => finish('');
}

function hkMatch(body: HTMLElement, q: HkQMatch): void {
  const es = q.es;
  const L = shuffle(es);
  const R = shuffle(es);
  let sel: HTMLElement | null = null;
  const missed = new Set<string>();
  let left = es.length;
  body.innerHTML = `<div class="stack"><div class="q-lbl" style="text-align:center">${esc(q.lbl || 'Nối từ với nghĩa đúng')}</div><div class="match"><div class="col">${L.map(e => `<button class="mt en" data-side="L" data-id="${e.id}">${esc(e.word)}</button>`).join('')}</div>
    <div class="col">${R.map(e => `<button class="mt" data-side="R" data-id="${e.id}">${esc(e.vi.split(';')[0])}</button>`).join('')}</div></div></div>`;

  body.querySelector('.match')!.addEventListener('click', ev => {
    const b = (ev.target as Element).closest<HTMLElement>('.mt');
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
      const e = hkData().byId.get(a.dataset.id || '') || null;
      if (e) hkMark(e, !missed.has(e.id));
      if (--left === 0 && HQ) {
        const got = es.filter(e2 => !missed.has(e2.id)).length;
        HQ.pts += got / es.length;
        HQ.max++;
        setTimeout(() => {
          if (!HQ) return;
          HQ.i++;
          hkNext();
        }, 450);
      }
    } else {
      Sfx.play('bad');
      [a, b].forEach(x => {
        x.classList.add('wrong');
        setTimeout(() => x.classList.remove('wrong'), 400);
      });
      const id = a.dataset.side === 'L' ? a.dataset.id : b.dataset.id;
      if (id) missed.add(id);
    }
  });
}

function hkClozeQ(body: HTMLElement, q: HkQCloze): void {
  body.innerHTML = `<div class="g-q"><div class="q-lbl">Chọn từ đúng điền vào chỗ trống</div><div class="hk-cloze">${esc(q.text).replace('_____', '<span class="blank">_____</span>')}</div><div class="small muted">${esc(q.e.vi)}</div><div class="choices"></div></div>`;
  hkChoices(
    body,
    q.opts,
    q.opts.indexOf(q.ans),
    ok => {
      if (!HQ) return;
      hkMark(q.e, ok);
      HQ.pts += ok ? 1 : 0;
      HQ.max++;
      hkFeedback(body, ok, ok ? '' : `Đáp án: <span class="ans">${esc(q.ans)}</span>`, q.e);
    },
    true,
  );
}

function hkAiQ(body: HTMLElement, q: HkQAi): void {
  body.innerHTML = `<div class="g-q"><div class="q-lbl">Kiểu TOEIC Part 5</div><div class="hk-cloze">${esc(q.q).replace(/-{3,}|_{3,}/, '<span class="blank">-------</span>')}</div><div class="choices"></div></div>`;
  hkChoices(
    body,
    q.opts,
    q.opts.findIndex((o: string) => norm(o) === norm(q.ans)),
    ok => {
      if (!HQ) return;
      if (q.e) hkMark(q.e, ok);
      else if (!ok) addLog('g', 1);
      HQ.pts += ok ? 1 : 0;
      HQ.max++;
      hkFeedback(
        body,
        ok,
        ok ? '' : `Đáp án: <span class="ans">${esc(q.ans)}</span>`,
        q.e,
        `<div class="small muted" style="text-align:center">${esc(q.vi || '')}${q.why ? '<br>💡 ' + esc(q.why) : ''}</div>`,
      );
    },
    true,
  );
}

function hkFlash(body: HTMLElement, q: HkQFlash): void {
  const e = q.e;
  body.innerHTML = `<div class="stack" style="gap:16px"><div class="fc-wrap"><div class="fc" id="fcard" tabindex="0" role="button" aria-label="Lật thẻ">
      <div class="fc-face"><div class="hk-big">${esc(e.word)}</div><div class="meta-row" style="justify-content:center">${e.pos ? `<span class="pos">${esc(e.pos)}</span>` : ''}${sayBtn(e.word)}</div><span class="small muted">Chạm để lật · <span class="kbd">Space</span></span></div>
      <div class="fc-face fc-back"><div style="font-size:24px;font-weight:800">${esc(e.vi)}</div></div></div></div>
    <div class="row" style="justify-content:center"><button class="btn big" id="no" style="color:var(--danger)">✗ Chưa nhớ <span class="kbd">←</span></button><button class="btn big primary" id="yes">✓ Đã nhớ <span class="kbd">→</span></button></div></div>`;
  const card = $('#fcard', body)!;
  if (S.profile.settings.autoplay) Speech.speak(e.word);
  const flip = () => card.classList.toggle('flip');
  const ans = (ok: boolean) => {
    if (!HQ) return;
    if (!ok && !HQ.wrong.includes(e)) HQ.wrong.push(e);
    HQ.pts += ok ? 1 : 0;
    HQ.max++;
    Sfx.play(ok ? 'ok' : 'bad');
    HQ.i++;
    hkNext();
  };
  card.onclick = ev => {
    if (!(ev.target as Element).closest('[data-say]')) flip();
  };
  $('#no', body)!.onclick = () => ans(false);
  $('#yes', body)!.onclick = () => ans(true);
  S.onKey = ev => {
    if (ev.key === ' ' || ev.key === 'Enter') {
      ev.preventDefault();
      flip();
    } else if (ev.key === 'ArrowRight') ans(true);
    else if (ev.key === 'ArrowLeft') ans(false);
  };
}

function hkEnd(body: HTMLElement): void {
  const o = HQ;
  hkStop();
  if (!o) return;
  const pct = o.max ? Math.round((o.pts / o.max) * 100) : 0;
  const coins = Math.round((o.reward * pct) / 100) + (pct === 100 ? 5 : 0);
  addCoins(coins);
  if (o.onEnd) o.onEnd(pct);
  if (pct >= 80) {
    Sfx.play('win');
    celebrate();
  }
  const pb = $('#g-prog');
  if (pb) pb.style.width = '100%';
  const st = o.test ? hkStars(pct) : 0;
  const n = o.back;
  const wrong = o.wrong;
  body.innerHTML = `<div class="done-card">
    <div class="big-n">${pct}%</div>${o.test ? hkStarHtml(st).replace('hk-stars', 'hk-stars big') : ''}
    <h2>${pct >= 90 ? 'Xuất sắc!' : pct >= HK_PASS ? 'Đạt rồi, làm tốt lắm!' : pct >= 40 ? 'Cố thêm chút nữa!' : 'Đừng nản, ôn lại nhé!'}</h2>
    <p class="muted">${o.test ? (pct >= HK_PASS ? (n && n < 30 ? `Đã qua chặng. Day ${hkPad(n + 1)} đã mở.` : 'Đã qua bài kiểm tra.') : `Cần ${HK_PASS}% để qua chặng.`) + ' · ' : ''}Nhận <b style="color:var(--coin)">+${coins} $</b></p>
    ${wrong.length ? `<div class="stack" style="align-items:center"><span class="small muted">Từ cần xem lại (${wrong.length})</span><div class="word-chips" style="justify-content:center">${wrong.slice(0, 24).map(e => `<span class="wchip"><b>${esc(e.word)}</b><span>${esc(e.vi.split(';')[0])}</span></span>`).join('')}</div>
      <button class="btn" id="hk-addw">＋ Đưa ${wrong.length} từ này vào ôn tập</button></div>` : ''}
    <div class="row" style="justify-content:center"><button class="btn primary" id="again">Làm lại</button>${n ? `<button class="btn" id="back">Về Day ${hkPad(n)}</button>` : ''}${o.test && pct >= HK_PASS && n && n < 30 ? `<button class="btn" id="nextd">Sang Day ${hkPad(n + 1)} →</button>` : ''}<button class="btn ghost" id="road">Lộ trình</button></div></div>`;

  const aw = $<HTMLButtonElement>('#hk-addw', body);
  if (aw) {
    aw.onclick = () => {
      const by: Record<number, HkEntry[]> = {};
      wrong.forEach(e => (by[e.day] = by[e.day] || []).push(e));
      let k = 0;
      for (const [d, es] of Object.entries(by)) k += hkAddCards(+d, es);
      aw.disabled = true;
      aw.textContent = k ? `✓ Đã thêm ${k} từ` : '✓ Đã có sẵn trong ôn tập';
    };
  }
  $('#again', body)!.onclick = () => {
    const qs = o.qs.map(q => (q.t === 'mcq' ? { ...q, opts: shuffle(q.opts) } : q));
    hkRun({
      ...o,
      qs: [...qs.filter(q => q.t === 'match'), ...(o.qs[0]?.t === 'flash' ? qs : shuffle(qs.filter(q => q.t !== 'match')))],
    });
  };
  const bk = $('#back', body);
  if (bk && n) bk.onclick = () => {
    HK.day = n;
    render();
    window.scrollTo(0, 0);
  };
  const nx = $('#nextd', body);
  if (nx && n) nx.onclick = () => {
    HK.day = n + 1;
    render();
    window.scrollTo(0, 0);
  };
  $('#road', body)!.onclick = () => {
    HK.day = null;
    render();
    window.scrollTo(0, 0);
  };
  S.onKey = e => {
    if (e.key === 'Enter') ($('#again', body) as HTMLElement | null)?.click();
  };
}

/* ---------- AI helpers ---------- */
async function hkGenAi(n: number, btn: HTMLButtonElement): Promise<void> {
  const d = hkDayData(n);
  if (!d) return;
  const words = hkTakeSome(d.H, 14).map(e => `${e.word} (${e.pos}: ${e.vi})`);
  const prompt = `Bạn là giáo viên luyện thi TOEIC. Viết 12 câu trắc nghiệm kiểu TOEIC Part 5 (Incomplete Sentences), mỗi câu kiểm tra MỘT từ trong danh sách sau (chủ đề: ${d.topic}):
${words.join('\n')}

Yêu cầu:
- Câu tiếng Anh tự nhiên, ngữ cảnh công sở/kinh doanh, 12–22 từ, chỗ trống ghi là -------.
- 4 lựa chọn. Đáp án là từ trong danh sách (có thể ở dạng đúng ngữ pháp như -s, -ed). 3 lựa chọn sai là từ cùng từ loại hoặc cùng họ từ (ví dụ: impressed / impressive / impression / impress) để giống đề thật.
- Câu phải do bạn tự viết, không chép từ sách.
- "vi": dịch câu hoàn chỉnh sang tiếng Việt. "why": giải thích ngắn bằng tiếng Việt vì sao chọn đáp án đó (dấu hiệu ngữ pháp hoặc nghĩa).
Chỉ trả về JSON hợp lệ, không thêm chữ nào khác:
[{"word":"từ gốc trong danh sách","q":"câu có -------","options":["A","B","C","D"],"answer":"đáp án","vi":"...","why":"..."}]`;
  btn.disabled = true;
  const old = btn.innerHTML;
  btn.innerHTML = '<span class="spin"></span> AI đang viết câu…';
  try {
    const res = await askAI(prompt, { tier: 'default' });
    let arr: any = parseJSON(res.text);
    if (!Array.isArray(arr)) arr = (arr && (arr.items || arr.questions)) || [];
    arr = arr
      .filter((x: any) => x && x.q && Array.isArray(x.options) && x.options.length >= 3 && x.answer && x.options.some((o: any) => norm(o) === norm(x.answer)))
      .map((x: any) => ({ word: S_(x.word), q: S_(x.q), options: x.options.map(S_).slice(0, 4), answer: S_(x.answer), vi: S_(x.vi), why: S_(x.why) }));
    if (!arr.length) throw new Error('empty');
    hkState().ai[n] = arr;
    saveProfile();
    toast(`Đã tạo ${arr.length} câu kiểu Part 5. Chúng sẽ có trong Daily Checkup và bài kiểm tra.`, 'ok');
    render();
  } catch (e: any) {
    if (!(e && e.code)) toast('AI chưa tạo được câu hỏi, thử lại sau.', 'err');
    btn.disabled = false;
    btn.innerHTML = old;
  }
}

async function hkEnrich(n: number, btn: HTMLButtonElement): Promise<void> {
  const dk = hkDeck(n);
  const ws = [...S.words.values()].filter(w => w.deck === dk.id && !w.example).sort((a, b) => a.created - b.created);
  if (!ws.length) {
    toast('Các thẻ của ngày này đã có ví dụ.');
    return;
  }
  const ok = await confirmBox(
    `AI sẽ bổ sung phiên âm, ví dụ, collocation và họ từ cho ${ws.length} thẻ của Day ${hkPad(n)} (giữ nguyên nghĩa theo sách). Việc này mất vài phút.`,
    'Bắt đầu',
    false,
  );
  if (!ok) return;
  btn.disabled = true;
  let done = 0;
  S.busy = true;
  const KEYS: (keyof WordItem)[] = [
    'ipa',
    'ipa_us',
    'syll',
    'cefr',
    'register',
    'def_en',
    'core',
    'suggest',
    'example',
    'example_vi',
    'senses',
    'synonyms',
    'antonyms',
    'related',
    'collocations',
    'family',
    'grammar',
    'mistakes',
    'memory',
    'mnemonic',
    'emoji',
    'func',
    'structure',
    'variations',
    'examples',
  ];
  try {
    for (let i = 0; i < ws.length; i += 3) {
      const batch = ws.slice(i, i + 3);
      btn.innerHTML = `<span class="spin"></span> ${done}/${ws.length}`;
      let data: any[];
      try {
        data = await aiGenerate(
          batch.map(w => ({ word: w.word, context: 'Nghĩa: ' + w.vi })),
          'word',
        );
      } catch (e: any) {
        if (e && e.code) break;
        continue;
      }
      batch.forEach((w, k) => {
        const o = data[k] || data.find((x: any) => norm(x.word) === norm(w.word));
        if (!o) return;
        const nw = makeWord(o, w.deck);
        for (const key of KEYS) {
          const v = nw[key] as any;
          if (v && (Array.isArray(v) ? v.length : typeof v === 'object' ? Object.values(v).some(Boolean) : true)) {
            (w as any)[key] = v;
          }
        }
        if (o.vi && norm(o.vi) !== norm(w.vi)) w.def_vi_ai = S_(o.vi);
        persistWord(w);
        done++;
      });
    }
  } finally {
    S.busy = false;
  }
  toast(`Đã bổ sung nội dung cho ${done} thẻ.`, done ? 'ok' : 'err');
  render();
}
