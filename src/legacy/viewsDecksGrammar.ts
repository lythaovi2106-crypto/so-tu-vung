import { aiGenerate, aiHint, aiImage, aiMemory, aiOn, grammarDecks } from '../core/ai';
import { FLOW, GK, GK_ORDER, GRAMMAR_PRESETS, METHOD, typeOf } from '../core/sampleData';
import {
  DK,
  GR,
  S,
  confirmBox,
  deckById,
  deckOf,
  deckStats,
  deleteDecks,
  deleteFolderTree,
  folderById,
  makeWord,
  persistWord,
  render,
  saveProfile,
  setScope,
  toast,
  wordsInDeck,
} from '../core/store';
import type { DeckItem, FolderItem, ItemType, WordItem } from '../core/types';
import { $, $$, esc, now, rid } from '../core/utils';
import {
  TYPE_HELP,
  allGrammarMap,
  deleteDeckFlow,
  folderMap,
  generateList,
  openCustomStudy,
  openDeckEditor,
  openDeckMap,
  openEditor,
  openFolderEditor,
  openGrammarCreator,
  openMindMap,
  openTopicDeck,
  parseInputList,
  renderGrammar,
  suggestForDeck,
  typeTabs,
} from './modals';
import { mountWordBrowser } from './viewsAddLib';
import { startGame } from './viewsGames';

const FEED_DECK_KEY = 'stv_feed_active_deck';

function pushToNewsfeed(deckIdOrScope: string, label?: string): void {
  try {
    localStorage.setItem(FEED_DECK_KEY, deckIdOrScope);
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(
    new CustomEvent('stv:push-deck-to-feed', { detail: { deckId: deckIdOrScope } }),
  );
  location.hash = 'feed';
  if (label) {
    toast(`🚀 Đã đẩy "${label}" lên Newsfeed!`, 'ok');
  }
}

/* ================= DECKS & FOLDERS ================= */
function kpiTiles(st: ReturnType<typeof deckStats>): string {
  return `<div class="kpis kpi-icons">
    <div class="kpi"><span class="ki" style="background:#1e9be0">☰</span><div><span>TỔNG</span><b>${st.total}</b></div></div>
    <div class="kpi"><span class="ki" style="background:#2fa84f">✓</span><div><span>ĐÃ THUỘC</span><b>${st.mature}</b></div></div>
    <div class="kpi"><span class="ki" style="background:#f0a020">◷</span><div><span>CHƯA THUỘC</span><b>${st.notYet}</b></div></div>
    <div class="kpi"><span class="ki" style="background:#b07cff">%</span><div><span>TỈ LỆ THUỘC</span><b>${st.pct}%</b></div></div>
  </div>`;
}

function deckCard(d: DeckItem): string {
  const st = deckStats('d:' + d.id);
  return `<div class="dcard" data-deck="${esc(d.id)}">
    <div class="dc-top"><span class="dc-ic">${esc(d.icon || '📘')}</span><div class="dc-t"><b>${esc(d.name)}</b>${d.desc ? `<p>${esc(d.desc)}</p>` : ''}</div><input type="checkbox" class="dc-sel" ${DK.sel.has(d.id) ? 'checked' : ''} aria-label="Chọn bộ ${esc(d.name)}"></div>
    <div class="dc-meta"><span>☰ ${st.total} từ</span>${st.todo ? `<span class="due-n">${st.todo} cần học</span>` : st.total ? '<span style="color:var(--ok)">✓ xong hôm nay</span>' : ''}</div>
    <div class="progress thin"><i style="width:${st.pct}%"></i></div>
    <div class="small muted">${st.mature}/${st.total} đã thuộc</div>
    <div class="dc-actions"><button class="btn sm primary" data-act="open">Xem</button><button class="icon-btn" data-act="feed" title="Đẩy toàn bộ từ trong bộ này lên Newsfeed" aria-label="Đẩy lên Newsfeed">🚀</button><button class="icon-btn" data-act="study" title="Học bộ này" aria-label="Học bộ này">▶</button><button class="icon-btn" data-act="games" title="Chơi game với bộ này" aria-label="Chơi game">🎮</button><button class="icon-btn" data-act="map" title="Sơ đồ tư duy" aria-label="Sơ đồ tư duy">🗺</button><button class="icon-btn" data-act="edit" title="Sửa" aria-label="Sửa">✎</button><button class="icon-btn" data-act="del" title="Xoá" aria-label="Xoá">🗑</button></div>
  </div>`;
}

function folderCard(f: FolderItem): string {
  const st = deckStats('f:' + f.id);
  const n = S.profile.decks.filter(d => d.folder === f.id).length;
  return `<div class="dcard folder" data-folder="${esc(f.id)}">
    <div class="dc-top"><span class="dc-ic">${esc(f.icon || '📁')}</span><div class="dc-t"><b>${esc(f.name)}</b><p>Folder · ${n} bộ</p></div></div>
    <div class="dc-meta"><span>☰ ${st.total} từ</span>${st.todo ? `<span class="due-n">${st.todo} cần học</span>` : ''}</div>
    <div class="progress thin"><i style="width:${st.pct}%"></i></div>
    <div class="small muted">${st.mature}/${st.total} đã thuộc</div>
    <div class="dc-actions"><button class="btn sm primary" data-act="fopen">Mở</button><button class="icon-btn" data-act="ffeed" title="Đẩy cả folder lên Newsfeed" aria-label="Đẩy cả folder lên Newsfeed">🚀</button><button class="icon-btn" data-act="fstudy" title="Học cả folder" aria-label="Học cả folder">▶</button><button class="icon-btn" data-act="fgames" title="Chơi game với cả folder" aria-label="Chơi game">🎮</button><button class="icon-btn" data-act="fedit" title="Sửa" aria-label="Sửa">✎</button><button class="icon-btn" data-act="fdel" title="Xoá" aria-label="Xoá">🗑</button></div>
  </div>`;
}

export function goStudy(scope: string): void {
  setScope(scope);
  location.hash = 'study';
}

export function goGames(scope: string): void {
  setScope(scope);
  location.hash = 'games';
}

export function viewDecks(main: HTMLElement): void {
  if (DK.open && !deckById(DK.open)) DK.open = null;
  if (DK.folder && !folderById(DK.folder)) DK.folder = null;
  if (DK.open) return deckDetail(main, deckById(DK.open)!);

  const p = S.profile;
  const f = DK.folder ? folderById(DK.folder) : undefined;
  const folders = f ? [] : p.folders;
  const decks = f ? p.decks.filter(d => d.folder === f.id) : p.decks.filter(d => !d.folder || !folderById(d.folder));
  const scope = f ? 'f:' + f.id : 'all';
  const st = deckStats(scope);

  main.innerHTML = `<div class="page">
    <div class="page-head"><div>${
      f
        ? `<div class="crumbs"><a href="#decks" data-crumb="root">Bộ của tôi</a> /</div><h1>${esc(f.icon || '📁')} ${esc(f.name)}</h1>`
        : '<h1>Bộ của tôi</h1><p>Sắp xếp từ vựng theo chuyên đề: TOEIC, IELTS, chủ đề, bài báo bạn đọc…</p>'
    }</div>
      ${
        f
          ? `<div class="row"><button class="btn primary" data-act="fstudy">▶ Học cả folder${st.todo ? ' · ' + st.todo : ''}</button><button class="btn" data-act="ffeed">🚀 Đẩy lên Newsfeed</button><button class="btn" data-act="fgames">🎮 Chơi game</button><button class="btn" data-act="fmap">🗺 Sơ đồ folder</button><button class="btn sm" data-act="fedit">✎ Sửa folder</button></div>`
          : ''
      }</div>
    <div class="row">
      <button class="btn primary big" data-act="newdeck">＋ Tạo bộ từ</button>
      ${f ? '' : '<button class="btn big btn-folder" data-act="newfolder">＋ Tạo folder</button>'}
      <button class="btn big" data-act="topic" ${aiOn() ? '' : `disabled title="${esc(aiHint())}"`}>✨ Tạo bộ theo chủ đề</button>
      ${f ? '' : '<button class="btn big" data-act="cleanup">🧹 Dọn bộ rác / chưa học</button>'}
    </div>
    ${
      DK.sel.size
        ? `<div class="bulk"><b>Đã chọn ${DK.sel.size} bộ</b><button class="btn sm primary" data-act="selstudy">▶ Học các bộ đã chọn</button><button class="btn sm" data-act="selfeed">🚀 Đẩy lên Newsfeed</button><button class="btn sm" data-act="selgames">🎮 Chơi game</button><button class="btn sm danger" data-act="seldelete">🗑 Xoá các bộ đã chọn</button><select class="btn sm" id="sel-move" style="width:auto" aria-label="Chuyển vào folder"><option value="">Chuyển vào folder…</option><option value="__none">(Không thuộc folder nào)</option>${p.folders
            .map(x => `<option value="${esc(x.id)}">📁 ${esc(x.name)}</option>`)
            .join('')}</select><button class="btn sm ghost" data-act="selclear">Bỏ chọn</button></div>`
        : ''
    }
    ${kpiTiles(st)}
    ${
      folders.length || decks.length
        ? `<div class="deck-grid">${folders.map(folderCard).join('')}${decks.map(deckCard).join('')}</div>`
        : `<div class="card empty"><b>${f ? 'Folder này chưa có bộ nào' : 'Chưa có bộ từ nào'}</b><span>Tạo một bộ mới, hoặc để AI gợi ý từ cho một chủ đề như "TOEIC Part 1".</span></div>`
    }
    <p class="small muted">Mẹo: tick ô vuông trên nhiều bộ để học, chơi game hoặc đẩy lên Newsfeed cùng lúc.</p>
  </div>`;

  const mv = $<HTMLSelectElement>('#sel-move', main);
  if (mv) {
    mv.onchange = e => {
      const v = (e.target as HTMLSelectElement).value;
      if (!v) return;
      DK.sel.forEach(id => {
        const d = deckById(id);
        if (d) d.folder = v === '__none' ? '' : v;
      });
      saveProfile();
      toast('Đã chuyển ' + DK.sel.size + ' bộ.', 'ok');
      DK.sel.clear();
      render();
    };
  }

  main.addEventListener('click', async e => {
    const target = e.target as Element;
    const cr = target.closest<HTMLElement>('[data-crumb]');
    if (cr) {
      e.preventDefault();
      DK.open = null;
      DK.folder = cr.dataset.crumb === 'root' ? null : cr.dataset.crumb || null;
      render();
      return;
    }
    const sel = target.closest<HTMLInputElement>('.dc-sel');
    if (sel) {
      const id = sel.closest<HTMLElement>('[data-deck]')?.dataset.deck;
      if (id) {
        sel.checked ? DK.sel.add(id) : DK.sel.delete(id);
        render();
      }
      return;
    }
    const act = target.closest<HTMLElement>('[data-act]')?.dataset.act;
    const dId = target.closest<HTMLElement>('[data-deck]')?.dataset.deck;
    const fId = target.closest<HTMLElement>('[data-folder]')?.dataset.folder || (f && f.id);
    if (!act) {
      if (dId) {
        DK.open = dId;
        render();
      } else if (target.closest('[data-folder]') && fId) {
        DK.folder = fId;
        render();
      }
      return;
    }
    if (act === 'newdeck') {
      const d = await openDeckEditor(null, { folder: f ? f.id : '' });
      if (d) render();
    }
    if (act === 'newfolder') {
      const nf = await openFolderEditor(null);
      if (nf) render();
    }
    if (act === 'topic') openTopicDeck({ folder: f ? f.id : '' });
    if (act === 'cleanup') {
      const candidates = p.decks.filter(deck => {
        const words = wordsInDeck('d:' + deck.id, true);
        const hasProgress = words.some(
          word =>
            (word.srs?.reps || 0) > 0 ||
            (word.srs?.state || 0) > 0 ||
            Boolean(word.srs?.last) ||
            (word.srs?.ivl || 0) > 0,
        );
        return words.length === 0 || !hasProgress;
      });
      if (!candidates.length) {
        toast('Không có bộ trống hoặc chưa học nào cần dọn.', 'ok');
        return;
      }
      const wordCount = candidates.reduce(
        (sum, deck) => sum + wordsInDeck('d:' + deck.id, true).length,
        0,
      );
      const names = candidates.map(deck => deck.name).join(', ');
      if (
        await confirmBox(
          `Sẽ xoá ${candidates.length} bộ không có tiến độ học (${wordCount} từ): ${names}. Toàn bộ từ trong các bộ này cũng sẽ bị xoá và ghi dấu để không được đồng bộ khôi phục. Các bộ có tiến độ sẽ được giữ nguyên.`,
          'Dọn bộ rác',
        )
      ) {
        const result = deleteDecks(
          candidates.map(deck => deck.id),
          true,
        );
        DK.sel.clear();
        render();
        toast(`Đã dọn ${result.decks} bộ và ${result.words} từ.`, 'ok');
      }
    }
    if (act === 'open' && dId) {
      DK.open = dId;
      render();
    }
    if (act === 'feed' && dId) {
      const dd = deckById(dId);
      pushToNewsfeed(dId, dd?.name || dId);
    }
    if (act === 'study' && dId) goStudy('d:' + dId);
    if (act === 'games' && dId) goGames('d:' + dId);
    if (act === 'edit' && dId) {
      const d = await openDeckEditor(deckById(dId) || null);
      if (d) render();
    }
    if (act === 'del' && dId) deleteDeckFlow(deckById(dId));
    if (act === 'fopen' && fId) {
      DK.folder = fId;
      render();
    }
    if (act === 'ffeed' && fId) {
      const fo = folderById(fId);
      pushToNewsfeed('f:' + fId, fo?.name || 'Folder');
    }
    if (act === 'fstudy' && fId) goStudy('f:' + fId);
    if (act === 'fgames' && fId) goGames('f:' + fId);
    if (act === 'fmap' && fId) {
      const fo = folderById(fId);
      if (fo) openMindMap(folderMap(fo), { title: fo.name, sub: 'Bấm vào một bộ để mở rộng nhánh' });
    }
    if (act === 'map' && dId) {
      const dd = deckById(dId);
      if (dd) openDeckMap(dd);
    }
    if (act === 'fedit' && fId) {
      const x = await openFolderEditor(folderById(fId) || null);
      if (x) render();
    }
    if (act === 'fdel' && fId) {
      const fo = folderById(fId);
      if (!fo) return;
      if (
        await confirmBox(
          `Xoá folder "${fo.name}" và toàn bộ folder con bên trong? Các bộ từ sẽ được chuyển ra ngoài để không bị mất.`,
          'Xoá folder',
        )
      ) {
        const removed = deleteFolderTree(fId);
        DK.folder = null;
        DK.sel.clear();
        saveProfile();
        render();
        toast(`Đã xoá ${removed.size} folder và lưu dấu xóa.`, 'ok');
      }
    }
    if (act === 'selstudy') goStudy('m:' + [...DK.sel].join(','));
    if (act === 'selfeed') {
      pushToNewsfeed('m:' + [...DK.sel].join(','), `${DK.sel.size} bộ đã chọn`);
    }
    if (act === 'selgames') goGames('m:' + [...DK.sel].join(','));
    if (act === 'seldelete') {
      const ids = [...DK.sel];
      const wordCount = ids.reduce(
        (sum, id) => sum + wordsInDeck('d:' + id, true).length,
        0,
      );
      if (
        await confirmBox(
          `Xoá vĩnh viễn ${ids.length} bộ đã chọn cùng toàn bộ ${wordCount} từ bên trong? Bộ và từ đã xoá sẽ được ghi dấu để không bị Gist khôi phục.`,
          'Xoá các bộ đã chọn',
        )
      ) {
        const result = deleteDecks(ids, true);
        render();
        toast(`Đã xoá ${result.decks} bộ và ${result.words} từ.`, 'ok');
      }
    }
    if (act === 'selclear') {
      DK.sel.clear();
      render();
    }
  });
}

let DD_TYPE: ItemType = 'word';
export function deckDetail(main: HTMLElement, d: DeckItem, opts: { from?: string } = {}): void {
  const f = folderById(d.folder);
  const sc = 'd:' + d.id;
  const st = deckStats(sc);
  const isG = d.kind === 'grammar';
  const fromG = opts.from === 'grammar';
  const ov = isG ? wordsInDeck(sc, true).find(w => typeOf(w) === 'grammar') : null;
  const gk = isG ? GK_ORDER.map(k => [k, wordsInDeck(sc, true).filter(w => w.gkind === k).length] as const).filter(([, n]) => n) : [];
  const ws = wordsInDeck(sc);
  const noImg = ws.filter(w => !w.image).length;
  const noMem = ws.filter(w => !(w.memory && (w.memory.story || w.memory.roots))).length;
  const old = ws.filter(w => (w.v || 0) < 2).length;
  const helpType = (DD_TYPE === 'gcard' ? 'grammar' : DD_TYPE) as 'word' | 'phrase' | 'grammar';

  main.innerHTML = `<div class="page">
    <div class="crumbs">${
      fromG
        ? '<a href="#grammar" data-crumb="groot">Ngữ pháp</a>'
        : `<a href="#decks" data-crumb="root">Bộ của tôi</a>${f ? ` / <a href="#decks" data-crumb="${esc(f.id)}">${esc(f.icon || '📁')} ${esc(f.name)}</a>` : ''}`
    } / <span>${esc(d.name)}</span></div>
    <section class="card deck-hero"><span class="dh-ic">${esc(d.icon || '📘')}</span><div style="flex:1;min-width:200px"><h1>${esc(d.name)}</h1>${d.desc ? `<p class="muted">${esc(d.desc)}</p>` : ''}</div>
      <div class="row"><button class="btn primary big" data-act="study">▶ Học bộ này${st.todo ? ' · ' + st.todo : ''}</button><button class="btn big" data-act="feed">🚀 Đẩy lên Newsfeed</button><button class="btn big" data-act="games">🎮 Chơi game</button><button class="btn" data-act="map">🗺 Sơ đồ tư duy</button>${
        isG ? '<button class="btn" data-act="drill">🧩 Luyện bài tập</button>' : ''
      }<button class="btn" data-act="custom">Ôn tuỳ chọn</button><button class="btn" data-act="edit">✎ Sửa bộ</button><button class="btn danger" data-act="del">🗑 Xoá bộ</button></div></section>
    ${isG && gk.length ? `<div class="row">${gk.map(([k, n]) => `<span class="chip-s" title="${GK[k].d}">${GK[k].ic} ${GK[k].l}: ${n}</span>`).join('')}</div>` : ''}
    ${ov ? `<details class="card" open><summary class="row between" style="cursor:pointer"><h3>Tổng quan chủ điểm</h3><span class="small muted">bấm để thu gọn</span></summary><div style="margin-top:12px">${renderGrammar(ov, { memoOpen: true })}</div></details>` : ''}
    ${kpiTiles(st)}
    <section class="card stack"><div class="row between"><h3>Thêm vào bộ này</h3><div class="row">${typeTabs('dd-type', helpType)}${
      aiOn() ? '<button class="btn sm" data-act="suggest">✨ Gợi ý theo chủ đề của bộ</button>' : ''
    }</div></div>
      <textarea id="dd-words" rows="3" placeholder="${esc(TYPE_HELP[helpType].ph)}"></textarea>
      <div class="row" style="justify-content:flex-end"><button class="btn" data-act="inbox">Lưu vào hộp chờ</button><button class="btn" data-act="manual">Thêm thủ công</button><button class="btn primary" data-act="gen" ${
        aiOn() ? '' : 'disabled'
      }>✨ Tạo thẻ bằng AI</button></div>
      <div id="sug-out"></div>
      <div class="gen-list" id="gen-list"></div></section>
    ${
      aiOn() && ws.length && (noImg || noMem || old)
        ? `<section class="card stack"><div class="row between"><div><b>Công cụ ghi nhớ cho cả bộ</b><p class="small muted">Mỗi từ có thêm hình và mẹo nhớ sẽ dễ nhớ hơn. AI làm lần lượt từng từ, bạn có thể dừng bất cứ lúc nào.</p></div><div class="row">${
            old ? `<button class="btn sm" data-act="bulkup" title="Thêm nghĩa cốt lõi, các nghĩa, collocation theo mẫu, lỗi người Việt hay mắc… mà vẫn giữ nguyên tiến độ">⬆ Nâng cấp ${old} thẻ cũ theo mẫu mới</button>` : ''
          }${noImg ? `<button class="btn sm" data-act="bulkimg">🖼 Vẽ hình cho ${noImg} từ chưa có ảnh</button>` : ''}${
            noMem ? `<button class="btn sm" data-act="bulkmem">💡 Thêm mẹo nhớ cho ${noMem} từ</button>` : ''
          }</div></div><div id="bulk-prog" class="small muted"></div></section>`
        : ''
    }
    <section class="stack"><h3>Từ trong bộ</h3><div id="dd-wb"></div></section>
  </div>`;

  mountWordBrowser($('#dd-wb', main)!, sc);
  let stopBulk = false;

  main.addEventListener('click', async e => {
    const target = e.target as Element;
    const cr = target.closest<HTMLElement>('[data-crumb]');
    if (cr) {
      e.preventDefault();
      if (cr.dataset.crumb === 'groot') {
        GR.topic = null;
        render();
        return;
      }
      DK.open = null;
      DK.folder = cr.dataset.crumb === 'root' ? null : cr.dataset.crumb || null;
      if (fromG) location.hash = 'decks';
      else render();
      return;
    }
    if (target.closest('#dd-type')) {
      const b = target.closest<HTMLElement>('[data-type]');
      if (b && b.dataset.type) {
        DD_TYPE = b.dataset.type as ItemType;
        $$('#dd-type [data-type]', main).forEach(x => x.classList.toggle('on', x === b));
        const ht = (DD_TYPE === 'gcard' ? 'grammar' : DD_TYPE) as 'word' | 'phrase' | 'grammar';
        $<HTMLTextAreaElement>('#dd-words', main)!.placeholder = TYPE_HELP[ht].ph.replace(/&#10;/g, '\n');
      }
      return;
    }
    const act = target.closest<HTMLElement>('[data-act]')?.dataset.act;
    if (!act) return;
    if (act === 'map') return openDeckMap(d);
    if (act === 'drill') {
      setScope(sc);
      location.hash = 'games';
      setTimeout(() => startGame('gram'), 80);
      return;
    }
    const ta = $<HTMLTextAreaElement>('#dd-words', main)!;
    if (act === 'study') goStudy(sc);
    if (act === 'feed') pushToNewsfeed(d.id, d.name);
    if (act === 'games') goGames(sc);
    if (act === 'custom') openCustomStudy(sc);
    if (act === 'edit') {
      const x = await openDeckEditor(d);
      if (x) render();
    }
    if (act === 'del') deleteDeckFlow(d);
    if (act === 'manual') {
      const it = parseInputList(ta.value, DD_TYPE === 'word')[0];
      openEditor(null, { word: it?.word || '', context: it?.context || '', deck: d.id, type: DD_TYPE });
    }
    if (act === 'inbox') {
      const items = parseInputList(ta.value, DD_TYPE === 'word');
      if (!items.length) {
        toast('Hãy nhập ít nhất một từ.', 'err');
        return;
      }
      items.forEach(it => S.profile.inbox.push({ id: rid('i'), ...it, type: DD_TYPE, t: now() }));
      saveProfile();
      ta.value = '';
      toast('Đã lưu ' + items.length + ' từ vào hộp chờ.', 'ok');
    }
    if (act === 'gen') {
      const items = parseInputList(ta.value, DD_TYPE === 'word');
      if (!items.length) {
        toast('Hãy nhập ít nhất một mục.', 'err');
        return;
      }
      ta.value = '';
      generateList(items, d.id, $('#gen-list', main)!, undefined, DD_TYPE);
    }
    if (act === 'suggest') suggestForDeck(d, $('#sug-out', main), $('#gen-list', main), DD_TYPE);
    if (act === 'bulkimg' || act === 'bulkmem' || act === 'bulkup') {
      const b = target.closest<HTMLButtonElement>('button')!;
      if (b.dataset.running) {
        stopBulk = true;
        b.textContent = 'Đang dừng…';
        return;
      }
      stopBulk = false;
      b.dataset.running = '1';
      const orig = b.textContent || '';
      b.textContent = '■ Dừng';
      const prog = $('#bulk-prog', main)!;
      const todo = wordsInDeck(sc)
        .filter(w =>
          act === 'bulkimg' ? !w.image : act === 'bulkup' ? (w.v || 0) < 2 : !(w.memory && (w.memory.story || w.memory.roots)),
        )
        .slice(0, 40);
      let done = 0;
      let fail = 0;
      for (const w of todo) {
        if (stopBulk || !document.body.contains(b)) break;
        prog.innerHTML = `<span class="spin"></span> ${
          act === 'bulkimg' ? 'Đang vẽ' : act === 'bulkup' ? 'Đang nâng cấp' : 'Đang nghĩ mẹo cho'
        } “${esc(w.word)}” (${done + 1}/${todo.length})`;
        try {
          if (act === 'bulkimg') w.image = await aiImage(w);
          else if (act === 'bulkup') {
            const [o] = await aiGenerate([{ word: w.word, context: w.context }], typeOf(w));
            const fresh = makeWord(o, w.deck);
            Object.assign(w, {
              ...fresh,
              id: w.id,
              deck: w.deck,
              srs: w.srs,
              created: w.created,
              image: w.image,
              starred: w.starred,
              context: w.context,
              note: w.note,
              mysentence: w.mysentence,
              suspended: w.suspended,
              enc: w.enc || 0,
              asp: w.asp || {},
              parent: w.parent,
            });
          } else {
            const r = await aiMemory(w);
            w.memory = { ...(w.memory || {}), ...r };
            if (!w.mnemonic) w.mnemonic = r.sound || '';
          }
          persistWord(w);
          done++;
        } catch (err: any) {
          fail++;
          if (err && (err.code === 'rate_limited' || err.code === 'not_granted')) break;
        }
      }
      if (document.body.contains(prog)) prog.textContent = `Xong ${done} từ${fail ? `, ${fail} từ chưa làm được` : ''}.`;
      delete b.dataset.running;
      b.textContent = orig;
    }
  });
}

/* ================= METHOD: research behind the app ================= */
export function viewMethod(main: HTMLElement): void {
  main.innerHTML = `<div class="page narrow">
    <div class="page-head"><div><h1>Học sao cho nhớ sâu</h1><p>Những gì nghiên cứu về học từ vựng và ngữ pháp đã chỉ ra, và app áp dụng chúng thế nào.</p></div></div>
    <section class="card stack"><h3>Hành trình của một từ trong app</h3>
      <ol class="flow">${FLOW.map(([a, b]) => `<li><b>${a}</b><span>${b}</span></li>`).join('')}</ol>
      <p class="small muted">Lịch ôn (FSRS) quyết định khi nào gặp lại; kiểu câu hỏi đổi dần từ nhận diện sang tự dùng khi trí nhớ của bạn vững lên.</p></section>
    ${METHOD.map(
      (m, i) => `<section class="card stack method">
      <div class="row" style="gap:12px;flex-wrap:nowrap;align-items:flex-start"><span class="tip-n">${i + 1}</span><h3>${esc(m.t)}</h3></div>
      <div class="m-grid"><div><div class="eyebrow">Nghiên cứu cho thấy</div><p>${esc(m.r)}</p></div><div><div class="eyebrow">App làm gì</div><p>${esc(m.a)}</p></div></div>
      <div class="small muted">Nguồn: ${m.src.map(([l, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(l)}</a>`).join(' · ')}</div>
    </section>`,
    ).join('')}
  </div>`;
}

/* ================= GRAMMAR TOPICS ================= */
function grammarCard(d: DeckItem): string {
  const ws = wordsInDeck('d:' + d.id, true);
  const st = deckStats('d:' + d.id);
  const kinds = GK_ORDER.map(k => [k, ws.filter(w => w.gkind === k).length] as const).filter(([, n]) => n);
  const nEx = ws.reduce((a, w) => a + (w.exercises || []).length, 0);
  return `<div class="dcard" data-gdeck="${esc(d.id)}">
    <div class="dc-top"><span class="dc-ic">${esc(d.icon || '🧩')}</span><div class="dc-t"><b>${esc(d.name)}</b>${d.desc ? `<p>${esc(d.desc)}</p>` : ''}</div>${
      d.level ? `<span class="cefr">${esc(d.level)}</span>` : ''
    }</div>
    <div class="row small" style="gap:6px">${kinds.map(([k, n]) => `<span class="chip-s" title="${GK[k].d}">${GK[k].ic} ${n}</span>`).join('')}<span class="chip-s">${nEx} bài tập</span></div>
    <div class="dc-meta"><span>${st.total} thẻ</span>${st.todo ? `<span class="due-n">${st.todo} cần học</span>` : st.total ? '<span style="color:var(--ok)">✓ xong hôm nay</span>' : ''}</div>
    <div class="progress thin"><i style="width:${st.pct}%"></i></div>
    <div class="dc-actions"><button class="btn sm primary" data-gact="open">Mở</button><button class="icon-btn" data-gact="feed" title="Đẩy chủ điểm lên Newsfeed" aria-label="Đẩy lên Newsfeed">🚀</button><button class="icon-btn" data-gact="study" title="Học chủ điểm" aria-label="Học">▶</button><button class="icon-btn" data-gact="map" title="Sơ đồ tư duy" aria-label="Sơ đồ">🗺</button><button class="icon-btn" data-gact="drill" title="Luyện bài tập" aria-label="Luyện">🧩</button></div>
  </div>`;
}

function grammarCardText(w: WordItem): string {
  return [
    w.word,
    w.vi,
    w.core,
    ...(w.form || []).map(f => f.label + ': ' + f.formula),
    ...(w.uses || []).map(u => u.when + ' – ' + u.example),
    (w.signals || []).join(', '),
    ...(w.contrast || []).map(c => c.vs + ': ' + c.diff),
    ...(w.mistakes || []).map(x => x.wrong + ' → ' + x.right),
  ]
    .filter(Boolean)
    .join('\n');
}

export function viewGrammar(main: HTMLElement): void {
  if (GR.topic && deckById(GR.topic)) return deckDetail(main, deckById(GR.topic)!, { from: 'grammar' });
  GR.topic = null;
  const decks = grammarDecks();
  const loose = wordsInDeck('all').filter(w => typeOf(w) === 'grammar' && !decks.some(d => d.id === deckOf(w)));
  main.innerHTML = `<div class="page">
    <div class="page-head"><div><h1>Ngữ pháp</h1><p>Mỗi chủ điểm được tách thành nhiều thẻ nhỏ, ôn xen kẽ với từ vựng theo lịch lặp lại ngắt quãng.</p></div>
      <div class="row"><button class="btn" id="gr-map" ${decks.length ? '' : 'disabled'}>🗺 Sơ đồ tất cả chủ điểm</button><button class="btn primary big" id="gr-new">＋ Chủ điểm mới</button></div></div>
    <section class="card stack"><b>Cách app giúp bạn nhớ ngữ pháp</b>
      <ol class="flow">
        <li><b>Hiểu bản chất</b><span>Đọc sơ đồ tư duy và thẻ “Bản chất”: hình dung cốt lõi trước khi học thuộc.</span></li>
        <li><b>Nắm công thức</b><span>Thẻ nhỏ hỏi từng phần: khẳng định, phủ định, nghi vấn.</span></li>
        <li><b>Luyện dùng</b><span>Điền vào câu, sửa lỗi, phân biệt với cấu trúc dễ nhầm.</span></li>
        <li><b>Che sơ đồ và tự nhớ lại</b><span>Mở sơ đồ ở chế độ “Che &amp; nhớ lại” để tự dựng lại toàn bộ kiến thức.</span></li>
        <li><b>Tự viết câu</b><span>Viết câu của bạn với cấu trúc, AI chấm. Bài luyện trộn nhiều chủ điểm.</span></li>
      </ol></section>
    ${
      decks.length
        ? `<div class="deck-grid">${decks.map(d => grammarCard(d)).join('')}</div>`
        : `<div class="card empty"><b>Chưa có chủ điểm nào</b><span>Bấm “Chủ điểm mới”, chọn một gợi ý hoặc dán lý thuyết bạn copy trên mạng.</span><div class="row" style="justify-content:center">${GRAMMAR_PRESETS.slice(0, 6)
            .map(p => `<button class="chip" data-pre="${esc(p)}">${esc(p)}</button>`)
            .join('')}</div></div>`
    }
    ${
      loose.length
        ? `<section class="card stack"><b>Thẻ ngữ pháp lẻ (${loose.length})</b><p class="small muted">Thẻ ngữ pháp bạn tạo trước đây ở các bộ khác. Bấm “Tách thành chủ điểm” để có thẻ nhỏ và sơ đồ.</p><div class="word-chips">${loose
            .map(w => `<span class="wchip" style="cursor:default"><b>${esc(w.word)}</b><button class="btn sm" data-split="${esc(w.id)}">Tách thành chủ điểm</button></span>`)
            .join('')}</div></section>`
        : ''
    }
  </div>`;

  main.addEventListener('click', e => {
    const target = e.target as Element;
    if (target.closest('#gr-new')) return openGrammarCreator();
    if (target.closest('#gr-map')) return openMindMap(allGrammarMap(), { title: 'Bản đồ ngữ pháp của tôi', sub: 'Bấm vào một chủ điểm để mở rộng' });
    const pr = target.closest<HTMLElement>('[data-pre]');
    if (pr && pr.dataset.pre) return openGrammarCreator({ topic: pr.dataset.pre });
    const sp = target.closest<HTMLElement>('[data-split]');
    if (sp && sp.dataset.split) {
      const w = S.words.get(sp.dataset.split);
      if (w) openGrammarCreator({ topic: w.word, text: grammarCardText(w) });
      return;
    }
    const act = target.closest<HTMLElement>('[data-gact]')?.dataset.gact;
    const id = target.closest<HTMLElement>('[data-gdeck]')?.dataset.gdeck;
    if (!id) return;
    const d = deckById(id);
    if (!act || act === 'open') {
      GR.topic = id;
      render();
    }
    if (act === 'feed') pushToNewsfeed(id, d?.name || id);
    if (act === 'study') goStudy('d:' + id);
    if (act === 'map' && d) openDeckMap(d);
    if (act === 'drill') {
      setScope('d:' + id);
      location.hash = 'games';
      setTimeout(() => startGame('gram'), 80);
    }
  });
}