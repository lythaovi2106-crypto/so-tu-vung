import { aiExtract, aiHint, aiOn } from '../core/ai';
import { FSRS } from '../core/fsrs';
import { ITEM_TYPES, STATE_LABEL, typeOf } from '../core/sampleData';
import {
  LIB,
  S,
  addLog,
  closeModal,
  confirmBox,
  copyText,
  deckName,
  deckOf,
  deckOptions,
  defaultDeckId,
  deleteWord,
  findByWord,
  folderById,
  makeWord,
  mergeProfile,
  openModal,
  parseColl,
  parseFam,
  persistWord,
  refreshBadges,
  saveProfile,
  scopeOptions,
  setScope,
  stateOf,
  toast,
  wordsInDeck,
} from '../core/store';
import type { ItemType, WordItem } from '../core/types';
import { $, $$, debounce, esc, fmtDue, hl, norm, now, rid, sanitizeHtml, stripTags } from '../core/utils';
import {
  TYPE_HELP,
  bindDeckSelect,
  deckSelect,
  generateList,
  openDeckEditor,
  openEditor,
  openGrammarCreator,
  openWord,
  parseInputList,
  typeTabs,
} from './modals';
import { buildGenPrompt, parseGenResult } from '../core/ai';

export let addTab: 'new' | 'inbox' | 'extract' | 'import' = 'new';
export function setAddTab(tab: 'new' | 'inbox' | 'extract' | 'import'): void {
  addTab = tab;
}
let ADD_TYPE: ItemType = 'word';

export function viewAdd(main: HTMLElement): void {
  const deckDefault = defaultDeckId();
  const inbox = S.profile.inbox;
  main.innerHTML = `<div class="page narrow">
    <div class="page-head"><div><h1>Thêm từ vựng</h1><p>Gõ từ, AI tự tạo thẻ đầy đủ theo đúng mẫu flashcard của bạn.</p></div></div>
    ${aiOn() ? '' : `<p class="notice">${esc(aiHint())} Bạn vẫn có thể lưu từ vào hộp chờ, thêm thủ công, hoặc dán dữ liệu TSV ở tab "Nhập dữ liệu".</p>`}
    <div class="tabs" role="tablist">
      ${(
        [
          ['new', 'Thêm từ'],
          ['inbox', `Hộp chờ (${inbox.length})`],
          ['extract', 'Lấy từ đoạn văn'],
          ['import', 'Nhập dữ liệu'],
        ] as const
      )
        .map(([k, l]) => `<button class="tab ${addTab === k ? 'on' : ''}" data-tab="${k}" role="tab">${l}</button>`)
        .join('')}
    </div>
    <div id="add-body"></div>
  </div>`;
  main.querySelector('.tabs')?.addEventListener('click', e => {
    const t = (e.target as Element).closest<HTMLElement>('[data-tab]');
    if (t && t.dataset.tab) {
      addTab = t.dataset.tab as any;
      viewAdd(main);
    }
  });
  const body = $('#add-body', main)!;
  if (addTab === 'new') addNew(body, deckDefault);
  if (addTab === 'inbox') addInbox(body, deckDefault);
  if (addTab === 'extract') addExtract(body, deckDefault);
  if (addTab === 'import') addImport(body, deckDefault);
}

function addNew(body: HTMLElement, deck: string): void {
  const h = TYPE_HELP[ADD_TYPE] || TYPE_HELP.word;
  body.innerHTML = `<section class="card stack">
    <div class="row between"><span class="small muted">Bạn muốn thêm loại nào?</span>${typeTabs('in-type', ADD_TYPE)}</div>
    <label class="field">${h.label}
      <textarea id="in-words" rows="7" placeholder="${esc(h.ph)}"></textarea></label>
    <div class="row between"><div class="row"><span class="small muted">Bộ</span>${deckSelect('in-deck', deck)}</div>
      <div class="row"><button class="btn" id="to-inbox">Lưu vào hộp chờ</button><button class="btn" id="manual">Thêm thủ công</button><button class="btn" id="chatbot" title="Không cần API key: dán câu lệnh vào ChatGPT, Gemini hoặc Claude bản miễn phí">🤖 Tạo bằng chatbot miễn phí</button><button class="btn primary" id="gen" ${aiOn() ? '' : 'disabled'}>✨ Tạo thẻ bằng AI</button></div></div>
    ${ADD_TYPE === 'grammar' ? '<div class="notice info row between"><span>Muốn học trọn một chủ điểm (tách thành nhiều thẻ nhỏ, có sơ đồ tư duy, bài tập, từ vựng đi kèm)? Dùng trình tạo chủ điểm.</span><button class="btn sm primary" id="open-gc">🧩 Tạo chủ điểm ngữ pháp</button></div>' : ''}
    <p class="small muted">${ADD_TYPE === 'grammar' ? 'Mỗi thẻ ngữ pháp có công thức, hình dung cốt lõi, phần phân biệt, lỗi người Việt hay mắc và 8 bài luyện đa dạng, xuất hiện xen kẽ khi ôn.' : 'Mẹo: gặp từ lạ khi đọc hay xem phim, cứ lưu nhanh vào hộp chờ. Cuối ngày bấm tạo thẻ một lần cho tất cả.'}</p>
  </section>
  <section class="gen-list" id="gen-list"></section>`;
  bindDeckSelect($<HTMLSelectElement>('#in-deck', body));
  $('#in-type', body)!.onclick = e => {
    const b = (e.target as Element).closest<HTMLElement>('[data-type]');
    if (!b || !b.dataset.type) return;
    const keep = $<HTMLTextAreaElement>('#in-words', body)!.value;
    ADD_TYPE = b.dataset.type as ItemType;
    addNew(body, $<HTMLSelectElement>('#in-deck', body)!.value);
    $<HTMLTextAreaElement>('#in-words', body)!.value = keep;
  };
  const items = () => parseInputList($<HTMLTextAreaElement>('#in-words', body)!.value, ADD_TYPE === 'word');
  $('#manual', body)!.onclick = () => {
    const it = items()[0];
    openEditor(null, {
      word: it?.word || '',
      context: it?.context || '',
      deck: $<HTMLSelectElement>('#in-deck', body)!.value,
      type: ADD_TYPE,
    });
  };
  $('#to-inbox', body)!.onclick = () => {
    const list = items();
    if (!list.length) {
      toast('Hãy nhập ít nhất một mục.', 'err');
      return;
    }
    list.forEach(it => S.profile.inbox.push({ id: rid('i'), word: it.word, context: it.context, type: ADD_TYPE, t: now() }));
    saveProfile();
    $<HTMLTextAreaElement>('#in-words', body)!.value = '';
    toast('Đã lưu ' + list.length + ' mục vào hộp chờ.', 'ok');
    refreshBadges();
  };
  $('#gen', body)!.onclick = () => {
    const list = items();
    if (!list.length) {
      toast('Hãy nhập ít nhất một mục.', 'err');
      return;
    }
    $<HTMLTextAreaElement>('#in-words', body)!.value = '';
    generateList(list, $<HTMLSelectElement>('#in-deck', body)!.value, $('#gen-list', body), null, ADD_TYPE);
  };
  const ogc = $('#open-gc', body);
  if (ogc) ogc.onclick = () => openGrammarCreator({ topic: items()[0]?.word || '' });
  $('#chatbot', body)!.onclick = () => {
    const list = items();
    if (!list.length) {
      toast('Hãy nhập ít nhất một mục.', 'err');
      return;
    }
    openChatbotFlow(list, $<HTMLSelectElement>('#in-deck', body)!.value, ADD_TYPE, () => {
      $<HTMLTextAreaElement>('#in-words', body)!.value = '';
    });
  };
}

export function openChatbotFlow(
  items: { word: string; context?: string }[],
  deck: string,
  type: ItemType,
  onDone?: () => void,
): void {
  const prompt = buildGenPrompt(items, type);
  const m = openModal(`<div class="modal-head"><h3>🤖 Tạo thẻ bằng chatbot miễn phí</h3><button class="icon-btn" data-x aria-label="Đóng">✕</button></div>
    <ol class="steps-ol">
      <li><b>Sao chép câu lệnh</b> (đã chứa ${items.length} ${ITEM_TYPES[type].toLowerCase()} của bạn và đúng mẫu thẻ của app).<div class="row" style="margin-top:6px"><button class="btn sm primary" id="cb-copy">📋 Sao chép câu lệnh</button><button class="btn sm ghost" id="cb-show">Xem câu lệnh</button></div><textarea id="cb-prompt" rows="6" readonly hidden></textarea></li>
      <li><b>Dán vào một chatbot</b> rồi gửi: <a href="https://gemini.google.com/app" target="_blank" rel="noopener">Gemini</a> · <a href="https://chatgpt.com/" target="_blank" rel="noopener">ChatGPT</a> · <a href="https://claude.ai/new" target="_blank" rel="noopener">Claude</a>.${items.length > 5 ? '<div class="small" style="color:var(--warn)">Bạn có hơn 5 mục; nếu chatbot trả lời bị cắt giữa chừng, hãy chia nhỏ mỗi lần 3–5 mục.</div>' : ''}</li>
      <li><b>Sao chép toàn bộ câu trả lời</b> (đoạn bắt đầu bằng <code>[</code>) và dán vào ô dưới.</li>
    </ol>
    <textarea id="cb-result" rows="7" placeholder='[ { "word": "...", ... } ]'></textarea>
    <div class="row" style="justify-content:flex-end"><button class="btn ghost" data-x>Huỷ</button><button class="btn primary" id="cb-go">Tạo thẻ từ kết quả</button></div>`);
  $<HTMLTextAreaElement>('#cb-prompt', m)!.value = prompt;
  m.addEventListener('click', e => {
    if ((e.target as Element).closest('[data-x]')) closeModal();
  });
  $('#cb-copy', m)!.onclick = () => {
    const ta = $<HTMLTextAreaElement>('#cb-prompt', m)!;
    ta.hidden = false;
    ta.select();
    copyText(prompt);
  };
  $('#cb-show', m)!.onclick = () => {
    const ta = $<HTMLTextAreaElement>('#cb-prompt', m)!;
    ta.hidden = !ta.hidden;
  };
  $('#cb-go', m)!.onclick = () => {
    let data: any[];
    try {
      data = parseGenResult($<HTMLTextAreaElement>('#cb-result', m)!.value, type);
    } catch {
      toast('Chưa đọc được kết quả. Hãy dán đúng phần JSON chatbot trả về (bắt đầu bằng [ và kết thúc bằng ]).', 'err');
      return;
    }
    let n = 0;
    let skip = 0;
    data.forEach((o, i) => {
      if (findByWord(o.word, deck)) {
        skip++;
        return;
      }
      const ctx = items.find(x => norm(x.word) === norm(o.input || o.word))?.context || '';
      const w = makeWord({ ...o, context: ctx }, deck);
      w.created = now() + i;
      persistWord(w);
      n++;
    });
    if (n) addLog('a', n);
    closeModal();
    toast(`Đã tạo ${n} thẻ${skip ? `, bỏ qua ${skip} mục đã có` : ''}.`, n ? 'ok' : 'err');
    if (onDone) onDone();
    refreshBadges();
  };
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', e => {
    const o = (e.target as Element).closest<HTMLElement>('.gen-item [data-open]');
    if (o && o.dataset.open) openWord(o.dataset.open);
  });
}

function addInbox(body: HTMLElement, deck: string): void {
  const inbox = S.profile.inbox;
  body.innerHTML = `<section class="card stack">
    ${
      inbox.length
        ? `<div class="row between"><label class="row small"><input type="checkbox" id="ib-all" checked> Chọn tất cả</label><div class="row"><span class="small muted">Vào bộ</span>${deckSelect('ib-deck', deck)}<button class="btn primary" id="ib-gen" ${aiOn() ? '' : 'disabled'}>✨ Tạo thẻ cho từ đã chọn</button></div></div>
    <div class="stack" style="gap:8px">${inbox
      .map(
        it =>
          `<div class="inbox-item"><input type="checkbox" class="ib" value="${esc(it.id)}" checked aria-label="Chọn ${esc(it.word)}"><div style="flex:1;min-width:0"><b style="font-family:var(--font-word);font-size:17px">${esc(it.word)}</b>${it.type && it.type !== 'word' ? ` <span class="pill young">${ITEM_TYPES[it.type]}</span>` : ''}${it.context ? `<div class="ctx">${esc(it.context)}</div>` : ''}</div><span class="small muted">${new Date(it.t).toLocaleDateString('vi-VN')}</span><button class="icon-btn" data-rm="${esc(it.id)}" aria-label="Xoá">✕</button></div>`,
      )
      .join('')}</div>`
        : `<div class="empty"><b>Hộp chờ đang trống</b><span>Lưu nhanh những từ bạn bắt gặp trong ngày, rồi tạo thẻ hàng loạt khi rảnh.</span></div>`
    }
  </section><section class="gen-list" id="gen-list"></section>`;
  if (!inbox.length) return;
  bindDeckSelect($<HTMLSelectElement>('#ib-deck', body));
  $<HTMLInputElement>('#ib-all', body)!.onchange = e =>
    $$<HTMLInputElement>('.ib', body).forEach(c => (c.checked = (e.target as HTMLInputElement).checked));
  body.addEventListener('click', e => {
    const r = (e.target as Element).closest<HTMLElement>('[data-rm]');
    if (r) {
      S.profile.inbox = S.profile.inbox.filter(x => x.id !== r.dataset.rm);
      saveProfile();
      addInbox(body, deck);
      refreshBadges();
    }
  });
  $('#ib-gen', body)!.onclick = () => {
    const ids = new Set($$<HTMLInputElement>('.ib', body).filter(c => c.checked).map(c => c.value));
    if (!ids.size) return;
    const items = S.profile.inbox.filter(x => ids.has(x.id));
    S.profile.inbox = S.profile.inbox.filter(x => !ids.has(x.id));
    saveProfile();
    refreshBadges();
    const d = $<HTMLSelectElement>('#ib-deck', body)!.value;
    const list = $('#gen-list', body);
    $$('.inbox-item', body).forEach(el => {
      const cb = el.querySelector<HTMLInputElement>('.ib');
      if (cb && ids.has(cb.value)) el.remove();
    });
    (async () => {
      for (const ty of Object.keys(ITEM_TYPES)) {
        const g = items.filter(x => (x.type || 'word') === ty);
        if (g.length) await generateList(g.map(x => ({ word: x.word, context: x.context })), d, list, null, ty);
      }
    })();
  };
}

function addExtract(body: HTMLElement, deck: string): void {
  body.innerHTML = `<section class="card stack">
    <label class="field">Dán một đoạn tiếng Anh (bài báo, lời thoại, email…). AI sẽ chọn ra những từ đáng học.
      <textarea id="ex-text" rows="8" placeholder="Paste English text here…"></textarea></label>
    <div class="row" style="justify-content:flex-end"><button class="btn primary" id="ex-go" ${aiOn() ? '' : 'disabled'}>Tìm từ đáng học</button></div>
  </section><div id="ex-out"></div>`;
  $('#ex-go', body)!.onclick = async () => {
    const text = $<HTMLTextAreaElement>('#ex-text', body)!.value.trim();
    if (text.length < 20) {
      toast('Đoạn văn hơi ngắn.', 'err');
      return;
    }
    const out = $('#ex-out', body)!;
    out.innerHTML = '<p class="muted"><span class="spin"></span> AI đang đọc đoạn văn…</p>';
    try {
      const list = (await aiExtract(text)).filter((x: any) => x && x.word);
      if (!list.length) {
        out.innerHTML = '<p class="muted">Không tìm thấy từ phù hợp.</p>';
        return;
      }
      out.innerHTML = `<section class="card stack"><div class="row between"><b>Chọn từ muốn học</b><div class="row">${deckSelect('ex-deck', deck)}<button class="btn" id="ex-inbox">Đưa vào hộp chờ</button><button class="btn primary" id="ex-gen">✨ Tạo thẻ</button></div></div>
        <div class="stack" style="gap:8px">${list
          .map((x: any, i: number) => {
            const has = findByWord(x.word);
            return `<label class="inbox-item"><input type="checkbox" class="exw" value="${i}" ${has ? '' : 'checked'}><div style="flex:1;min-width:0"><b style="font-family:var(--font-word);font-size:17px">${esc(x.word)}</b> <span class="cefr">${esc(x.cefr || '')}</span> <span class="muted">${esc(x.vi || '')}</span>${has ? ' <span class="pill young">đã có</span>' : ''}${x.context ? `<div class="ctx">${hl(x.context, [x.word])}</div>` : ''}</div></label>`;
          })
          .join('')}</div></section><section class="gen-list" id="gen-list" style="margin-top:14px"></section>`;
      bindDeckSelect($<HTMLSelectElement>('#ex-deck', out));
      const chosen = () =>
        $$<HTMLInputElement>('.exw', out)
          .filter(c => c.checked)
          .map(c => list[+c.value])
          .map((x: any) => ({ word: x.word, context: x.context || '' }));
      $('#ex-inbox', out)!.onclick = () => {
        const c = chosen();
        c.forEach(it => S.profile.inbox.push({ id: rid('i'), ...it, t: now() }));
        saveProfile();
        refreshBadges();
        toast('Đã đưa ' + c.length + ' từ vào hộp chờ.', 'ok');
      };
      $('#ex-gen', out)!.onclick = () => {
        const c = chosen();
        if (c.length) generateList(c, $<HTMLSelectElement>('#ex-deck', out)!.value, $('#gen-list', out));
      };
    } catch {
      out.innerHTML = '<p class="muted">Chưa phân tích được. Thử lại sau nhé.</p>';
    }
  };
}

function unq(f: unknown): string {
  let s = String(f ?? '');
  if (/^".*"$/s.test(s)) s = s.slice(1, -1).replace(/""/g, '"');
  return s;
}

function parseImport(text: string): { full: any[]; bare: { word: string; context: string }[]; backup?: any } {
  const t = String(text || '').trim();
  if (!t) return { full: [], bare: [] };
  if (t[0] === '{' || t[0] === '[') {
    const d = JSON.parse(t);
    const ws = Array.isArray(d) ? d : d.words || [];
    return { full: ws.filter((o: any) => o && o.word), bare: [], backup: Array.isArray(d) ? null : d };
  }
  const full: any[] = [];
  const bare: { word: string; context: string }[] = [];
  for (const line of t.split(/\r?\n/)) {
    if (!line.trim() || line.startsWith('#')) continue;
    const f = line.split('\t').map(unq);
    if (f.length < 3) {
      parseInputList(line).forEach(x => bare.push(x));
      continue;
    }
    const [word, suggest, ipa, pos, phrase, syn, synS, coll, vi, fam, gram] = f;
    const T = (s: string) => stripTags(s || '');
    full.push({
      word: T(word),
      suggest: T(suggest)
        .split('/')
        .map(s => s.trim())
        .filter(Boolean),
      ipa: T(ipa),
      pos: T(pos),
      example: T(phrase),
      synonyms: T(syn)
        .split('=')
        .map(s => s.trim())
        .filter(Boolean),
      synonym_sentences: T(synS)
        .split('/')
        .map(s => s.trim())
        .filter(Boolean),
      collocations: T(coll)
        .split(/\s\/\s|\/(?=\s*[A-Za-z])/)
        .map(s => s.trim())
        .filter(Boolean)
        .map(parseColl),
      vi: T(vi),
      family: T(fam)
        .split('/')
        .map(s => s.trim())
        .filter(Boolean)
        .map(parseFam),
      grammarHtml: gram ? sanitizeHtml(gram) : '',
    });
  }
  return { full: full.filter(o => o.word), bare };
}

function grammarToHtml(w: WordItem): string {
  if (!(w.grammar || []).length) return w.grammarHtml || '';
  return (
    '<ul>' +
    w.grammar
      .map(g => `<li><b>${esc(g.pattern)}</b> – <i>${esc(g.vi)}</i>${g.example ? '<br>Ví dụ: ' + esc(g.example) : ''}</li>`)
      .join('') +
    '</ul>'
  );
}

export function toTSV(words: WordItem[]): string {
  return words
    .map(w =>
      [
        w.word,
        (w.suggest || []).join(' / '),
        w.ipa,
        w.pos,
        w.example,
        (w.synonyms || []).join(' = '),
        (w.synonym_sentences || []).join(' / '),
        (w.collocations || []).map(c => c.en + (c.vi ? ' (' + c.vi + ')' : '')).join(' / '),
        w.vi,
        (w.family || []).map(f => `${f.w} (${f.pos}) ${f.vi}`).join(' / '),
        grammarToHtml(w),
        '',
        '',
        '',
        '',
      ]
        .map(x => String(x || '').replace(/[\t\r\n]+/g, ' '))
        .join('\t'),
    )
    .join('\n');
}

function addImport(body: HTMLElement, deck: string): void {
  body.innerHTML = `<section class="card stack">
    <p class="small muted">Dán dữ liệu theo đúng định dạng prompt flashcard của bạn (mỗi từ một dòng, các trường cách nhau bằng tab, theo thứ tự: Từ, Gợi ý, IPA, Loại từ, Câu ví dụ, Đồng nghĩa, Câu đồng nghĩa, Collocations, Nghĩa TV, Họ từ, Ngữ pháp). File xuất từ Anki (Notes in Plain Text) và bản sao lưu JSON của app này cũng đọc được. Dòng chỉ có một từ sẽ được đưa vào hộp chờ.</p>
    <textarea id="im-text" rows="9" placeholder="hall&#9;Space just inside the front door / …&#9;/hɔːl/&#9;noun&#9;…"></textarea>
    <div class="row between"><label class="btn sm" for="im-file">Chọn file .txt / .tsv / .json</label><input id="im-file" type="file" accept=".txt,.tsv,.csv,.json,text/plain,application/json" hidden>
      <div class="row"><span class="small muted">Vào bộ</span>${deckSelect('im-deck', deck)}<button class="btn primary" id="im-go">Nhập</button></div></div>
    <div id="im-out" class="small muted"></div>
  </section>`;
  bindDeckSelect($<HTMLSelectElement>('#im-deck', body));
  $<HTMLInputElement>('#im-file', body)!.onchange = async e => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (f) $<HTMLTextAreaElement>('#im-text', body)!.value = await f.text();
  };
  $('#im-go', body)!.onclick = () => {
    let res: ReturnType<typeof parseImport>;
    try {
      res = parseImport($<HTMLTextAreaElement>('#im-text', body)!.value);
    } catch {
      toast('Không đọc được dữ liệu. Kiểm tra lại định dạng.', 'err');
      return;
    }
    const d = $<HTMLSelectElement>('#im-deck', body)!.value;
    let n = 0;
    let skip = 0;
    if (res.backup?.profile) {
      const bp = mergeProfile(res.backup.profile);
      bp.folders.forEach(f => {
        if (!folderById(f.id)) S.profile.folders.push(f);
      });
      bp.decks.forEach(x => {
        if (!S.profile.decks.some(y => y.id === x.id)) S.profile.decks.push(x);
      });
    }
    for (const o of res.full) {
      const targetDeck = res.backup && o.deck ? o.deck : d;
      if (findByWord(o.word, targetDeck)) {
        skip++;
        continue;
      }
      const w = makeWord(o, targetDeck);
      if (res.backup) {
        if (o.srs) w.srs = o.srs;
        if (o.image) w.image = o.image;
        if (o.created) w.created = o.created;
        w.starred = !!o.starred;
        (['note', 'mysentence', 'suspended'] as const).forEach(k => {
          if (o[k]) (w as any)[k] = o[k];
        });
      } else w.created = now() + n;
      persistWord(w);
      n++;
    }
    res.bare.forEach(x => S.profile.inbox.push({ id: rid('i'), word: x.word, context: x.context, t: now() }));
    if (res.backup?.profile) {
      const p = res.backup.profile;
      S.profile.coins = Math.max(S.profile.coins, p.coins || 0);
    }
    saveProfile();
    if (n) addLog('a', n);
    refreshBadges();
    $('#im-out', body)!.textContent = `Đã nhập ${n} thẻ${skip ? `, bỏ qua ${skip} từ đã có` : ''}${res.bare.length ? `, đưa ${res.bare.length} từ vào hộp chờ` : ''}.`;
    toast('Nhập xong ' + n + ' thẻ.', 'ok');
  };
}

export function viewLibrary(main: HTMLElement): void {
  main.innerHTML = `<div class="page">
    <div class="page-head"><div><h1>Thư viện</h1><p>${S.words.size} từ · ${S.profile.decks.length} bộ · ${S.profile.folders.length} folder</p></div><div class="row"><a class="btn" href="#decks">Bộ của tôi</a><a class="btn primary" href="#add">＋ Thêm từ</a></div></div>
    <div id="wb"></div></div>`;
  mountWordBrowser($('#wb', main)!, null);
}

export function mountWordBrowser(box: HTMLElement, fixedScope: string | null): { redraw: () => void } {
  const st = {
    q: fixedScope ? '' : LIB.q,
    st: fixedScope ? 'all' : LIB.state || 'all',
    sort: fixedScope ? 'new' : LIB.sort === 'created' ? 'new' : LIB.sort || 'new',
    type: '',
    limit: 150,
    select: false,
    sel: new Set<string>(),
  };
  box.innerHTML = `<div class="stack" style="gap:14px">
    <div class="toolbar">
      <input type="search" class="wb-q" placeholder="Tìm từ hoặc nghĩa…" value="${esc(st.q)}" aria-label="Tìm kiếm">
      ${fixedScope ? '' : `<select class="wb-scope" aria-label="Phạm vi">${scopeOptions()}</select>`}
      <select class="wb-type" aria-label="Loại thẻ"><option value="">Mọi loại</option>${Object.entries(ITEM_TYPES)
        .map(([k, l]) => `<option value="${k}">${l}</option>`)
        .join('')}</select>
      <select class="wb-sort" aria-label="Sắp xếp"><option value="new">Mới thêm</option><option value="az">A → Z</option><option value="due">Sắp đến hạn ôn</option><option value="hard">Khó nhớ nhất</option><option value="weak">Dễ quên nhất</option></select>
      <button class="btn sm wb-selmode">☑ Chọn nhiều</button>
    </div>
    <div class="row wb-st">${[
      ['all', 'Tất cả'],
      ['new', 'Mới'],
      ['learn', 'Đang học'],
      ['young', 'Đang nhớ'],
      ['mature', 'Đã thuộc'],
      ['leech', 'Hay quên'],
      ['star', '★ Đánh dấu'],
      ['susp', '⏸ Tạm ẩn'],
    ]
      .map(([k, l]) => `<button class="chip ${st.st === k ? 'on' : ''}" data-st="${k}">${l}</button>`)
      .join('')}</div>
    <div class="bulk" hidden></div>
    <div class="wb-list"></div></div>`;
  $<HTMLSelectElement>('.wb-sort', box)!.value = st.sort;
  const list = $('.wb-list', box)!;
  const bulk = $('.bulk', box)!;
  let current: WordItem[] = [];
  const scope = () => fixedScope || S.profile.settings.scope;

  const drawBulk = () => {
    bulk.hidden = !st.select;
    if (!st.select) return;
    bulk.innerHTML = `<b>${st.sel.size} từ đã chọn</b>
      <button class="btn sm" data-b="all">Chọn tất cả (${current.length})</button>
      <select class="btn sm wb-move" style="width:auto" aria-label="Chuyển sang bộ"><option value="">Chuyển sang bộ…</option>${deckOptions('', true)}</select>
      <button class="btn sm" data-b="susp">⏸ Tạm ẩn</button><button class="btn sm" data-b="unsusp">▶ Bỏ ẩn</button>
      <button class="btn sm" data-b="star">★ Đánh dấu</button><button class="btn sm" data-b="reset">Học lại từ đầu</button>
      <button class="btn sm danger" data-b="del">Xoá</button><button class="btn sm ghost" data-b="done">Xong</button>`;
    $<HTMLSelectElement>('.wb-move', bulk)!.onchange = async e => {
      let id = (e.target as HTMLSelectElement).value;
      if (!id) return;
      if (id === '__new') {
        const d = await openDeckEditor(null);
        if (!d) {
          drawBulk();
          return;
        }
        id = d.id;
      }
      st.sel.forEach(wid => {
        const w = S.words.get(wid);
        if (w) {
          w.deck = id;
          persistWord(w);
        }
      });
      toast(`Đã chuyển ${st.sel.size} từ sang "${deckName(id)}".`, 'ok');
      st.sel.clear();
      draw();
    };
  };

  const draw = () => {
    const q = norm(st.q);
    const t = now();
    let ws = wordsInDeck(scope(), true);
    if (st.type) ws = ws.filter(w => typeOf(w) === st.type);
    if (q) ws = ws.filter(w => norm(w.word).includes(q) || String(w.vi || '').toLowerCase().includes(st.q.toLowerCase().trim()));
    if (st.st === 'star') ws = ws.filter(w => w.starred);
    else if (st.st === 'susp') ws = ws.filter(w => w.suspended);
    else if (st.st !== 'all') ws = ws.filter(w => !w.suspended && stateOf(w) === st.st);
    const R = (w: WordItem) => FSRS.retr(w.srs, t) ?? 2;
    const sorters: Record<string, (a: WordItem, b: WordItem) => number> = {
      new: (a, b) => b.created - a.created,
      az: (a, b) => a.word.localeCompare(b.word),
      due: (a, b) => (a.srs?.state ? a.srs.due : 9e15) - (b.srs?.state ? b.srs.due : 9e15),
      hard: (a, b) => (b.srs?.lapses || 0) - (a.srs?.lapses || 0) || (b.srs?.d || 0) - (a.srs?.d || 0),
      weak: (a, b) => R(a) - R(b),
    };
    ws.sort(sorters[st.sort] || sorters.new);
    current = ws;
    drawBulk();
    if (!ws.length) {
      list.innerHTML = `<div class="card empty"><b>Không có từ nào ở đây</b><span>Thử bộ lọc khác hoặc thêm từ mới.</span></div>`;
      return;
    }
    list.innerHTML = `<div class="wlist ${st.select ? 'selecting' : ''}">${ws
      .slice(0, st.limit)
      .map(w => {
        const s = w.suspended ? 'susp' : stateOf(w);
        const r = FSRS.retr(w.srs, t);
        return `<div class="wrow" data-open="${esc(w.id)}" role="button" tabindex="0">
      ${st.select ? `<input type="checkbox" class="wsel" value="${esc(w.id)}" ${st.sel.has(w.id) ? 'checked' : ''} aria-label="Chọn ${esc(w.word)}">` : ''}
      <div class="em">${w.image ? `<img src="${esc(w.image)}" alt="">` : esc(w.emoji || '📘')}</div>
      <div class="w"><b>${esc(w.word)}</b>${w.starred ? ' <span style="color:var(--coin)">★</span>' : ''}<span class="ipa">${esc(w.ipa || '')} ${w.pos ? '· ' + esc(w.pos) : ''}</span></div>
      <div class="m">${esc(w.vi)}<span class="deck-tag">${esc(deckName(deckOf(w)))}</span></div>
      <div>${s === 'susp' ? '<span class="pill leech">Tạm ẩn</span>' : `<span class="pill ${s}">${STATE_LABEL[s]}</span>`}${r != null && w.srs.state === 2 ? `<div class="rbar" title="Khả năng nhớ ${Math.round(r * 100)}%"><i style="width:${Math.round(r * 100)}%"></i></div>` : ''}</div>
      <div class="due">${w.srs?.state ? fmtDue(w.srs.due) : 'chưa học'}</div></div>`;
      })
      .join('')}</div>
      ${ws.length > st.limit ? `<div class="row" style="justify-content:center;margin-top:12px"><button class="btn" data-more="1">Xem thêm (${ws.length - st.limit})</button></div>` : ''}`;
  };
  draw();

  $('.wb-q', box)!.addEventListener(
    'input',
    debounce(e => {
      st.q = (e.target as HTMLInputElement).value;
      if (!fixedScope) LIB.q = st.q;
      draw();
    }, 150),
  );
  if (!fixedScope) {
    $<HTMLSelectElement>('.wb-scope', box)!.onchange = e => {
      setScope((e.target as HTMLSelectElement).value);
      draw();
    };
  }
  $<HTMLSelectElement>('.wb-type', box)!.onchange = e => {
    st.type = (e.target as HTMLSelectElement).value;
    draw();
  };
  $<HTMLSelectElement>('.wb-sort', box)!.onchange = e => {
    st.sort = (e.target as HTMLSelectElement).value;
    if (!fixedScope) LIB.sort = st.sort;
    draw();
  };
  $('.wb-selmode', box)!.onclick = e => {
    st.select = !st.select;
    st.sel.clear();
    (e.target as HTMLElement).textContent = st.select ? '✕ Thôi chọn' : '☑ Chọn nhiều';
    draw();
  };
  $('.wb-st', box)!.onclick = e => {
    const b = (e.target as Element).closest<HTMLElement>('[data-st]');
    if (!b || !b.dataset.st) return;
    st.st = b.dataset.st;
    if (!fixedScope) LIB.state = st.st;
    $$('.wb-st .chip', box).forEach(c => c.classList.toggle('on', c === b));
    draw();
  };
  bulk.addEventListener('click', async e => {
    const b = (e.target as Element).closest<HTMLElement>('[data-b]')?.dataset.b;
    if (!b) return;
    const ws = [...st.sel].map(id => S.words.get(id)).filter((x): x is WordItem => !!x);
    if (b === 'all') {
      current.forEach(w => st.sel.add(w.id));
      draw();
      return;
    }
    if (b === 'done') {
      st.select = false;
      st.sel.clear();
      $('.wb-selmode', box)!.textContent = '☑ Chọn nhiều';
      draw();
      return;
    }
    if (!ws.length) {
      toast('Chưa chọn từ nào.', 'err');
      return;
    }
    if (b === 'susp' || b === 'unsusp')
      ws.forEach(w => {
        w.suspended = b === 'susp';
        persistWord(w);
      });
    if (b === 'star')
      ws.forEach(w => {
        w.starred = true;
        persistWord(w);
      });
    if (b === 'reset') {
      if (!(await confirmBox(`Học lại từ đầu ${ws.length} từ đã chọn?`, 'Đặt lại'))) return;
      ws.forEach(w => {
        w.srs = FSRS.blank();
        persistWord(w);
      });
    }
    if (b === 'del') {
      if (!(await confirmBox(`Xoá vĩnh viễn ${ws.length} từ đã chọn?`, 'Xoá'))) return;
      ws.forEach(w => deleteWord(w.id));
    }
    toast('Đã cập nhật ' + ws.length + ' từ.', 'ok');
    st.sel.clear();
    draw();
  });
  list.addEventListener('click', e => {
    const target = e.target as HTMLElement;
    if (target.dataset.more) {
      st.limit += 300;
      draw();
      return;
    }
    const r = target.closest<HTMLElement>('[data-open]');
    if (!r || !r.dataset.open) return;
    if (st.select) {
      const id = r.dataset.open;
      if (target.classList.contains('wsel')) {
        (target as HTMLInputElement).checked ? st.sel.add(id) : st.sel.delete(id);
      } else {
        st.sel.has(id) ? st.sel.delete(id) : st.sel.add(id);
        const cb = r.querySelector<HTMLInputElement>('.wsel');
        if (cb) cb.checked = st.sel.has(id);
      }
      drawBulk();
      return;
    }
    openWord(r.dataset.open);
  });
  list.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !st.select) {
      const r = (e.target as Element).closest<HTMLElement>('[data-open]');
      if (r && r.dataset.open) openWord(r.dataset.open);
    }
  });
  return { redraw: draw };
}
