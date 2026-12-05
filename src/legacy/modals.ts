import {
  aiChatNode,
  aiExplainNode,
  aiGenerate,
  aiGrammarTopic,
  aiGroupDeck,
  aiHint,
  aiImage,
  aiMemory,
  aiOn,
  aiTopic,
  buildGrammarPrompt,
  createGrammarTopic,
  grammarDecks,
  normGrammarResult,
  normMap,
} from '../core/ai';
import { FSRS } from '../core/fsrs';
import {
  ADD_TYPES,
  CUSTOM_OPTS,
  DECK_ICONS,
  GK,
  GK_ORDER,
  GRAMMAR_PRESETS,
  ITEM_TYPES,
  STATE_LABEL,
  TOPIC_PRESETS,
  isLexical,
  typeOf,
} from '../core/sampleData';
import { RepeatController, Speech } from '../core/speech';
import {
  AI_INBOX_DECK_ID,
  AI_INBOX_FOLDER_ID,
  aiTargetDeckGroups,
  DK,
  GR,
  S,
  S_,
  addCoins,
  addLog,
  buriedToday,
  closeModal,
  confirmBox,
  copyText,
  counts,
  createDeck,
  createFolder,
  deckById,
  deckName,
  deckOf,
  deckOptions,
  defaultDeckId,
  deleteDecks,
  deleteWord,
  ensureAiInboxDeck,
  findByWord,
  folderById,
  getLastAiTargetDeck,
  isDue,
  makeWord,
  newLeft,
  openModal,
  parseColl,
  parseFam,
  persistWord,
  promptBox,
  refreshBadges,
  registerOpenCustomStudy,
  registerOpenWord,
  render,
  rerenderSoft,
  saveProfile,
  scopeOptions,
  setScope,
  setLastAiTargetDeck,
  setStudyPreset,
  stateOf,
  toast,
  wordsInDeck,
} from '../core/store';
import type { DeckItem, FolderItem, MindMapNode, WordItem } from '../core/types';
import {
  $,
  $$,
  DAY,
  clamp,
  clone,
  clozeSplit,
  dayKey,
  endOfToday,
  esc,
  escRe,
  fileToDataUrl,
  fmtDue,
  hl,
  looseEq,
  norm,
  now,
  parseJSON,
  phraseCore,
  pick,
  rid,
  shortVi,
  shuffle,
  termRegex,
  sanitizeHtml,
} from '../core/utils';
import { Sfx } from '../core/speech';
import type { AIChatTurn } from '../core/ai';

/* ================= Shared HTML & UI helpers ================= */
interface AiChatBubble extends AIChatTurn {
  pending?: boolean;
  error?: boolean;
}

interface AiSaveNotice {
  message: string;
  deckId: string;
}

function renderAiInline(rawText: string): string {
  return esc(rawText)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/(^|\s)#{1,6}\s*/g, '$1')
    .replace(/#{2,6}/g, '')
    .replace(/\*{1,3}/g, '')
    .replace(/---+/g, '—');
}

export function renderRichAiHtml(rawText: string): string {
  const lines = String(rawText || '').replace(/\r\n?/g, '\n').split('\n');
  const html: string[] = [];
  let paragraph: string[] = [];
  let list: 'ul' | 'ol' | null = null;
  const closeParagraph = () => {
    if (!paragraph.length) return;
    html.push(`<p>${renderAiInline(paragraph.join(' '))}</p>`);
    paragraph = [];
  };
  const closeList = () => {
    if (!list) return;
    html.push(`</${list}>`);
    list = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || /^(-{3,}|_{3,}|\*{3,})$/.test(line)) {
      closeParagraph();
      closeList();
      continue;
    }

    const heading = line.match(/^#{1,6}\s+(.+)$/);
    if (heading) {
      closeParagraph();
      closeList();
      html.push(`<h4 class="ai-rich-heading">${renderAiInline(heading[1])}</h4>`);
      continue;
    }

    const bullet = line.match(/^[*+-]\s+(.+)$/);
    const ordered = line.match(/^\d+[.)]\s+(.+)$/);
    if (bullet || ordered) {
      closeParagraph();
      const nextList = bullet ? 'ul' : 'ol';
      if (list !== nextList) {
        closeList();
        html.push(`<${nextList}>`);
        list = nextList;
      }
      html.push(`<li>${renderAiInline((bullet || ordered)![1])}</li>`);
      continue;
    }

    closeList();
    paragraph.push(line);
  }
  closeParagraph();
  closeList();
  return html.join('');
}

function renderAiChatBubbles(messages: readonly AiChatBubble[]): string {
  return messages.slice(-40)
    .map(message => {
      const assistant = message.role === 'assistant';
      const body = message.pending
        ? '<span class="spin"></span> Gia sư AI đang soạn câu trả lời…'
        : assistant
          ? renderRichAiHtml(message.content)
          : esc(message.content);
      return `<div class="ai-chat-row ${assistant ? 'assistant' : 'user'}">
        ${assistant ? '<span class="ai-chat-avatar" aria-hidden="true">✨</span>' : ''}
        <div class="ai-chat-bubble${message.error ? ' error' : ''}">
          ${assistant ? '<b class="ai-chat-name">Gia sư AI</b>' : ''}
          <div class="ai-chat-text">${body}</div>
        </div>
      </div>`;
    })
    .join('');
}

export function sayBtn(text: string, title = 'Nghe'): string {
  return `<button type="button" class="say" data-say="${esc(text)}" title="${esc(title)}" aria-label="${esc(title)}">🔊</button>`;
}

export const TYPE_HELP: Record<string, { label: string; ph: string }> = {
  word: {
    label: 'Mỗi dòng một từ (hoặc cách nhau bằng dấu phẩy). Muốn AI chọn đúng nghĩa thì thêm câu ngữ cảnh sau dấu |',
    ph: 'hall, balcony, attic, pantry\nhoặc\ntake off | The plane will take off at 9 a.m.\nbank | We sat on the bank of the river.',
  },
  phrase: {
    label: 'Mỗi dòng một cụm từ, thành ngữ, mẫu câu hay câu giao tiếp. Có thể thêm ngữ cảnh sau dấu |',
    ph: 'on the other hand\nlook forward to + V-ing\nIt is widely believed that…\nWould you mind + V-ing?\nbreak the ice',
  },
  grammar: {
    label: 'Mỗi dòng một điểm ngữ pháp hoặc cấu trúc câu, viết bằng tiếng Anh hay tiếng Việt đều được',
    ph: 'Present perfect vs past simple\nCâu điều kiện loại 2\nPassive voice with modal verbs\nused to / be used to / get used to\nĐảo ngữ với Not only… but also',
  },
};

export function typeTabs(id: string, val: string): string {
  return `<div class="seg" id="${id}" role="tablist">${Object.entries(ITEM_TYPES)
    .filter(([k]) => ADD_TYPES.includes(k as any))
    .map(([k, l]) => `<button type="button" class="${k === val ? 'on' : ''}" data-type="${k}">${l}</button>`)
    .join('')}</div>`;
}

export function parseInputList(text: string, splitCommas = true): { word: string; context: string }[] {
  let lines = String(text || '')
    .split(/\r?\n/)
    .map(s => s.trim())
    .filter(Boolean);
  if (splitCommas && lines.length === 1 && !lines[0].includes('|') && lines[0].includes(',')) {
    lines = lines[0]
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
  }
  const seen = new Set<string>();
  const out: { word: string; context: string }[] = [];
  for (let l of lines) {
    l = l.replace(/^(\d+[.)]|[-•*])\s*/, '').replace(/^\(|\)$/g, '');
    const [w, ...ctx] = l.split('|');
    const word = w.trim().replace(/[.;:!?]+$/, '');
    if (!word || seen.has(norm(word))) continue;
    seen.add(norm(word));
    out.push({ word, context: ctx.join('|').trim() });
  }
  return out;
}

export function deckSelect(id: string, val: string): string {
  return `<select id="${id}" style="width:auto" aria-label="Bộ từ">${deckOptions(val)}</select>`;
}

export function bindDeckSelect(sel: HTMLSelectElement | null): void {
  if (!sel) return;
  let last = sel.value;
  sel.addEventListener('change', async () => {
    if (sel.value !== '__new') {
      last = sel.value;
      return;
    }
    const d = await openDeckEditor(null);
    if (d) last = d.id;
    sel.innerHTML = deckOptions(last);
  });
}

/* ================= Card Rendering ================= */
export function picHtml(w: WordItem, cls = ''): string {
  if (w.image) return `<img class="${cls}" src="${esc(w.image)}" alt="${esc(w.word)}">`;
  return esc(w.emoji || (typeOf(w) === 'grammar' ? '🧩' : typeOf(w) === 'phrase' ? '💬' : '📘'));
}

export function ipaLine(w: WordItem): string {
  const parts: string[] = [];
  if (w.ipa) parts.push(`<span class="ipa"><small>UK</small>${esc(w.ipa)}</span>`);
  if (w.ipa_us && w.ipa_us !== w.ipa) parts.push(`<span class="ipa"><small>US</small>${esc(w.ipa_us)}</span>`);
  if (w.syll) parts.push(`<span class="syll" title="Âm tiết, chữ IN HOA là trọng âm">${esc(w.syll)}</span>`);
  return (
    parts.join(' ') +
    ' ' +
    sayBtn(w.word, 'Nghe phát âm') +
    ` <button type="button" class="say" data-say="${esc(w.word)}" data-rate="0.6" title="Nghe chậm" aria-label="Nghe chậm">🐢</button>`
  );
}

export function sec(title: string, body: string, cls = ''): string {
  return body ? `<section class="wc-sec ${cls}"><h4>${title}</h4>${body}</section>` : '';
}

export function mistakesHtml(w: WordItem): string {
  const ms = w.mistakes || [];
  if (!ms.length) return '';
  return sec(
    '⚠️ Người Việt hay sai',
    `<div class="mist">${ms
      .map(
        m =>
          `<div><span class="m-wrong">✗ ${esc(m.wrong)}</span><span class="m-right">✓ ${hl(m.right, [w.word])}</span>${m.why ? `<span class="m-why">${esc(m.why)}</span>` : ''}</div>`,
      )
      .join('')}</div>`,
    'warn-sec',
  );
}

export function collocHtml(w: WordItem): string {
  const cs = w.collocations || [];
  if (!cs.length) return '';
  const groups: Record<string, typeof cs> = {};
  cs.forEach(c => {
    const k = c.pat || '';
    (groups[k] = groups[k] || []).push(c);
  });
  const keys = Object.keys(groups);
  const item = (c: (typeof cs)[number]) =>
    `<div><span class="en">${hl(c.en, [w.word])}${c.diff ? ` <span class="diff" title="${esc(c.note || 'Dịch từng chữ từ tiếng Việt sẽ sai')}">≠ TV</span>` : ''}</span><span class="vi">${esc(c.vi)}${c.diff && c.note ? ` · <i>${esc(c.note)}</i>` : ''}</span></div>`;
  const body =
    keys.length > 1 || keys[0]
      ? keys
          .map(
            k =>
              `<div class="coll-group">${k ? `<div class="pat">${esc(k)}</div>` : ''}<div class="coll-grid">${groups[k].map(item).join('')}</div></div>`,
          )
          .join('')
      : `<div class="coll-grid">${cs.map(item).join('')}</div>`;
  const nDiff = cs.filter(c => c.diff).length;
  return sec(
    'Collocations · cụm từ đi kèm',
    (nDiff
      ? '<p class="small muted">Cụm có nhãn <span class="diff">≠ TV</span> là cụm mà dịch từng chữ từ tiếng Việt sẽ sai, cần học kỹ nhất.</p>'
      : '') + body,
  );
}

export function memoryHtml(w: WordItem, open = true): string {
  const m = w.memory || ({} as any);
  const items = [
    ['🔊 Âm giống', m.sound || w.mnemonic],
    ['🎬 Hình dung', m.story],
    ['🧩 Gốc từ', m.roots],
    ['⚠️ Dễ nhầm', m.confuse],
    ['✍️ Câu của tôi', w.mysentence],
    ['💡 Ghi chú của tôi', w.note],
  ].filter(x => x[1]);
  if (!items.length) return '';
  const grid = `<div class="memo-grid">${items
    .map(
      ([l, t]) =>
        `<div class="memo"><b>${l}</b><span>${String(l).includes('Câu của tôi') ? hl(t, [w.word]) : esc(t)}</span></div>`,
    )
    .join('')}</div>`;
  return open
    ? sec('Mẹo ghi nhớ', grid)
    : `<details class="wc-sec memo-fold"><summary><h4 style="display:inline">Mẹo ghi nhớ</h4> <span class="small muted">(bấm để mở)</span></summary>${grid}</details>`;
}

export function headHtml(w: WordItem): string {
  const t = typeOf(w);
  const chips = [
    w.cefr && `<span class="cefr">${esc(w.cefr)}</span>`,
    w.freq && `<span class="chip-s">${esc(w.freq)}</span>`,
    w.register && `<span class="chip-s">${esc(w.register)}</span>`,
    t !== 'word' && `<span class="chip-s type">${ITEM_TYPES[t]}</span>`,
  ]
    .filter(Boolean)
    .join('');
  return `<div class="wc-head">
      <div class="wc-pic">${picHtml(w)}</div>
      <div style="min-width:0">
        <h2 class="headword ${t !== 'word' ? 'long' : ''}">${esc(w.word)}</h2>
        <div class="meta-row">${w.pos ? `<span class="pos">${esc(w.pos)}</span>` : ''}${chips}</div>
        ${t === 'grammar' ? '' : `<div class="meta-row">${ipaLine(w)}</div>`}
      </div>
    </div>`;
}

export function renderGCard(w: WordItem, { memoOpen = true } = {}): string {
  const k = GK[w.gkind] || GK.use;
  const d = deckById(deckOf(w));
  return `<article class="wcard">
    <div class="row between"><span class="chip-s type">${k.ic} ${k.l}</span><span class="small muted">${esc(w.topic || d?.name || '')}</span></div>
    <div class="gq">${esc(w.word).replace(/_{2,}/g, '<span class="blank"></span>')}</div>
    <div class="g-ans"><span class="lbl">Đáp án</span><b>${esc(w.vi)}</b></div>
    ${w.explain ? `<p>${esc(w.explain)}</p>` : ''}
    ${(w.examples || []).length ? sec('Ví dụ', `<div class="ex-list">${w.examples.map(x => `<div class="example"><div class="en">${esc(x.en)} ${sayBtn(x.en)}</div>${x.vi ? `<div class="vi">${esc(x.vi)}</div>` : ''}</div>`).join('')}</div>`) : ''}
    ${memoryHtml(w, memoOpen)}
    ${d && (d.mindmap || d.kind === 'grammar') ? `<button class="btn sm" data-openmap="${esc(d.id)}">🗺 Xem sơ đồ chủ điểm</button>` : ''}
  </article>`;
}

export function renderPhrase(w: WordItem, { compact = false, memoOpen = true } = {}): string {
  const terms = [w.word.replace(/\s*\+.*$/, '').replace(/\.\.\.|…/g, '').trim()].filter(Boolean);
  const ex = [{ en: w.example, vi: w.example_vi }, ...(w.examples || [])].filter(x => x.en);
  return `<article class="wcard">
    ${headHtml(w)}
    <div class="stack" style="gap:6px">${w.vi ? `<p class="vi-mean">${esc(w.vi)}</p>` : ''}${w.def_en ? `<p class="def-en">${esc(w.def_en)}</p>` : ''}</div>
    ${w.func ? `<div class="core"><b>Dùng khi nào</b><span>${esc(w.func)}</span></div>` : ''}
    ${w.structure ? `<div class="formula"><span class="lbl">Cấu trúc</span><code>${esc(w.structure)}</code></div>` : ''}
    ${ex.length ? sec('Ví dụ trong nhiều tình huống', `<div class="ex-list">${ex.map(x => `<div class="example"><div class="en">${hl(x.en, terms)} ${sayBtn(x.en)}</div>${x.vi ? `<div class="vi">${esc(x.vi)}</div>` : ''}</div>`).join('')}</div>`) : ''}
    ${memoryHtml(w, memoOpen)}
    ${
      compact
        ? ''
        : `
    ${mistakesHtml(w)}
    ${(w.variations || []).length ? sec('Biến thể', `<div class="syn-chips">${w.variations.map(s => `<span>${esc(s)}</span>`).join('')}</div>`) : ''}
    ${(w.synonyms || []).length ? sec('Cách nói tương tự', `<div class="syn-chips">${w.synonyms.map(s => `<span>${esc(s)}</span>`).join('')}</div>`) : ''}
    ${w.context ? sec('Ngữ cảnh bạn gặp', `<p class="muted">${esc(w.context)}</p>`) : ''}`
    }
  </article>`;
}

export function renderGrammar(w: WordItem, { compact = false, memoOpen = true } = {}): string {
  return `<article class="wcard">
    ${headHtml(w)}
    ${w.vi ? `<p class="vi-mean">${esc(w.vi)}</p>` : ''}
    ${w.core ? `<div class="core"><b>Hình dung cốt lõi</b><span>${esc(w.core)}</span></div>` : ''}
    ${(w.form || []).length ? sec('Công thức', `<div class="formulas">${w.form.map(f => `<div class="formula"><span class="lbl">${esc(f.label)}</span><code>${esc(f.formula)}</code></div>`).join('')}</div>`) : ''}
    ${(w.uses || []).length ? sec('Dùng khi nào', `<ol class="senses">${w.uses.map(u => `<li><b>${esc(u.when)}</b>${u.example ? `<div class="s-ex">${esc(u.example)} ${sayBtn(u.example)}</div>` : ''}${u.example_vi ? `<div class="small muted">${esc(u.example_vi)}</div>` : ''}</li>`).join('')}</ol>`) : ''}
    ${(w.signals || []).length ? sec('Dấu hiệu nhận biết', `<div class="syn-chips">${w.signals.map(s => `<span>${esc(s)}</span>`).join('')}</div>`) : ''}
    ${memoryHtml(w, memoOpen)}
    ${
      compact
        ? ''
        : `
    ${(w.contrast || []).length ? sec('Phân biệt', `<div class="gram">${w.contrast.map(c => `<div><div class="p">So với ${esc(c.vs)}</div><div class="v">${esc(c.diff)}</div>${c.a ? `<div class="e">✓ ${esc(c.a)}</div>` : ''}${c.b ? `<div class="e muted">↔ ${esc(c.b)}</div>` : ''}</div>`).join('')}</div>`) : ''}
    ${mistakesHtml(w)}
    ${(w.exercises || []).length ? `<p class="small muted">Có ${w.exercises.length} bài luyện cho cấu trúc này, sẽ xuất hiện xen kẽ khi ôn tập.</p>` : ''}
    ${w.context ? sec('Ngữ cảnh bạn gặp', `<p class="muted">${esc(w.context)}</p>`) : ''}`
    }
  </article>`;
}

export function renderFull(w: WordItem, { compact = false, memoOpen = true } = {}): string {
  const t = typeOf(w);
  if (t === 'grammar') return renderGrammar(w, { compact, memoOpen });
  if (t === 'gcard') return renderGCard(w, { memoOpen });
  if (t === 'phrase') return renderPhrase(w, { compact, memoOpen });
  const terms = [w.word];
  const fam = (w.family || [])
    .map(
      f =>
        `<li><b>${esc(f.w)}</b> <span class="muted">(${esc(f.pos)})</span> ${esc(f.vi)}${f.example ? `<div class="small" style="font-family:var(--font-word)">${hl(f.example, [f.w])}</div>` : ''}</li>`,
    )
    .join('');
  const syns = w.synonyms || [];
  const synS = (w.synonym_sentences || []).map(s => `<li>${hl(s, syns, 'syn')}</li>`).join('');
  const gram = (w.grammar || [])
    .map(
      g =>
        `<div><div class="p">${esc(g.pattern)}</div><div class="v">${esc(g.vi)}</div>${g.example ? `<div class="e">${hl(g.example, terms)} ${sayBtn(g.example)}</div>` : ''}</div>`,
    )
    .join('');
  const senses = w.senses || [];
  const multi = senses.length > 1;
  return `<article class="wcard">
    ${headHtml(w)}
    <div class="stack" style="gap:6px">
      ${w.vi ? `<p class="vi-mean">${esc(w.vi)}</p>` : ''}
      ${w.def_en ? `<p class="def-en">${hl(w.def_en, terms)}</p>` : ''}
    </div>
    ${multi && w.core ? `<div class="core"><b>Nghĩa cốt lõi</b><span>${esc(w.core)}</span></div>` : ''}
    ${multi ? sec(`${senses.length} nghĩa của từ`, `<ol class="senses">${senses.map(x => `<li><b>${esc(x.vi)}</b>${x.def_en ? ` <span class="muted small">${esc(x.def_en)}</span>` : ''}${x.example ? `<div class="s-ex">${hl(x.example, terms)} ${sayBtn(x.example)}</div>` : ''}${x.example_vi ? `<div class="small muted">${esc(x.example_vi)}</div>` : ''}</li>`).join('')}</ol>`) : ''}
    ${w.example ? `<div class="example"><div class="en">${hl(w.example, terms)} ${sayBtn(w.example, 'Nghe câu')}</div>${w.example_vi ? `<div class="vi">${esc(w.example_vi)}</div>` : ''}</div>` : ''}
    ${memoryHtml(w, memoOpen)}
    ${
      compact
        ? ''
        : `
    ${collocHtml(w)}
    ${mistakesHtml(w)}
    ${gram ? sec('Cách dùng & ngữ pháp', `<div class="gram">${gram}</div>`) : ''}
    ${w.grammarHtml ? sec('Ghi chú ngữ pháp', `<div class="gram-html">${sanitizeHtml(w.grammarHtml)}</div>`) : ''}
    ${syns.length || synS ? sec('Từ đồng nghĩa' + ((w.antonyms || []).length ? ' · trái nghĩa' : ''), `<div class="syn-chips">${syns.map(s => `<span>${esc(s)}</span>`).join('')}${(w.antonyms || []).map(s => `<span class="ant">≠ ${esc(s)}</span>`).join('')}</div>${synS ? `<ul class="clean">${synS}</ul>` : ''}`) : ''}
    ${fam ? sec('Họ từ (word family)', `<ul class="clean fam">${fam}</ul>`) : ''}
    ${(w.related || []).length ? sec('Cùng chủ đề hay đi cùng', `<div class="rel-chips">${w.related.map(r => `<span>${esc(r)}</span>`).join('')}</div>`) : ''}
    ${(w.suggest || []).length ? sec('Gợi ý liên tưởng', `<ul class="clean">${w.suggest.map(s => `<li>${esc(s)}</li>`).join('')}</ul>`) : ''}
    ${w.context ? sec('Ngữ cảnh bạn gặp', `<p class="muted">${hl(w.context, terms)}</p>`) : ''}`
    }
  </article>`;
}

export function srsLine(w: WordItem): string {
  const s = w.srs || ({} as any);
  const st = stateOf(w);
  const r = FSRS.retr(s);
  let txt = `<span class="pill ${st}">${STATE_LABEL[st]}</span>`;
  if (w.enc) {
    txt += ` <span class="pill enc" title="Nghiên cứu cho thấy cần khoảng 10 lần gặp có chủ đích, ở nhiều dạng bài khác nhau, để dùng được từ">Đã gặp ${w.enc}/12 lần</span>`;
  }
  if (s.state) {
    txt += ` <span class="small muted">Ôn ${s.reps} lần · quên ${s.lapses} lần · ${s.state === 2 ? 'lần tới ' + fmtDue(s.due) : 'đang trong bước học'}${r != null && s.state === 2 ? ' · khả năng nhớ ' + Math.round(r * 100) + '%' : ''}</span>`;
  } else txt += ' <span class="small muted">Chưa học</span>';
  return txt;
}

/* ================= Word Modal & Editors ================= */
export function openWord(id: string): void {
  const w = S.words.get(id);
  if (!w) return;
  const chatWord = w;
  const chatHistory: AiChatBubble[] = [
    { role: 'assistant', content: `Chào bạn! Mình có thể cùng bạn luyện cách dùng “${w.word}”.` },
  ];
  let aiChatBusy = false;
  const m = openModal(`
    <div class="modal-head"><div class="row">${srsLine(w)}</div><button class="icon-btn" data-a="close" aria-label="Đóng">✕</button></div>
    ${renderFull(w)}
    <hr class="sep">
    <div class="row">
      <button class="btn sm" data-a="edit">✎ Sửa</button>
      <button class="btn sm" data-a="star">${w.starred ? '★ Bỏ đánh dấu' : '☆ Đánh dấu'}</button>
      ${aiOn() ? '<button class="btn sm" data-a="regen">✨ Tạo lại bằng AI</button>' : ''}
      <button class="btn sm" data-a="img">🖼 Ảnh minh hoạ</button>
      <button class="btn sm" data-a="memo">💡 Mẹo nhớ</button>
      <button class="btn sm" data-a="wmap">🗺 Sơ đồ ${typeOf(w) === 'gcard' ? 'chủ điểm' : 'từ'}</button>
      <select id="mv-deck" class="btn sm" style="width:auto" aria-label="Chuyển bộ">${deckOptions(deckOf(w), false)}</select>
      <button class="btn sm" data-a="susp">${w.suspended ? '▶ Bỏ tạm ẩn' : '⏸ Tạm ẩn khỏi ôn tập'}</button>
      ${(w.senses || []).length > 1 && typeOf(w) === 'word' ? '<button class="btn sm" data-a="split" title="Nghĩa phụ khó nhớ ngang một từ mới, nên học riêng sẽ hiệu quả hơn">✂ Tách các nghĩa thành thẻ riêng</button>' : ''}
      <button class="btn sm" data-a="reset">Học lại từ đầu</button>
      <button class="btn sm danger" data-a="del">Xoá</button>
    </div>
    ${
      aiOn()
        ? `<section class="ai-chat">
      <header class="ai-chat-head"><span class="ai-chat-avatar" aria-hidden="true">✨</span><div><b>Gia sư AI</b><span>Hỏi tiếp về “${esc(w.word)}”</span></div></header>
      <div class="ai-chat-thread" id="ask-thread" aria-live="polite"></div>
      <div class="ai-chat-prompts">${['Phân biệt với từ đồng nghĩa', 'Cho thêm 3 ví dụ đời thường', 'Mẹo phát âm', 'Dùng thế nào trong IELTS Speaking?'].map(q => `<button type="button" class="chip" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
      <form class="ai-chat-compose" id="ask-form"><textarea id="ask-q" rows="2" placeholder="Ví dụ: khi nào dùng ${esc(w.word)} thay cho ${esc((w.synonyms || [])[0] || '…')}?" aria-label="Câu hỏi cho Gia sư AI"></textarea><button class="btn primary" type="submit">Gửi / Hỏi ✨</button></form>
    </section>`
        : ''
    }`);

  const askThread = () => {
    const out = $('#ask-thread', m);
    if (!out) return;
    out.innerHTML = renderAiChatBubbles(chatHistory);
    out.scrollTop = out.scrollHeight;
  };
  askThread();

  m.addEventListener('click', async e => {
    const target = e.target as Element;
    const q = target.closest<HTMLElement>('[data-q]');
    if (q) {
      ask(q.dataset.q || '');
      return;
    }
    const a = target.closest<HTMLElement>('[data-a]')?.dataset.a;
    if (!a) return;
    if (a === 'close') closeModal();
    if (a === 'edit') openEditor(w.id);
    if (a === 'star') {
      w.starred = !w.starred;
      persistWord(w);
      openWord(w.id);
    }
    if (a === 'split') {
      const extra = w.senses.slice(1);
      let n = 0;
      for (const x of extra) {
        if ([...S.words.values()].some(o => o.parent === w.id && norm(o.vi) === norm(x.vi))) continue;
        const c = makeWord(
          { ...w, type: 'word', vi: x.vi, def_en: x.def_en, example: x.example, example_vi: x.example_vi, senses: [x], core: w.core, v: w.v },
          deckOf(w),
        );
        c.parent = w.id;
        c.image = '';
        c.created = now() + n;
        persistWord(c);
        n++;
      }
      w.senses = w.senses.slice(0, 1);
      w.vi = w.senses[0]?.vi || w.vi;
      persistWord(w);
      toast(
        n ? `Đã tách ${n} nghĩa thành thẻ riêng. Mỗi nghĩa sẽ có lịch ôn của nó.` : 'Các nghĩa này đã được tách trước đó.',
        'ok',
      );
      openWord(w.id);
    }
    if (a === 'wmap') {
      if (typeOf(w) === 'gcard' && deckById(deckOf(w))) {
        closeModal();
        openDeckMap(deckById(deckOf(w))!, w.id);
      } else {
        closeModal();
        openMindMap(wordMap(w), {
          title: w.word,
          sub: 'Sơ đồ của thẻ: nghĩa, collocation, họ từ, cách dùng…',
          wordId: w.id,
        });
      }
    }
    if (a === 'img') openImagePicker(w);
    if (a === 'memo') openMemoryEditor(w);
    if (a === 'susp') {
      w.suspended = !w.suspended;
      persistWord(w);
      toast(w.suspended ? 'Đã tạm ẩn, từ này sẽ không xuất hiện khi ôn tập và chơi game.' : 'Đã đưa từ trở lại lịch ôn.');
      openWord(w.id);
    }
    if (a === 'reset') {
      if (await confirmBox(`Đặt lại tiến độ của "${w.word}"? Từ sẽ quay về trạng thái mới.`, 'Đặt lại')) {
        w.srs = FSRS.blank();
        persistWord(w);
        openWord(w.id);
      }
    }
    if (a === 'del') {
      if (await confirmBox(`Xoá "${w.word}" khỏi thư viện?`, 'Xoá')) {
        deleteWord(w.id);
        closeModal();
        toast('Đã xoá.');
        rerenderSoft();
      }
    }
    if (a === 'regen') {
      const b = target.closest('button') as HTMLButtonElement;
      b.disabled = true;
      b.innerHTML = '<span class="spin"></span> Đang tạo…';
      try {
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
        });
        persistWord(w);
        openWord(w.id);
        toast('Đã tạo lại nội dung.', 'ok');
      } catch (err: any) {
        b.disabled = false;
        b.textContent = '✨ Tạo lại bằng AI';
        if (!err?.code) toast('AI trả về dữ liệu lỗi, thử lại nhé.', 'err');
      }
    }
  });

  $<HTMLSelectElement>('#mv-deck', m)?.addEventListener('change', e => {
    w.deck = (e.target as HTMLSelectElement).value;
    persistWord(w);
    toast('Đã chuyển sang bộ "' + deckName(w.deck) + '".');
  });

  const form = $('#ask-form', m);
  async function ask(qText: string) {
    const question = qText.trim();
    if (!question || aiChatBusy) return;
    const history = chatHistory
      .filter(message => !message.pending)
      .map(({ role, content }) => ({ role, content }));
    chatHistory.push(
      { role: 'user', content: question },
      { role: 'assistant', content: '', pending: true },
    );
    aiChatBusy = true;
    const sendButton = form?.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (sendButton) sendButton.disabled = true;
    askThread();
    try {
      const answer = await aiChatNode({
        title: `${chatWord.word}${chatWord.vi ? ` — ${chatWord.vi}` : ''}`,
        context: `${deckName(chatWord.deck)} · ${typeOf(chatWord)}`,
        summary: chatWord.core || chatWord.vi || chatWord.note || chatWord.explain || chatWord.word,
        examples: [
          ...(chatWord.examples || []).map(example =>
            [example.en, example.vi].filter(Boolean).join(' — '),
          ),
          chatWord.example ? [chatWord.example, chatWord.example_vi].filter(Boolean).join(' — ') : '',
        ].filter(Boolean),
        pitfalls: [
          ...(chatWord.mistakes || []).map(item => `${item.wrong} → ${item.right}: ${item.why}`),
          ...(chatWord.contrast || []).map(item => `So với ${item.vs}: ${item.diff}`),
        ],
        history,
        question,
      });
      chatHistory[chatHistory.length - 1] = {
        role: 'assistant',
        content: answer,
      };
    } catch (error: unknown) {
      chatHistory[chatHistory.length - 1] = {
        role: 'assistant',
        content: error instanceof Error ? error.message : 'Chưa gửi được câu hỏi. Hãy thử lại.',
        error: true,
      };
    } finally {
      aiChatBusy = false;
      if (sendButton) sendButton.disabled = false;
      askThread();
    }
  }
  form?.addEventListener('submit', e => {
    e.preventDefault();
    const input = $<HTMLTextAreaElement>('#ask-q', m);
    const question = input?.value.trim() || '';
    if (question) {
      if (input) input.value = '';
      ask(question);
    }
  });
}

export function openGCardEditor(w: WordItem): void {
  const m = openModal(`<div class="modal-head"><h3>Sửa thẻ ngữ pháp</h3><button class="icon-btn" data-x aria-label="Đóng">✕</button></div>
    <form id="ge" class="stack">
      <label class="field">Loại thẻ<select id="ge-k">${GK_ORDER.map(k => `<option value="${k}" ${k === w.gkind ? 'selected' : ''}>${GK[k].ic} ${GK[k].l}</option>`).join('')}</select></label>
      <label class="field">Mặt trước (một câu hỏi, hoặc câu có ___ để điền)<textarea id="ge-q" rows="2">${esc(w.word)}</textarea></label>
      <label class="field">Đáp án ngắn<input type="text" id="ge-a" value="${esc(w.vi)}"></label>
      <label class="field">Giải thích<textarea id="ge-e" rows="2">${esc(w.explain || '')}</textarea></label>
      <label class="field">Ví dụ (mỗi dòng: câu tiếng Anh | dịch)<textarea id="ge-x" rows="3">${esc((w.examples || []).map(x => x.en + (x.vi ? ' | ' + x.vi : '')).join('\n'))}</textarea></label>
      <div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-x>Huỷ</button><button class="btn primary">Lưu</button></div>
    </form>`);
  m.addEventListener('click', e => {
    if ((e.target as Element).closest('[data-x]')) closeModal();
  });
  $('#ge', m)?.addEventListener('submit', e => {
    e.preventDefault();
    Object.assign(w, {
      gkind: $<HTMLSelectElement>('#ge-k', m)!.value,
      word: $<HTMLTextAreaElement>('#ge-q', m)!.value.trim(),
      vi: $<HTMLInputElement>('#ge-a', m)!.value.trim(),
      explain: $<HTMLTextAreaElement>('#ge-e', m)!.value.trim(),
      examples: $<HTMLTextAreaElement>('#ge-x', m)!
        .value.split('\n')
        .map(s => s.trim())
        .filter(Boolean)
        .map(s => {
          const [en, vi] = s.split('|').map(x => (x || '').trim());
          return { en, vi: vi || '' };
        }),
    });
    persistWord(w);
    closeModal();
    toast('Đã lưu.', 'ok');
    setTimeout(() => openWord(w.id), 30);
  });
}

export function openEditor(id: string | null, preset?: any): void {
  if (id && typeOf(S.words.get(id) || ({} as any)) === 'gcard') {
    openGCardEditor(S.words.get(id)!);
    return;
  }
  const isNew = !id;
  const targetDeck = preset?.deck || defaultDeckId();
  if (
    isNew &&
    (!targetDeck || (S.profile.deletedDeckIds || []).includes(targetDeck))
  ) {
    toast('Hãy tạo một bộ từ mới trước khi thêm thẻ.', 'err');
    return;
  }
  const w = isNew ? makeWord(preset || { word: '' }, targetDeck) : S.words.get(id);
  if (!w) return;
  const lines = (a?: string[]) => (a || []).join('\n');
  const m = openModal(`
    <div class="modal-head"><h3>${isNew ? 'Thêm từ thủ công' : 'Sửa thẻ: ' + esc(w.word)}</h3><button class="icon-btn" data-a="close" aria-label="Đóng">✕</button></div>
    <form id="ed" class="edit-grid">
      <label class="field">Từ tiếng Anh<input type="text" id="f-word" value="${esc(w.word)}" required autofocus></label>
      <label class="field">Nghĩa tiếng Việt<input type="text" id="f-vi" value="${esc(w.vi)}"></label>
      <label class="field">Loại từ<input type="text" id="f-pos" value="${esc(w.pos)}" placeholder="noun (n)"></label>
      <label class="field">Trình độ CEFR<input type="text" id="f-cefr" value="${esc(w.cefr)}" placeholder="B1"></label>
      <label class="field">IPA (Anh)<input type="text" id="f-ipa" value="${esc(w.ipa)}"></label>
      <label class="field">IPA (Mỹ)<input type="text" id="f-ipa_us" value="${esc(w.ipa_us)}"></label>
      <label class="field">Emoji minh hoạ<input type="text" id="f-emoji" value="${esc(w.emoji)}"></label>
      <label class="field">Bộ từ<select id="f-deck">${deckOptions(deckOf(w), false)}</select></label>
      <label class="field full">Câu ví dụ (chứa từ)<input type="text" id="f-example" value="${esc(w.example)}"></label>
      <label class="field full">Dịch câu ví dụ<input type="text" id="f-example_vi" value="${esc(w.example_vi)}"></label>
      <label class="field full">3 gợi ý liên tưởng (mỗi dòng 1 câu)<textarea id="f-suggest">${esc(lines(w.suggest))}</textarea></label>
      <label class="field">Từ đồng nghĩa (ngăn cách bằng =)<input type="text" id="f-syn" value="${esc((w.synonyms || []).join(' = '))}"></label>
      <label class="field">Mẹo nhớ (âm giống)<input type="text" id="f-mnemonic" value="${esc((w.memory && w.memory.sound) || w.mnemonic)}"></label>
      <label class="field full">Câu chứa từ đồng nghĩa (mỗi dòng 1 câu)<textarea id="f-synS">${esc(lines(w.synonym_sentences))}</textarea></label>
      <label class="field full">Collocations (mỗi dòng: cụm từ (nghĩa))<textarea id="f-coll">${esc((w.collocations || []).map(c => c.en + (c.vi ? ' (' + c.vi + ')' : '')).join('\n'))}</textarea></label>
      <label class="field full">Họ từ (mỗi dòng: từ (loại) nghĩa)<textarea id="f-fam">${esc((w.family || []).map(f => `${f.w} (${f.pos}) ${f.vi}`).join('\n'))}</textarea></label>
      <label class="field full">Cách dùng (mỗi dòng: mẫu | giải thích | ví dụ)<textarea id="f-gram">${esc((w.grammar || []).map(g => [g.pattern, g.vi, g.example].join(' | ')).join('\n'))}</textarea></label>
      <label class="field full">Ngữ cảnh bạn gặp từ<input type="text" id="f-context" value="${esc(w.context)}"></label>
      <div class="row full" style="justify-content:flex-end"><button type="button" class="btn ghost" data-a="close">Huỷ</button><button class="btn primary">Lưu thẻ</button></div>
    </form>`);
  m.addEventListener('click', e => {
    if ((e.target as Element).closest('[data-a="close"]')) closeModal();
  });
  $('#ed', m)?.addEventListener('submit', e => {
    e.preventDefault();
    const v = (fid: string) => ($<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('#' + fid, m)?.value || '').trim();
    const word = v('f-word');
    if (!word) return;
    if (isNew && findByWord(word, v('f-deck'))) {
      toast('Từ này đã có trong bộ.', 'err');
      return;
    }
    Object.assign(w, {
      word,
      vi: v('f-vi'),
      pos: v('f-pos'),
      cefr: v('f-cefr').toUpperCase(),
      ipa: v('f-ipa'),
      ipa_us: v('f-ipa_us'),
      emoji: v('f-emoji'),
      deck: v('f-deck'),
      example: v('f-example'),
      example_vi: v('f-example_vi'),
      suggest: v('f-suggest')
        .split('\n')
        .map(s => s.trim())
        .filter(Boolean),
      synonyms: v('f-syn')
        .split('=')
        .map(s => s.trim())
        .filter(Boolean),
      mnemonic: v('f-mnemonic'),
      memory: { ...(w.memory || {}), sound: v('f-mnemonic') },
      synonym_sentences: v('f-synS')
        .split('\n')
        .map(s => s.trim())
        .filter(Boolean),
      collocations: v('f-coll')
        .split('\n')
        .map(s => s.trim())
        .filter(Boolean)
        .map(parseColl),
      family: v('f-fam')
        .split('\n')
        .map(s => s.trim())
        .filter(Boolean)
        .map(parseFam),
      grammar: v('f-gram')
        .split('\n')
        .map(s => s.trim())
        .filter(Boolean)
        .map(s => {
          const [p, vi, ex] = s.split('|').map(x => (x || '').trim());
          return { pattern: p, vi: vi || '', example: ex || '' };
        }),
      context: v('f-context'),
    });
    persistWord(w);
    if (isNew) addLog('a', 1);
    closeModal();
    toast(isNew ? 'Đã thêm "' + word + '".' : 'Đã lưu thay đổi.', 'ok');
    rerenderSoft();
    if (!isNew) setTimeout(() => openWord(w.id), 50);
  });
}

export function openImagePicker(w: WordItem): void {
  const q = encodeURIComponent(w.word);
  const emojis = [
    '🏠', '🚪', '🪟', '🛋️', '🍳', '🌳', '🌊', '☀️', '🌧️', '💼', '📈', '✈️',
    '🚗', '🧠', '❤️', '😀', '😡', '😴', '⚠️', '🔑', '📚', '💡', '🎯', '🧩',
  ];
  const m = openModal(`
    <div class="modal-head"><h3>Ảnh minh hoạ cho “${esc(w.word)}”</h3><button class="icon-btn" data-a="back" aria-label="Đóng">✕</button></div>
    <div class="img-pick">
      <div class="img-prev" id="ip-prev">${w.image ? `<img src="${esc(w.image)}" alt="">` : `<span>${esc(w.emoji || '📘')}</span>`}</div>
      <div class="stack" style="flex:1;min-width:240px">
        ${aiOn() ? '<button class="btn primary" data-a="ai">✨ AI vẽ hình minh hoạ</button>' : ''}
        <label class="btn" for="ip-file">📁 Chọn ảnh từ máy / điện thoại</label><input id="ip-file" type="file" accept="image/*" hidden>
        <a class="btn" href="https://www.google.com/search?tbm=isch&q=${q}" target="_blank" rel="noopener">🔎 Tìm trên Google Hình ảnh</a>
        <div class="paste-zone" id="ip-zone" tabindex="0">Thấy ảnh ưng ý: nhấn chuột phải vào ảnh → <b>Sao chép hình ảnh</b>, quay lại đây và nhấn <span class="kbd">Ctrl</span>+<span class="kbd">V</span>. Hoặc kéo file ảnh thả vào ô này.</div>
      </div>
    </div>
    <div class="stack" style="gap:8px"><span class="small muted">Hoặc dùng emoji</span>
      <div class="row">${emojis.map(e => `<button class="chip" data-emo="${e}" style="font-size:18px">${e}</button>`).join('')}<input type="text" id="ip-emo" value="${esc(w.emoji || '')}" style="width:90px" aria-label="Emoji"></div></div>
    <p class="small muted">Mẹo: ảnh mang dấu ấn riêng (một nơi bạn từng đến, một món đồ trong nhà bạn) sẽ nhớ lâu hơn ảnh chung chung.</p>
    <div class="row" style="justify-content:space-between">${w.image ? '<button class="btn danger" data-a="rm">Xoá ảnh</button>' : '<span></span>'}<button class="btn" data-a="back">Xong</button></div>`);

  const setImg = async (url: string) => {
    w.image = url;
    persistWord(w);
    const prev = $('#ip-prev', m);
    if (prev) prev.innerHTML = `<img src="${esc(url)}" alt="">`;
    toast('Đã lưu ảnh.', 'ok');
  };
  const fromFile = async (f: File | null | undefined) => {
    if (!f || !/^image\//.test(f.type)) {
      toast('Đó không phải file ảnh.', 'err');
      return;
    }
    try {
      await setImg(await fileToDataUrl(f));
    } catch {
      toast('Không đọc được ảnh này.', 'err');
    }
  };
  const fileIn = $<HTMLInputElement>('#ip-file', m);
  if (fileIn) fileIn.onchange = e => fromFile((e.target as HTMLInputElement).files?.[0]);
  const onPaste = (e: ClipboardEvent) => {
    const it = [...(e.clipboardData?.items || [])].find(x => x.type.startsWith('image/'));
    if (it) {
      e.preventDefault();
      fromFile(it.getAsFile());
    } else if ((e.clipboardData?.getData('text') || '').startsWith('http')) {
      toast('Đó là đường link. Hãy chọn "Sao chép hình ảnh" (không phải "Sao chép địa chỉ hình ảnh").', 'err');
    }
  };
  document.addEventListener('paste', onPaste);
  const back = $('.modal-back') as any;
  if (back) back._onClose = () => document.removeEventListener('paste', onPaste);

  const zone = $('#ip-zone', m);
  zone?.addEventListener('dragover', e => {
    e.preventDefault();
    zone.classList.add('over');
  });
  zone?.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone?.addEventListener('drop', e => {
    e.preventDefault();
    zone.classList.remove('over');
    const f = e.dataTransfer?.files[0];
    if (f) fromFile(f);
    else toast('Hãy thả file ảnh, hoặc sao chép ảnh rồi nhấn Ctrl+V.', 'err');
  });
  const emoIn = $<HTMLInputElement>('#ip-emo', m);
  if (emoIn) {
    emoIn.onchange = e => {
      w.emoji = (e.target as HTMLInputElement).value.trim();
      persistWord(w);
    };
  }
  m.addEventListener('click', async e => {
    const target = e.target as Element;
    const em = target.closest<HTMLElement>('[data-emo]');
    if (em) {
      w.emoji = em.dataset.emo || '';
      if (emoIn) emoIn.value = w.emoji;
      persistWord(w);
      if (!w.image) {
        const prev = $('#ip-prev', m);
        if (prev) prev.innerHTML = `<span>${esc(w.emoji)}</span>`;
      }
      return;
    }
    const a = target.closest<HTMLElement>('[data-a]')?.dataset.a;
    if (a === 'back') openWord(w.id);
    if (a === 'rm') {
      w.image = '';
      persistWord(w);
      openImagePicker(w);
    }
    if (a === 'ai') {
      const b = target.closest('button') as HTMLButtonElement;
      b.disabled = true;
      b.innerHTML = '<span class="spin"></span> AI đang vẽ…';
      try {
        await setImg(await aiImage(w));
      } catch (err: any) {
        if (!err?.code) toast('AI vẽ chưa đạt, bấm vẽ lại nhé.', 'err');
      }
      b.disabled = false;
      b.textContent = '✨ Vẽ lại hình khác';
    }
  });
}

export function openMemoryEditor(w: WordItem): void {
  const mm = w.memory || ({} as any);
  const m = openModal(`
    <div class="modal-head"><h3>Mẹo ghi nhớ “${esc(w.word)}”</h3><button class="icon-btn" data-a="back" aria-label="Đóng">✕</button></div>
    <p class="small muted">Mẹo do chính bạn nghĩ ra, và câu nói về bản thân bạn, là thứ nhớ lâu nhất. AI chỉ gợi ý, bạn sửa lại theo cách của mình.</p>
    <form id="me" class="edit-grid">
      <label class="field full">🔊 Âm giống (từ tiếng Việt nghe giống từ tiếng Anh, nối với nghĩa)<textarea id="m-sound" rows="2">${esc(mm.sound || w.mnemonic || '')}</textarea></label>
      <label class="field full">🎬 Hình dung (một cảnh thật sống động, buồn cười càng tốt)<textarea id="m-story" rows="2">${esc(mm.story || '')}</textarea></label>
      <label class="field">🧩 Gốc từ (tiền tố, gốc, hậu tố)<textarea id="m-roots" rows="2">${esc(mm.roots || '')}</textarea></label>
      <label class="field">⚠️ Dễ nhầm với<textarea id="m-conf" rows="2">${esc(mm.confuse || '')}</textarea></label>
      <label class="field full">✍️ Câu của tôi (nói về chính bạn, có dùng từ này)<textarea id="m-my" rows="2" placeholder="Ví dụ: My grandma keeps rice wine in the ${esc(w.word)}.">${esc(w.mysentence || '')}</textarea></label>
      <label class="field full">💡 Ghi chú của tôi<textarea id="m-note" rows="2">${esc(w.note || '')}</textarea></label>
      <div class="row full" style="justify-content:space-between">${aiOn() ? '<button type="button" class="btn" data-a="ai">✨ AI gợi ý mẹo mới</button>' : '<span></span>'}<div class="row"><button type="button" class="btn ghost" data-a="back">Huỷ</button><button class="btn primary">Lưu mẹo</button></div></div>
    </form>`);
  m.addEventListener('click', async e => {
    const target = e.target as Element;
    const a = target.closest<HTMLElement>('[data-a]')?.dataset.a;
    if (a === 'back') openWord(w.id);
    if (a === 'ai') {
      const b = target.closest('button') as HTMLButtonElement;
      b.disabled = true;
      b.innerHTML = '<span class="spin"></span> Đang nghĩ…';
      try {
        const r = await aiMemory(w);
        if (r.sound) $<HTMLTextAreaElement>('#m-sound', m)!.value = r.sound;
        if (r.story) $<HTMLTextAreaElement>('#m-story', m)!.value = r.story;
        if (r.roots) $<HTMLTextAreaElement>('#m-roots', m)!.value = r.roots;
        if (r.confuse) $<HTMLTextAreaElement>('#m-conf', m)!.value = r.confuse;
      } catch (err: any) {
        if (!err?.code) toast('AI chưa trả lời được, thử lại nhé.', 'err');
      }
      b.disabled = false;
      b.textContent = '✨ Gợi ý mẹo khác';
    }
  });
  $('#me', m)?.addEventListener('submit', e => {
    e.preventDefault();
    const v = (fid: string) => ($<HTMLTextAreaElement>('#' + fid, m)?.value || '').trim();
    w.memory = { sound: v('m-sound'), story: v('m-story'), roots: v('m-roots'), confuse: v('m-conf') };
    w.mnemonic = w.memory.sound;
    w.mysentence = v('m-my');
    w.note = v('m-note');
    persistWord(w);
    toast('Đã lưu mẹo nhớ.', 'ok');
    openWord(w.id);
  });
}

/* ================= Deck & Folder Modals & AI Batch Generators ================= */
function iconPicker(id: string, val: string): string {
  return `<div class="row" style="gap:6px">${DECK_ICONS.map(i => `<button type="button" class="chip ${i === val ? 'on' : ''}" data-icon="${i}" style="font-size:18px;padding:4px 8px">${i}</button>`).join('')}<input type="text" id="${id}" value="${esc(val)}" style="width:70px" aria-label="Biểu tượng"></div>`;
}

function bindIconPicker(m: HTMLElement, id: string): void {
  m.addEventListener('click', e => {
    const b = (e.target as Element).closest<HTMLElement>('[data-icon]');
    if (!b) return;
    const inp = $<HTMLInputElement>('#' + id, m);
    if (inp) inp.value = b.dataset.icon || '';
    $$('[data-icon]', m).forEach(x => x.classList.toggle('on', x === b));
  });
}

export function openDeckEditor(d: DeckItem | null, opts: { folder?: string } = {}): Promise<DeckItem | null> {
  return new Promise(res => {
    const isNew = !d;
    const cur = d || { name: '', icon: '📘', desc: '', folder: opts.folder || '' };
    const m = openModal(
      `<div class="modal-head"><h3>${isNew ? 'Tạo bộ từ mới' : 'Sửa bộ từ'}</h3><button class="icon-btn" data-x aria-label="Đóng">✕</button></div>
      <form id="de" class="stack">
        <label class="field">Tên bộ<input type="text" id="de-name" value="${esc(cur.name)}" placeholder="Ví dụ: TOEIC Part 1, Bài báo về biến đổi khí hậu" required autofocus></label>
        <label class="field">Mô tả / chủ đề (AI dùng mô tả này để gợi ý thêm từ)<input type="text" id="de-desc" value="${esc(cur.desc || '')}" placeholder="Ví dụ: từ vựng mô tả tranh văn phòng, kho hàng"></label>
        <div class="field">Biểu tượng${iconPicker('de-icon', cur.icon || '📘')}</div>
        <div class="grid2">
          <label class="field">Nằm trong folder<select id="de-folder"><option value="">(Không thuộc folder nào)</option>${S.profile.folders.map(f => `<option value="${esc(f.id)}" ${f.id === cur.folder ? 'selected' : ''}>📁 ${esc(f.name)}</option>`).join('')}</select></label>
          <label class="field">…hoặc tạo folder mới<input type="text" id="de-newf" placeholder="Ví dụ: TOEIC"></label>
        </div>
        <div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-x>Huỷ</button><button class="btn primary">${isNew ? 'Tạo bộ' : 'Lưu'}</button></div>
      </form>`,
      { cls: 'sm', onClose: () => res(null) },
    );
    bindIconPicker(m, 'de-icon');
    m.addEventListener('click', e => {
      if ((e.target as Element).closest('[data-x]')) closeModal();
    });
    $('#de', m)?.addEventListener('submit', e => {
      e.preventDefault();
      const name = $<HTMLInputElement>('#de-name', m)!.value.trim();
      if (!name) return;
      let folder = $<HTMLSelectElement>('#de-folder', m)!.value;
      const nf = $<HTMLInputElement>('#de-newf', m)!.value.trim();
      if (nf) {
        folder = (S.profile.folders.find(x => x.name.toLowerCase() === nf.toLowerCase()) || createFolder({ name: nf })).id;
      }
      const vals = {
        name,
        desc: $<HTMLInputElement>('#de-desc', m)!.value.trim(),
        icon: $<HTMLInputElement>('#de-icon', m)!.value.trim() || '📘',
        folder,
      };
      let out: DeckItem;
      if (isNew) out = createDeck(vals);
      else {
        Object.assign(d!, vals);
        saveProfile();
        out = d!;
      }
      const back = $('.modal-back') as any;
      if (back) {
        back._onClose = null;
        back.remove();
      }
      toast(isNew ? `Đã tạo bộ "${name}".` : 'Đã lưu.', 'ok');
      res(out);
    });
  });
}

export function openFolderEditor(f: FolderItem | null): Promise<FolderItem | null> {
  return new Promise(res => {
    const isNew = !f;
    const cur = f || { name: '', icon: '📁' };
    const m = openModal(
      `<div class="modal-head"><h3>${isNew ? 'Tạo folder mới' : 'Sửa folder'}</h3><button class="icon-btn" data-x aria-label="Đóng">✕</button></div>
      <form id="fe" class="stack">
        <label class="field">Tên folder (chuyên đề lớn)<input type="text" id="fe-name" value="${esc(cur.name)}" placeholder="Ví dụ: TOEIC, IELTS, Chủ đề, Bài báo" required autofocus></label>
        <div class="field">Biểu tượng<div class="row" style="gap:6px">${['📁', '📂', '🗂️', '🎯', '🎓', '💼', '🌍', '📰', '🧠', '⭐'].map(i => `<button type="button" class="chip ${i === cur.icon ? 'on' : ''}" data-icon="${i}" style="font-size:18px;padding:4px 8px">${i}</button>`).join('')}<input type="text" id="fe-icon" value="${esc(cur.icon || '📁')}" style="width:70px" aria-label="Biểu tượng"></div></div>
        <div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-x>Huỷ</button><button class="btn primary">${isNew ? 'Tạo folder' : 'Lưu'}</button></div>
      </form>`,
      { cls: 'sm', onClose: () => res(null) },
    );
    bindIconPicker(m, 'fe-icon');
    m.addEventListener('click', e => {
      if ((e.target as Element).closest('[data-x]')) closeModal();
    });
    $('#fe', m)?.addEventListener('submit', e => {
      e.preventDefault();
      const name = $<HTMLInputElement>('#fe-name', m)!.value.trim();
      if (!name) return;
      const icon = $<HTMLInputElement>('#fe-icon', m)!.value.trim() || '📁';
      let out: FolderItem;
      if (isNew) out = createFolder({ name, icon });
      else {
        f!.name = name;
        f!.icon = icon;
        saveProfile();
        out = f!;
      }
      const back = $('.modal-back') as any;
      if (back) {
        back._onClose = null;
        back.remove();
      }
      res(out);
    });
  });
}

export function deleteDeckFlow(d: DeckItem | undefined): void {
  if (!d) return;
  const ws = [...S.words.values()].filter(w => deckOf(w) === d.id);
  const others = S.profile.decks.filter(x => x.id !== d.id);
  const m = openModal(
    `<div class="modal-head"><h3>Xoá bộ "${esc(d.name)}"</h3><button class="icon-btn" data-x aria-label="Đóng">✕</button></div>
    ${
      ws.length
        ? `<p>Bộ này có <b>${ws.length}</b> từ. Bạn muốn làm gì với chúng?</p>
    <label class="cs-opt"><input type="radio" name="dd" value="move" ${others.length ? 'checked' : 'disabled'}><div><b>Giữ từ, chuyển sang bộ khác</b><div><select id="dd-to" style="margin-top:6px">${others.length ? deckOptions(others[0].id, false).replace(new RegExp(`<option value="${escRe(esc(d.id))}"[^>]*>[^<]*</option>`), '') : ''}</select></div></div></label>
    <label class="cs-opt"><input type="radio" name="dd" value="del" ${others.length ? '' : 'checked'}><div><b>Xoá luôn ${ws.length} từ</b><div class="small muted">Không thể hoàn tác.</div></div></label>`
        : '<p>Bộ đang trống.</p>'
    }
    <div class="row" style="justify-content:flex-end"><button class="btn ghost" data-x>Huỷ</button><button class="btn danger" id="dd-go">Xoá bộ</button></div>`,
    { cls: 'sm' },
  );
  m.addEventListener('click', e => {
    if ((e.target as Element).closest('[data-x]')) closeModal();
  });
  const goBtn = $('#dd-go', m);
  if (goBtn) {
    goBtn.onclick = () => {
      const mode = $<HTMLInputElement>('input[name=dd]:checked', m)?.value || 'del';
      if (mode === 'move') {
        const to = $<HTMLSelectElement>('#dd-to', m)!.value;
        ws.forEach(w => {
          w.deck = to;
          persistWord(w);
        });
      }
      deleteDecks([d.id], mode !== 'move');
      closeModal();
      toast('Đã xoá bộ.', 'ok');
      render();
    };
  }
}

export async function generateList(
  items: { word: string; context?: string }[],
  deck: string,
  listEl: HTMLElement | null,
  onDone?: ((made: number) => void) | null,
  type = 'word',
): Promise<void> {
  if (!listEl) return;
  const bs = type === 'grammar' ? 1 : type === 'phrase' ? 2 : 3;
  S.busy = true;
  const rows = items.map(it => ({ ...it, key: rid('g'), failed: false }));
  const dup = rows.filter(r => findByWord(r.word, deck));
  const todo = rows.filter(r => !findByWord(r.word, deck));
  listEl.insertAdjacentHTML(
    'afterbegin',
    rows
      .map(
        r =>
          `<div class="gen-item" id="${r.key}"><b style="font-family:var(--font-word);font-size:17px">${esc(r.word)}</b>${r.context ? `<span class="small muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:40ch">${esc(r.context)}</span>` : ''}<span class="st">${dup.includes(r) ? 'Đã có trong bộ' : 'Đang chờ'}</span></div>`,
      )
      .join(''),
  );
  const setSt = (r: (typeof rows)[number], cls: string, html: string) => {
    const el = $('#' + r.key);
    if (el) {
      const s = el.querySelector('.st');
      if (s) {
        s.className = 'st ' + cls;
        s.innerHTML = html;
      }
    }
  };
  let made = 0;
  const run = async (batch: typeof rows): Promise<string | void> => {
    batch.forEach(r => setSt(r, 'run', '<span class="spin"></span> AI đang soạn…'));
    try {
      const data = await aiGenerate(batch, type);
      batch.forEach((r, i) => {
        const o = data[i] || data.find((x: any) => norm(x.input || x.word) === norm(r.word));
        if (!o || !o.word) {
          setSt(r, 'err', 'Lỗi dữ liệu');
          r.failed = true;
          return;
        }
        if (findByWord(o.word, deck)) {
          setSt(r, '', 'Đã có trong bộ');
          return;
        }
        const w = makeWord({ ...o, context: r.context }, deck);
        w.created = now() + made;
        persistWord(w);
        made++;
        addLog('a', 1);
        setSt(r, 'ok', `✓ <button class="btn sm" data-open="${w.id}">Xem thẻ</button>`);
      });
    } catch (e: any) {
      if (e && (e.code === 'not_granted' || e.code === 'rate_limited' || e.code === 'not_available')) {
        batch.forEach(r => {
          setSt(r, 'err', 'Chưa tạo được');
          r.failed = true;
        });
        return 'stop';
      }
      if (batch.length > 1) {
        for (const r of batch) {
          const st = await run([r]);
          if (st === 'stop') return 'stop';
        }
      } else {
        setSt(batch[0], 'err', 'Lỗi, thử lại sau');
        batch[0].failed = true;
      }
    }
  };
  for (let i = 0; i < todo.length; i += bs) {
    const st = await run(todo.slice(i, i + bs));
    if (st === 'stop') {
      todo.slice(i + bs).forEach(r => {
        setSt(r, 'err', 'Chưa tạo');
        r.failed = true;
      });
      break;
    }
  }
  S.busy = false;
  const failed = todo.filter(r => r.failed);
  if (failed.length) {
    failed.forEach(r => S.profile.inbox.push({ id: rid('i'), word: r.word, context: r.context, type: type as any, t: now() }));
    saveProfile();
    toast(failed.length + ' từ chưa tạo được đã được đưa vào hộp chờ.', 'err');
  }
  if (made) {
    toast('Đã tạo ' + made + ' thẻ mới.', 'ok');
    refreshBadges();
  }
  if (onDone) onDone(made);
}

export function renderSuggestList(
  out: HTMLElement,
  list: { word: string; vi?: string; why?: string }[],
  onCreate: (items: { word: string; context: string }[]) => void,
): void {
  if (!list.length) {
    out.innerHTML = '<p class="muted small">Không tìm thấy từ phù hợp.</p>';
    return;
  }
  out.innerHTML = `<div class="stack" style="gap:8px">
    <div class="row between"><label class="row small"><input type="checkbox" class="sg-all" checked> Chọn tất cả</label><button class="btn primary sm sg-go">✨ Tạo thẻ cho từ đã chọn</button></div>
    ${list
      .map((x, i) => {
        const has = findByWord(x.word);
        return `<label class="inbox-item"><input type="checkbox" class="sg" value="${i}" ${has ? '' : 'checked'}><div style="flex:1;min-width:0"><b style="font-family:var(--font-word);font-size:17px">${esc(x.word)}</b> <span class="muted">${esc(x.vi || '')}</span>${has ? ' <span class="pill young">đã có</span>' : ''}${x.why ? `<div class="ctx">${esc(x.why)}</div>` : ''}</div></label>`;
      })
      .join('')}</div>`;
  const allCb = $<HTMLInputElement>('.sg-all', out);
  if (allCb) {
    allCb.onchange = e => $$<HTMLInputElement>('.sg', out).forEach(c => (c.checked = (e.target as HTMLInputElement).checked));
  }
  const goBtn = $('.sg-go', out) as HTMLButtonElement | null;
  if (goBtn) {
    goBtn.onclick = () => {
      const items = $$<HTMLInputElement>('.sg', out)
        .filter(c => c.checked)
        .map(c => ({ word: list[+c.value].word, context: '' }));
      if (!items.length) return;
      out.innerHTML = '';
      onCreate(items);
    };
  }
}

export async function suggestForDeck(d: DeckItem, out: HTMLElement | null, genList: HTMLElement | null, type = 'word'): Promise<void> {
  if (!out) return;
  const topic = d.name + (d.desc ? ' – ' + d.desc : '');
  out.innerHTML = '<p class="muted small"><span class="spin"></span> AI đang tìm từ cho chủ đề này…</p>';
  try {
    const have = [...S.words.values()].map(w => w.word);
    const list = await aiTopic(topic, 'B1–B2', type === 'grammar' ? 8 : 15, have, type);
    renderSuggestList(out, list, items => generateList(items, d.id, genList, null, type));
  } catch {
    out.innerHTML = '<p class="muted small">Chưa gợi ý được, thử lại sau nhé.</p>';
  }
}

export function openTopicDeck(opts: { folder?: string } = {}): void {
  const fsel = opts.folder || '';
  const m = openModal(`<div class="modal-head"><h3>✨ Tạo bộ từ theo chủ đề</h3><button class="icon-btn" data-x aria-label="Đóng">✕</button></div>
    <div class="stack" style="gap:8px"><span class="small muted">Chọn nhanh</span><div class="row">${TOPIC_PRESETS.map((p, i) => `<button type="button" class="chip" data-pre="${i}">${p.icon} ${esc(p.name)}</button>`).join('')}</div></div>
    <form id="td" class="stack">
      <div class="row between"><span class="small muted">Loại thẻ</span>${typeTabs('td-type', 'word')}</div>
      <label class="field">Chủ đề (càng cụ thể càng tốt, có thể dán tiêu đề bài báo)<input type="text" id="td-topic" placeholder="Ví dụ: TOEIC Part 1 – mô tả tranh trong kho hàng; Bài báo về rác thải nhựa" required autofocus></label>
      <div class="grid2">
        <label class="field">Trình độ<select id="td-level"><option>A2</option><option selected>B1–B2</option><option>B2–C1</option><option>TOEIC 450–650</option><option>TOEIC 650–850</option><option>TOEIC 850+</option><option>IELTS 5.5–6.5</option><option>IELTS 7.0+</option></select></label>
        <label class="field">Số từ<select id="td-n"><option>10</option><option selected>15</option><option>20</option><option>30</option></select></label>
        <label class="field">Tên bộ<input type="text" id="td-name" placeholder="Tự đặt theo chủ đề"></label>
        <label class="field">Biểu tượng<input type="text" id="td-icon" value="🎯"></label>
        <label class="field">Folder<select id="td-folder"><option value="">(Không thuộc folder nào)</option>${S.profile.folders.map(f => `<option value="${esc(f.id)}" ${f.id === fsel ? 'selected' : ''}>📁 ${esc(f.name)}</option>`).join('')}</select></label>
        <label class="field">…hoặc folder mới<input type="text" id="td-newf" placeholder="Ví dụ: TOEIC"></label>
      </div>
      <div class="row" style="justify-content:flex-end"><button class="btn primary" id="td-go">Gợi ý danh sách từ</button></div>
    </form>
    <div id="td-out"></div>`);
  m.addEventListener('click', e => {
    const target = e.target as Element;
    if (target.closest('[data-x]')) {
      closeModal();
      return;
    }
    const tb = target.closest('#td-type [data-type]');
    if (tb) {
      $$('#td-type [data-type]', m).forEach(x => x.classList.toggle('on', x === tb));
      return;
    }
    const pr = target.closest<HTMLElement>('[data-pre]');
    if (!pr) return;
    const p = TOPIC_PRESETS[+pr.dataset.pre!];
    $$<HTMLElement>('#td-type [data-type]', m).forEach(x => x.classList.toggle('on', x.dataset.type === (p.type || 'word')));
    $<HTMLInputElement>('#td-topic', m)!.value = p.topic;
    $<HTMLInputElement>('#td-name', m)!.value = p.name;
    $<HTMLInputElement>('#td-icon', m)!.value = p.icon;
    const ex = S.profile.folders.find(f => f.name.toLowerCase() === p.folder.toLowerCase());
    if (ex) {
      $<HTMLSelectElement>('#td-folder', m)!.value = ex.id;
      $<HTMLInputElement>('#td-newf', m)!.value = '';
    } else {
      $<HTMLSelectElement>('#td-folder', m)!.value = '';
      $<HTMLInputElement>('#td-newf', m)!.value = p.folder;
    }
    if (p.folder.startsWith('TOEIC')) $<HTMLSelectElement>('#td-level', m)!.value = 'TOEIC 650–850';
    if (p.folder.startsWith('IELTS')) $<HTMLSelectElement>('#td-level', m)!.value = 'IELTS 5.5–6.5';
  });
  $('#td', m)?.addEventListener('submit', async e => {
    e.preventDefault();
    const topic = $<HTMLInputElement>('#td-topic', m)!.value.trim();
    if (!topic) return;
    const btn = $<HTMLButtonElement>('#td-go', m)!;
    btn.disabled = true;
    btn.innerHTML = '<span class="spin"></span> AI đang chọn từ…';
    const out = $('#td-out', m)!;
    try {
      const ttype = $<HTMLElement>('#td-type .on', m)?.dataset.type || 'word';
      const nVal = +$<HTMLSelectElement>('#td-n', m)!.value;
      const list = await aiTopic(
        topic,
        $<HTMLSelectElement>('#td-level', m)!.value,
        ttype === 'grammar' ? Math.min(10, nVal) : nVal,
        [...S.words.values()].map(w => w.word),
        ttype,
      );
      renderSuggestList(out, list, items => {
        let folder = $<HTMLSelectElement>('#td-folder', m)!.value;
        const nf = $<HTMLInputElement>('#td-newf', m)!.value.trim();
        if (nf) {
          folder = (S.profile.folders.find(x => x.name.toLowerCase() === nf.toLowerCase()) || createFolder({ name: nf })).id;
        }
        const name = $<HTMLInputElement>('#td-name', m)!.value.trim() || topic.slice(0, 40);
        const deck = createDeck({ name, folder, icon: $<HTMLInputElement>('#td-icon', m)!.value.trim() || '🎯', desc: topic });
        closeModal();
        DK.open = deck.id;
        DK.folder = folder || null;
        if (S.route === 'decks') render();
        else location.hash = 'decks';
        setTimeout(() => {
          const gl = $('#gen-list');
          if (gl) {
            generateList(
              items,
              deck.id,
              gl,
              () => {
                if (S.route === 'decks' && DK.open === deck.id) render();
              },
              ttype,
            );
          }
        }, 60);
      });
      const go = out.querySelector('.sg-go');
      if (go) go.textContent = '✨ Tạo bộ & tạo thẻ';
    } catch {
      out.innerHTML = '<p class="muted small">Chưa gợi ý được, thử lại nhé.</p>';
    }
    btn.disabled = false;
    btn.textContent = 'Gợi ý lại';
  });
}

/* ================= Grammar Creator Modal ================= */
export function openGrammarCreator(prefill: { topic?: string; text?: string } = {}): void {
  const m = openModal(`<div class="modal-head"><h3>🧩 Tạo chủ điểm ngữ pháp</h3><button class="icon-btn" data-x aria-label="Đóng">✕</button></div>
    <p class="small muted">Nhập tên chủ điểm, hoặc dán nguyên phần lý thuyết bạn copy trên mạng. App sẽ tách nó thành nhiều thẻ nhỏ (bản chất, công thức, cách dùng, phân biệt, sửa lỗi, điền câu), kèm bài tập, sơ đồ tư duy và từ vựng đi kèm.</p>
    <form id="gc" class="stack">
      <label class="field">Tên chủ điểm<input type="text" id="gc-topic" value="${esc(prefill.topic || '')}" placeholder="Ví dụ: Present perfect vs past simple" autofocus></label>
      <div class="row">${GRAMMAR_PRESETS.map(p => `<button type="button" class="chip" data-pre="${esc(p)}">${esc(p)}</button>`).join('')}</div>
      <label class="field">Lý thuyết copy từ web, sách, ghi chép (không bắt buộc)<textarea id="gc-text" rows="7" placeholder="Dán nội dung vào đây. AI sẽ đọc, sửa chỗ sai và tách thành thẻ.">${esc(prefill.text || '')}</textarea></label>
      <div class="grid2"><label class="field">Trình độ<select id="gc-level"><option>A2</option><option selected>B1</option><option>B2</option><option>C1</option></select></label>
        <label class="field">Số thẻ nhỏ<select id="gc-n"><option>10</option><option selected>14</option><option>20</option></select></label></div>
      <div class="row" style="justify-content:flex-end"><button type="button" class="btn" id="gc-chat">🤖 Dùng form lệnh với chatbot miễn phí</button><button class="btn primary" id="gc-go" ${aiOn() ? '' : 'disabled title="' + esc(aiHint()) + '"'}>✨ AI tách thành thẻ</button></div>
    </form>
    <div id="gc-chatbox" hidden class="stack">
      <ol class="steps-ol"><li><b>Sao chép form lệnh</b> (đã điền chủ điểm và lý thuyết của bạn) <button class="btn sm primary" id="gc-copy">📋 Sao chép</button></li>
        <li>Dán vào <a href="https://gemini.google.com/app" target="_blank" rel="noopener">Gemini</a>, <a href="https://chatgpt.com/" target="_blank" rel="noopener">ChatGPT</a> hoặc <a href="https://claude.ai/new" target="_blank" rel="noopener">Claude</a> rồi gửi.</li>
        <li>Sao chép toàn bộ câu trả lời (bắt đầu bằng <code>{</code>) và dán vào ô dưới.</li></ol>
      <textarea id="gc-prompt" rows="4" readonly hidden></textarea>
      <textarea id="gc-result" rows="6" placeholder='{ "topic": "...", "cards": [ ... ] }'></textarea>
      <div class="row" style="justify-content:flex-end"><button class="btn primary" id="gc-parse">Xem trước</button></div>
    </div>
    <p id="gc-progress" class="small muted" role="status" aria-live="polite"></p>
    <div id="gc-out"></div>`);

  const val = () => ({
    topic: $<HTMLInputElement>('#gc-topic', m)!.value.trim(),
    text: $<HTMLTextAreaElement>('#gc-text', m)!.value.trim(),
    level: $<HTMLSelectElement>('#gc-level', m)!.value,
    n: +$<HTMLSelectElement>('#gc-n', m)!.value,
  });

  m.addEventListener('click', e => {
    const target = e.target as Element;
    if (target.closest('[data-x]')) {
      closeModal();
      return;
    }
    const p = target.closest<HTMLElement>('[data-pre]');
    if (p) $<HTMLInputElement>('#gc-topic', m)!.value = p.dataset.pre || '';
  });

  $('#gc-chat', m)!.onclick = () => {
    const v = val();
    if (!v.topic && !v.text) {
      toast('Nhập tên chủ điểm hoặc dán lý thuyết trước.', 'err');
      return;
    }
    $('#gc-chatbox', m)!.hidden = false;
    $<HTMLTextAreaElement>('#gc-prompt', m)!.value = buildGrammarPrompt(v);
    $('#gc-result', m)!.focus();
  };
  $('#gc-copy', m)!.onclick = () => {
    const ta = $<HTMLTextAreaElement>('#gc-prompt', m)!;
    ta.value = buildGrammarPrompt(val());
    ta.hidden = false;
    ta.select();
    copyText(ta.value);
  };
  $('#gc-parse', m)!.onclick = () => {
    try {
      preview(normGrammarResult(parseJSON($<HTMLTextAreaElement>('#gc-result', m)!.value)));
    } catch {
      toast('Chưa đọc được kết quả. Hãy dán đúng đoạn JSON chatbot trả về (từ { đến }).', 'err');
    }
  };
  $('#gc', m)?.addEventListener('submit', async e => {
    e.preventDefault();
    const v = val();
    if (!v.topic && !v.text) {
      toast('Nhập tên chủ điểm hoặc dán lý thuyết trước.', 'err');
      return;
    }
    const b = $<HTMLButtonElement>('#gc-go', m)!;
    b.disabled = true;
    const progress = $('#gc-progress', m)!;
    progress.textContent = `⏳ Đang tạo 0/${v.n} thẻ...`;
    try {
      const result = await aiGrammarTopic({
        ...v,
        onProgress: (partial, completed, total) => {
          progress.textContent = `⏳ Đang tạo ${completed}/${total} thẻ...`;
          preview(partial);
        },
      });
      preview(result);
      progress.textContent = `✓ Đã tạo ${result.cards.length}/${v.n} thẻ.`;
    } catch (err: any) {
      if (!err?.code) toast('AI trả về chưa đúng mẫu, bấm thử lại nhé.', 'err');
    } finally {
      b.disabled = false;
      b.textContent = '✨ Tách lại';
    }
  });

  let previewResult: ReturnType<typeof normGrammarResult> | null = null;
  function preview(res: ReturnType<typeof normGrammarResult>) {
    const out = $('#gc-out', m)!;
    const selectedCards = new Map<string, boolean>();
    if (previewResult) {
      $$<HTMLInputElement>('.gc-c', out).forEach(input => {
        const card = previewResult!.cards[+input.value];
        if (card) selectedCards.set(card.q, input.checked);
      });
    }
    previewResult = res;
    const byKind = GK_ORDER.map(
      k => [k, res.cards.map((c: any, i: number) => ({ c, i })).filter((x: { c: any; i: number }) => x.c.gkind === k)] as const,
    ).filter(([, arr]) => arr.length);
    out.innerHTML = `<div class="stack" style="margin-top:8px">
      <div class="core"><b>${esc(res.topic)}${res.topic_vi ? ' · ' + esc(res.topic_vi) : ''}</b><span>${esc(res.summary || '')}</span></div>
      <div class="row small muted">${res.overview ? '1 thẻ tổng quan (8 bài tập) · ' : ''}${res.cards.length} thẻ nhỏ · ${res.mindmap ? 'có sơ đồ tư duy' : 'không có sơ đồ'} · ${res.vocab.length} từ vựng đi kèm ${res.mindmap ? '<button class="btn sm" id="gc-map">🗺 Xem sơ đồ</button>' : ''}</div>
      ${byKind
        .map(
          ([k, arr]) =>
            `<div class="stack" style="gap:6px"><b class="small">${GK[k].ic} ${GK[k].l} (${arr.length})</b>${arr
              .map(
                ({ c, i }: { c: any; i: number }) =>
                  `<label class="inbox-item"><input type="checkbox" class="gc-c" value="${i}" ${selectedCards.get(c.q) !== false ? 'checked' : ''}><div style="flex:1;min-width:0"><div>${esc(c.q)}</div><div class="ctx">→ ${esc(c.a)}</div></div></label>`,
              )
              .join('')}</div>`,
        )
        .join('')}
      ${
        res.vocab.length
          ? `<div class="stack" style="gap:6px"><b class="small">📚 Từ vựng đi kèm</b><div class="row">${res.vocab
              .map(
                (v: any, i: number) =>
                  `<label class="chip"><input type="checkbox" class="gc-v" value="${i}" ${findByWord(v.word) ? '' : 'checked'}> ${esc(v.word)} <span class="muted">${esc(v.vi || '')}</span></label>`,
              )
              .join('')}</div></div>`
          : ''
      }
      <div class="row" style="justify-content:flex-end"><button class="btn primary big" id="gc-make">Tạo chủ điểm</button></div></div>`;

    const mb = $('#gc-map', out);
    if (mb) mb.onclick = () => openMindMap(normMap(res.mindmap), { title: res.topic, sub: 'Xem trước' });

    $('#gc-make', out)!.onclick = () => {
      const cardIdx = new Set($$<HTMLInputElement>('.gc-c', out).filter(x => x.checked).map(x => +x.value));
      const vocabIdx = new Set($$<HTMLInputElement>('.gc-v', out).filter(x => x.checked).map(x => +x.value));
      const filteredRes = {
        ...res,
        cards: res.cards.filter((_: any, i: number) => cardIdx.has(i)),
        vocab: res.vocab.filter((_: any, i: number) => vocabIdx.has(i)),
      };
      const { deck } = createGrammarTopic(filteredRes, { withVocab: !aiOn(), open: true });
      closeModal();
      GR.topic = deck.id;
      if (S.route === 'grammar') render();
      else location.hash = 'grammar';
      if (filteredRes.vocab.length && aiOn()) {
        setTimeout(() => {
          const items = filteredRes.vocab.map((v: any) => ({ word: v.word, context: '' }));
          const gl = $('#gen-list');
          if (gl) generateList(items, deck.id, gl, null, /\s/.test(items[0].word) ? 'phrase' : 'word');
        }, 120);
      }
    };
  }
}

/* ================= MIND MAP ================= */
const MM_COLORS = ['#58cc02', '#4cc3ff', '#ffb020', '#ff7a6b', '#b07cff', '#3fd17a', '#ff6fae', '#22c3b5'];
const MM_FONT = (d: number) =>
  d === 0
    ? "800 18px 'Be Vietnam Pro', system-ui, sans-serif"
    : d === 1
      ? "700 15px 'Be Vietnam Pro', system-ui, sans-serif"
      : "500 14px 'Be Vietnam Pro', system-ui, sans-serif";
const MM_HGAP = 46;
const MM_VGAP = 12;

interface MMState {
  tree: MindMapNode;
  opts: any;
  el: HTMLElement;
  svg: SVGSVGElement;
  world: SVGGElement;
  recall: boolean;
  shown: Set<string>;
  edit: boolean;
  sel: string | null;
  v: { x: number; y: number; k: number };
  dirty: boolean;
  hideDepth: number;
  viewMode: 'branch' | 'notebook';
  teachingNodeId: string | null;
  teachingBusyKey: string | null;
  teachingError: string;
  teachingCollapsed: boolean;
  chatMessages: Map<string, AiChatBubble[]>;
  chatBusyKey: string | null;
  aiSaveTargetDeckId: string;
  aiSaveTerms: Map<string, string>;
  aiSaveNotice: AiSaveNotice | null;
  resizePointerId: number | null;
  resizeAxis: 'x' | 'y' | null;
  resizeStartCoord: number;
  resizeStartSize: number;
  resizePendingSize: number | null;
  resizeFrame: number;
}

let MM: MMState | null = null;
let mmViewFrame = 0;
let _mmctx: CanvasRenderingContext2D | null = null;
const mmExplanationCache = new Map<string, string>();
const mmExplanationPending = new Map<string, Promise<string>>();

function mmTextW(t: string, font: string): number {
  _mmctx = _mmctx || document.createElement('canvas').getContext('2d');
  if (!_mmctx) return t.length * 9;
  _mmctx.font = font;
  return _mmctx.measureText(t).width;
}

function mmWrap(text: string, maxW: number, font: string): string[] {
  const words = String(text).split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (mmTextW(t, font) > maxW && cur) {
      lines.push(cur);
      cur = w;
    } else cur = t;
  }
  if (cur) lines.push(cur);
  if (lines.length > 4) {
    lines.length = 4;
    lines[3] = lines[3].replace(/.{0,2}$/, '…');
  }
  return lines;
}

function mmStableId(seed: string): string {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index++) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return 'mm_' + (hash >>> 0).toString(36);
}

function mmIds(n: MindMapNode, path = 'root'): MindMapNode {
  if (!n.id) n.id = mmStableId(`${path}:${n.t}`);
  (n.c || []).forEach((child, index) =>
    mmIds(child, `${path}.${index}:${child.t}`),
  );
  return n;
}

function mmCompactTree(tree: MindMapNode): MindMapNode {
  const collapseBelowCore = (node: MindMapNode, depth: number) => {
    node.collapsed = depth > 0 && Boolean(node.c?.length);
    (node.c || []).forEach(child => collapseBelowCore(child, depth + 1));
  };
  collapseBelowCore(tree, 0);
  return tree;
}

function mmFind(n: MindMapNode, id: string, parent: MindMapNode | null = null): { node: MindMapNode; parent: MindMapNode | null } | null {
  if (n.id === id) return { node: n, parent };
  for (const k of n.c || []) {
    const r = mmFind(k, id, n);
    if (r) return r;
  }
  return null;
}

function mmDepth(n: MindMapNode): number {
  return 1 + Math.max(0, ...(n.c || []).map(mmDepth));
}

function mmCount(n: MindMapNode, minDepth: number, d = 0): number {
  return (d >= minDepth ? 1 : 0) + (n.c || []).reduce((a, k) => a + mmCount(k, minDepth, d + 1), 0);
}

function mmClean(n: MindMapNode): MindMapNode {
  const o: MindMapNode = { id: n.id, t: n.t };
  if (n.ref) o.ref = n.ref;
  if (n.collapsed) o.collapsed = true;
  if ((n.c || []).length) o.c = n.c!.map(mmClean);
  return o;
}

export function closeMindMap(): void {
  if (!MM) return;
  if (MM.resizeFrame) cancelAnimationFrame(MM.resizeFrame);
  if (MM.dirty && MM.opts.onSave) MM.opts.onSave(mmClean(MM.tree));
  MM.el.remove();
  MM = null;
}

export function isMindMapOpen(): boolean {
  return !!MM;
}

export function openMindMap(tree: MindMapNode | null, opts: any = {}): void {
  closeMindMap();
  if (!tree) {
    toast('Chưa có dữ liệu để vẽ sơ đồ.', 'err');
    return;
  }
  const el = document.createElement('div');
  el.id = 'mm';
  el.className = 'mm-overlay';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Sơ đồ tư duy');
  el.innerHTML = `<div class="mm-bar">
      <div class="mm-title"><b>${esc(opts.title || tree.t)}</b><span class="small muted">${esc(opts.sub || '')}</span></div>
      <div class="mm-tools">
        <button class="btn sm active" data-m="view-branch" aria-pressed="true">🗺 Sơ đồ nhánh gọn</button>
        <button class="btn sm" data-m="view-notebook" aria-pressed="false">📓 Dạng sổ tay liệt kê</button>
        <button class="btn sm" data-m="recall" title="Che các nhánh con, tự nhớ lại rồi bấm để kiểm tra">🙈 Che & nhớ lại</button>
        <button class="btn sm" data-m="expand">Mở hết</button><button class="btn sm" data-m="collapse">Thu gọn</button>
        ${opts.editable ? '<button class="btn sm" data-m="edit">✎ Sửa</button>' : ''}
        ${opts.extra || ''}
        <button class="icon-btn" data-m="zout" aria-label="Thu nhỏ">－</button><button class="icon-btn" data-m="zin" aria-label="Phóng to">＋</button><button class="icon-btn" data-m="fit" aria-label="Vừa màn hình">⤢</button>
        <button class="icon-btn" data-m="close" aria-label="Đóng">✕</button>
      </div></div>
    <div class="mm-edit" hidden></div>
    <div class="mm-hint small"></div>
    <svg class="mm-svg" xmlns="http://www.w3.org/2000/svg"><g class="mm-world"></g></svg>
    <main class="mm-notebook" hidden></main>
    <aside class="mm-teach-drawer" hidden aria-live="polite"></aside>`;
  document.body.appendChild(el);
  const sourceKey = String(opts.deckId || opts.cacheKey || opts.wordId || opts.title || tree.t);
  MM = {
    tree: mmCompactTree(mmIds(clone(tree), sourceKey)),
    opts,
    el,
    svg: el.querySelector('svg')!,
    world: el.querySelector('.mm-world')!,
    recall: false,
    shown: new Set(),
    edit: false,
    sel: null,
    v: { x: 0, y: 0, k: 1 },
    dirty: false,
    hideDepth: 1,
    viewMode: 'branch',
    teachingNodeId: null,
    teachingBusyKey: null,
    teachingError: '',
    teachingCollapsed: false,
    chatMessages: new Map(),
    chatBusyKey: null,
    aiSaveTargetDeckId: getLastAiTargetDeck(),
    aiSaveTerms: new Map(),
    aiSaveNotice: null,
    resizePointerId: null,
    resizeAxis: null,
    resizeStartCoord: 0,
    resizeStartSize: 0,
    resizePendingSize: null,
    resizeFrame: 0,
  };
  el.querySelector('.mm-tools')?.addEventListener('click', mmTool);
  el.querySelector('.mm-notebook')?.addEventListener('click', mmNotebookClick);
  const teachingPanel = el.querySelector('.mm-teach-drawer');
  teachingPanel?.addEventListener('click', mmTeachTool);
  teachingPanel?.addEventListener('submit', mmChatSubmit);
  teachingPanel?.addEventListener('submit', mmAiSaveSubmit);
  teachingPanel?.addEventListener('keydown', mmChatKeydown);
  teachingPanel?.addEventListener('change', mmAiSaveTargetChange);
  teachingPanel?.addEventListener('input', mmAiSaveTermInput);
  teachingPanel?.addEventListener('pointerdown', mmResizePointerDown);
  teachingPanel?.addEventListener('pointermove', mmResizePointerMove);
  teachingPanel?.addEventListener('pointerup', mmResizePointerEnd);
  teachingPanel?.addEventListener('pointercancel', mmResizePointerEnd);
  mmBindPan();
  mmRender();
  mmFit();
  if (opts.onOpen) opts.onOpen(el);
}

function mmLayout(): void {
  if (!MM) return;
  const root = MM.tree;
  const maxD = mmDepth(root) - 1;
  MM.hideDepth = maxD >= 2 ? 2 : 1;
  const measure = (n: MindMapNode, d: number) => {
    const hidden = MM!.recall && d >= MM!.hideDepth && !MM!.shown.has(n.id!);
    const font = MM_FONT(d);
    const maxW = d === 0 ? 260 : d === 1 ? 210 : 250;
    n._lines = hidden ? ['?'] : mmWrap(n.t, maxW, font);
    n._font = font;
    n._lh = d === 0 ? 24 : d === 1 ? 20 : 19;
    n._d = d;
    n._hidden = hidden;
    const w = Math.max(28, ...n._lines.map(l => mmTextW(l, font)));
    n._w = Math.ceil(w) + (d === 0 ? 40 : 26);
    n._h = n._lines.length * n._lh + (d === 0 ? 26 : 16);
    const kids = n.collapsed ? [] : n.c || [];
    kids.forEach(k => measure(k, d + 1));
    const sum = kids.reduce((a, k) => a + (k._sh || 0), 0) + Math.max(0, kids.length - 1) * MM_VGAP;
    n._sh = Math.max(n._h, sum);
  };
  const place = (n: MindMapNode, x: number, top: number, dir: number, color: string) => {
    n._x = x;
    n._y = top + (n._sh || 0) / 2;
    n._dir = dir;
    n._color = color;
    const kids = n.collapsed ? [] : n.c || [];
    const sum = kids.reduce((a, k) => a + (k._sh || 0), 0) + Math.max(0, kids.length - 1) * MM_VGAP;
    let y = top + ((n._sh || 0) - sum) / 2;
    for (const k of kids) {
      place(k, x + dir * ((n._w || 0) / 2 + MM_HGAP + (k._w || 0) / 2), y, dir, color);
      y += (k._sh || 0) + MM_VGAP;
    }
  };
  measure(root, 0);
  root._x = 0;
  root._y = 0;
  root._dir = 0;
  root._color = 'var(--accent)';
  const kids = root.collapsed ? [] : root.c || [];
  const total = kids.reduce((a, k) => a + (k._sh || 0), 0);
  const right: MindMapNode[] = [];
  const left: MindMapNode[] = [];
  let acc = 0;
  kids.forEach((k, i) => {
    k._ci = i;
    if (acc < total / 2 || kids.length <= 2) {
      right.push(k);
      acc += k._sh || 0;
    } else left.push(k);
  });
  if (kids.length === 2) {
    right.length = 0;
    left.length = 0;
    right.push(kids[0]);
    left.push(kids[1]);
  }
  [
    [right, 1] as const,
    [left, -1] as const,
  ].forEach(([arr, dir]) => {
    const h = arr.reduce((a, k) => a + (k._sh || 0), 0) + Math.max(0, arr.length - 1) * MM_VGAP * 2;
    let y = -h / 2;
    arr.forEach(k => {
      place(k, dir * ((root._w || 0) / 2 + MM_HGAP * 1.4 + (k._w || 0) / 2), y, dir, MM_COLORS[(k._ci || 0) % MM_COLORS.length]);
      y += (k._sh || 0) + MM_VGAP * 2;
    });
  });
}

function mmNodePath(root: MindMapNode, id: string, path: MindMapNode[] = []): MindMapNode[] | null {
  const nextPath = [...path, root];
  if (root.id === id) return nextPath;
  for (const child of root.c || []) {
    const found = mmNodePath(child, id, nextPath);
    if (found) return found;
  }
  return null;
}

function mmFirstReferencedWord(node: MindMapNode): WordItem | undefined {
  if (node.ref) {
    const word = S.words.get(node.ref);
    if (word) return word;
  }
  for (const child of node.c || []) {
    const word = mmFirstReferencedWord(child);
    if (word) return word;
  }
  return undefined;
}

function mmResolveWord(node: MindMapNode, path: MindMapNode[]): WordItem | undefined {
  if (node.ref) {
    const direct = S.words.get(node.ref);
    if (direct) return direct;
  }
  for (let index = path.length - 2; index >= 0; index--) {
    const owner = path[index].ref ? S.words.get(path[index].ref!) : undefined;
    if (owner) return owner;
  }
  const defaultId = String(MM?.opts.wordId || '');
  if (node.id === MM?.tree.id && defaultId) {
    const defaultWord = S.words.get(defaultId);
    if (defaultWord) return defaultWord;
  }
  const descendant = mmFirstReferencedWord(node);
  if (descendant) return descendant;
  return defaultId ? S.words.get(defaultId) : undefined;
}

function mmTeachingKey(node: MindMapNode): string {
  if (!MM) return node.id || node.t;
  const source = String(MM.opts.deckId || MM.opts.cacheKey || MM.opts.title || MM.tree.t);
  return `${source}:${node.ref || node.id || node.t}`;
}

function mmTeachingContent(node: MindMapNode): {
  title: string;
  context: string;
  summary: string;
  examples: string[];
  pitfalls: string[];
  word: WordItem | undefined;
} {
  if (!MM) {
    return { title: node.t, context: '', summary: node.t, examples: [], pitfalls: [], word: undefined };
  }

  const path = mmNodePath(MM.tree, node.id || '') || [MM.tree, node];
  const word = mmResolveWord(node, path);
  const examples = word
    ? [
        ...(word.uses || []).map(use =>
          [use.when, use.example, use.example_vi].filter(Boolean).join(' — '),
        ),
        ...(word.grammar || []).map(use =>
          [use.pattern, use.example, use.vi].filter(Boolean).join(' — '),
        ),
        ...(word.examples || []).map(example =>
          [example.en, example.vi].filter(Boolean).join(' — '),
        ),
        word.example
          ? [word.example, word.example_vi].filter(Boolean).join(' — ')
          : '',
      ].filter(Boolean)
    : (node.c || []).slice(0, 8).map(child => child.t);
  const pitfalls = word
    ? [
        ...(word.mistakes || []).map(mistake =>
          `${mistake.wrong} → ${mistake.right}${mistake.why ? ` (${mistake.why})` : ''}`,
        ),
        ...(word.contrast || []).map(item => `So với ${item.vs}: ${item.diff}`),
        word.memory?.sound ? `Liên tưởng âm thanh: ${word.memory.sound}` : '',
        word.memory?.story ? `Mẹo nhớ: ${word.memory.story}` : '',
        word.memory?.roots ? `Gốc từ: ${word.memory.roots}` : '',
        word.memory?.confuse || '',
      ].filter(Boolean)
    : path.slice(0, -1).map(parent => `Chủ điểm: ${parent.t}`);
  const summary = word
    ? word.core || word.vi || word.meaning || word.note || word.explain || node.t
    : [node.t, ...(node.c || []).slice(0, 5).map(child => child.t)].join(' · ');

  return {
    title: word ? `${word.word}${word.vi ? ` — ${word.vi}` : ''}` : node.t,
    context: path.map(item => item.t).join(' → '),
    summary,
    examples: [...new Set(examples)].slice(0, 8),
    pitfalls: [...new Set(pitfalls)].slice(0, 8),
    word,
  };
}

function mmNotebookMarkup(root: MindMapNode): string {
  const branches = root.c || [];
  const cards = branches.length
    ? branches.slice(0, 24).map(branch => {
        const details = (branch.c || []).slice(0, 8);
        const remaining = (branch.c || []).length - details.length;
        return `<article class="mm-note-card">
          <button type="button" class="mm-note-node main" data-note-id="${esc(branch.id || '')}">${esc(branch.t)}</button>
          ${details.length ? `<div class="mm-note-items">${details
            .map(child => `<button type="button" class="mm-note-node" data-note-id="${esc(child.id || '')}">${esc(child.t)}</button>`)
            .join('')}</div>` : ''}
          ${remaining > 0 ? `<span class="mm-note-more">+${remaining} ý khác trong nhánh</span>` : ''}
        </article>`;
      }).join('')
    : `<article class="mm-note-card"><button type="button" class="mm-note-node main" data-note-id="${esc(root.id || '')}">${esc(root.t)}</button></article>`;
  const more = branches.length > 24
    ? `<p class="small muted">Còn ${branches.length - 24} nhánh khác. Dùng sơ đồ nhánh gọn để mở khi cần.</p>`
    : '';
  return `<div class="mm-notebook-page">
    <header class="mm-notebook-heading"><span>📓 SỔ TAY AI GIẢNG BÀI</span><h2>${esc(root.t)}</h2><p>Chọn một ý để xem giải thích, ví dụ và mẹo nhớ.</p></header>
    <div class="mm-note-grid">${cards}</div>${more}
  </div>`;
}

function mmNotebookClick(event: Event): void {
  if (!MM) return;
  const button = (event.target as Element).closest<HTMLElement>('[data-note-id]');
  if (button?.dataset.noteId) mmNodeClick(button.dataset.noteId);
}

function mmRenderTeaching(): void {
  if (!MM) return;
  const panel = MM.el.querySelector<HTMLElement>('.mm-teach-drawer');
  if (!panel) return;
  if (!MM.teachingNodeId) {
    panel.hidden = true;
    panel.innerHTML = '';
    return;
  }

  const found = mmFind(MM.tree, MM.teachingNodeId);
  if (!found) {
    panel.hidden = true;
    panel.innerHTML = '';
    return;
  }

  const node = found.node;
  const content = mmTeachingContent(node);
  const key = mmTeachingKey(node);
  const cached = mmExplanationCache.get(key);
  const available = aiOn();
  const chatMessages = MM.chatMessages.get(key) || [];
  const displayMessages: AiChatBubble[] = chatMessages.length
    ? chatMessages
    : [{
        role: 'assistant',
        content: `Mình là Gia sư AI. Hãy hỏi tiếp về “${content.title}”.`,
      }];
  const chatBusy = Boolean(MM.chatBusyKey);
  const savedTarget = MM.aiSaveTargetDeckId === AI_INBOX_DECK_ID ||
    deckById(MM.aiSaveTargetDeckId)
    ? MM.aiSaveTargetDeckId
    : AI_INBOX_DECK_ID;
  MM.aiSaveTargetDeckId = savedTarget;
  const savedTerm = MM.aiSaveTerms.has(key)
    ? MM.aiSaveTerms.get(key) || ''
    : guessAiSaveTerm(
        [...chatMessages].reverse().find(message => message.role === 'user')?.content || '',
        content.word && isLexical(content.word) ? content.word.word : '',
      );
  const aiDeckOptions = aiTargetDeckGroups()
    .map(
      group =>
        `<optgroup label="${esc(group.label)}">${group.decks
          .map(
            deck =>
              `<option value="${esc(deck.id)}" ${deck.id === savedTarget ? 'selected' : ''}>${esc(deck.icon || '📘')} ${esc(deck.name)}</option>`,
          )
          .join('')}</optgroup>`,
    )
    .join('');
  const quickQuestions = [
    'Giải thích bằng ví dụ đời thường',
    `Đặt 3 câu giao tiếp với “${content.word?.word || node.t}”`,
    'Có gì dễ nhầm?',
  ];
  panel.hidden = false;
  panel.classList.toggle('is-collapsed', MM.teachingCollapsed);
  panel.innerHTML = `<div class="mm-teach-head">
      <div><span class="small muted">GIA SƯ SỔ TAY</span><h2>${esc(content.title)}</h2></div>
      <div class="mm-teach-head-actions">
        <button type="button" class="btn sm" data-teach="listen">🔊 Nghe</button>
        <button type="button" class="btn sm" data-teach="${content.word ? 'open' : 'preview'}">🃏 Xem thẻ Flashcard</button>
        <button type="button" class="btn sm" data-teach="collapse" aria-expanded="${!MM.teachingCollapsed}">◧ Thu gọn</button>
        <button type="button" class="icon-btn" data-teach="close" aria-label="Đóng phần giảng">✕</button>
      </div>
    </div>
    <div class="mm-teach-mini">
      <b>✨ Gia sư AI</b>
      <span aria-hidden="true">·</span>
      <button type="button" class="btn sm primary" data-teach="expand" aria-expanded="false">Mở rộng</button>
    </div>
    <div class="mm-teach-resize mm-teach-resize-x" data-resize-axis="x" role="separator" aria-label="Kéo để đổi chiều rộng panel"></div>
    <div class="mm-teach-resize mm-teach-resize-y" data-resize-axis="y" role="separator" aria-label="Kéo để đổi chiều cao panel"></div>
    <div class="mm-teach-content">
      ${cached ? `<section class="mm-teach-ai"><b>✨ AI giảng dễ hiểu</b><div class="mm-teach-ai-output">${renderRichAiHtml(cached)}</div></section>` : ''}
      <section class="mm-teach-block"><b>1. Hiểu bản chất trong một câu</b><p>${esc(content.summary)}</p></section>
      <section class="mm-teach-block"><b>2. Cách dùng & ví dụ thực tế</b>${content.examples.length
        ? `<ul>${content.examples.map(example => `<li>${esc(example)}</li>`).join('')}</ul>`
        : `<p>${esc((node.c || []).map(child => child.t).slice(0, 5).join(' · ') || content.context)}</p>`}</section>
      <section class="mm-teach-block"><b>3. Mẹo phân biệt / bẫy hay gặp</b>${content.pitfalls.length
        ? `<ul>${content.pitfalls.map(item => `<li>${esc(item)}</li>`).join('')}</ul>`
        : `<p>${esc(content.context ? `Hãy đối chiếu ý này với chủ điểm “${pathParentLabel(MM.tree, node.id || '')}” và ví dụ trước khi áp dụng.` : 'Đọc kỹ ngữ cảnh và đối chiếu với ví dụ trên thẻ.')}</p>`}</section>
      ${MM.teachingBusyKey === key ? '<p class="mm-teach-status" role="status"><span class="spin"></span> AI đang soạn lời giảng…</p>' : ''}
      ${MM.teachingError ? `<p class="mm-teach-error" role="alert">${esc(MM.teachingError)}</p>` : ''}
      ${!available ? '<p class="mm-teach-status">Đang dùng ghi chú sẵn có trên thẻ. Bật AI trong Cài đặt để tạo lời giảng riêng.</p>' : ''}
      <button type="button" class="btn sm primary" data-teach="ai" ${available && MM.teachingBusyKey !== key ? '' : 'disabled'}>✨ AI giảng dễ hiểu</button>
      <section class="mm-chat-history">
        <div class="mm-chat-title"><b>💬 Hỏi tiếp Gia sư AI</b><span>Lịch sử được giữ theo nhánh đang chọn</span></div>
        <div class="mm-chat-thread" data-chat-thread aria-live="polite">${renderAiChatBubbles(displayMessages)}</div>
      </section>
      ${MM.aiSaveNotice ? `<div class="mm-chat-save-notice" role="status"><span>${esc(MM.aiSaveNotice.message)}</span><button type="button" class="btn sm" data-teach="open-saved-deck">Xem bộ này →</button></div>` : ''}
    </div>
    <div class="mm-teach-footer">
      <div class="mm-chat-prompts">${quickQuestions.map(question => `<button type="button" class="chip" data-chat-prompt="${esc(question)}" ${chatBusy ? 'disabled' : ''}>${esc(question)}</button>`).join('')}</div>
      <form class="mm-chat-compose" data-chat-form>
        <input type="text" data-chat-input aria-label="Câu hỏi cho Gia sư AI" placeholder="Hỏi về chủ điểm này…" autocomplete="off" ${chatBusy ? 'disabled' : ''}>
        <button type="submit" class="btn sm primary" ${chatBusy ? 'disabled' : ''}>Gửi ✨</button>
      </form>
      <form class="mm-chat-save" data-ai-save-form>
        <label for="mm-ai-save-target">Lưu vào:</label>
        <select id="mm-ai-save-target" data-ai-save-target aria-label="Chọn bộ lưu từ từ Gia sư AI">${aiDeckOptions}</select>
        <input type="text" data-ai-save-term value="${esc(savedTerm)}" maxlength="80" placeholder="Từ/cụm từ cần lưu…" aria-label="Từ hoặc cụm từ cần lưu">
        <button type="submit" class="btn sm">＋ Lưu</button>
      </form>
    </div>`;
  if (chatMessages.length) {
    const scrollContent = panel.querySelector<HTMLElement>('.mm-teach-content');
    if (scrollContent) scrollContent.scrollTop = scrollContent.scrollHeight;
  }
}

function pathParentLabel(root: MindMapNode, id: string): string {
  const path = mmNodePath(root, id);
  return path && path.length > 1 ? path[path.length - 2].t : root.t;
}

function guessAiSaveTerm(question: string, fallback: string): string {
  const quoted = question.match(/[“"']([^”"'\n]{1,80})[”"']/);
  if (quoted?.[1]) return quoted[1].trim();
  const explicit = question.match(/(?:từ|cụm từ|word|phrase)\s+([a-z][a-z' -]{0,50})/i);
  const candidate = explicit?.[1]?.replace(/[?.!,;:]+$/, '').trim();
  if (candidate && !/^(này|đó|kia|this|that|it)\b/i.test(candidate)) {
    return candidate;
  }
  return fallback;
}

function mmAiSaveTargetChange(event: Event): void {
  const select = (event.target as Element).closest<HTMLSelectElement>('[data-ai-save-target]');
  if (!MM || !select) return;
  const deckId = select.value;
  if (deckId !== AI_INBOX_DECK_ID && !deckById(deckId)) return;
  MM.aiSaveTargetDeckId = deckId;
  MM.aiSaveNotice = null;
  setLastAiTargetDeck(deckId);
}

function mmAiSaveTermInput(event: Event): void {
  const input = (event.target as Element).closest<HTMLInputElement>('[data-ai-save-term]');
  if (!MM || !input || !MM.teachingNodeId) return;
  const node = mmFind(MM.tree, MM.teachingNodeId)?.node;
  if (!node) return;
  MM.aiSaveTerms.set(mmTeachingKey(node), input.value);
}

function mmAiSaveSubmit(event: Event): void {
  const form = (event.target as Element).closest<HTMLFormElement>('[data-ai-save-form]');
  if (!form) return;
  event.preventDefault();
  const term = form.querySelector<HTMLInputElement>('[data-ai-save-term]')?.value.trim() || '';
  if (!term) {
    toast('Nhập từ hoặc cụm từ cần lưu trước nhé.', 'err');
    return;
  }
  if (MM?.teachingNodeId) {
    const node = mmFind(MM.tree, MM.teachingNodeId)?.node;
    if (node) {
      MM.aiSaveTerms.set(mmTeachingKey(node), term);
      mmSaveChatWord(node, term);
    }
  }
}

function mmSaveChatWord(node: MindMapNode, term: string): void {
  if (!MM) return;
  const mapState = MM;
  const content = mmTeachingContent(node);
  const key = mmTeachingKey(node);
  const messages = mapState.chatMessages.get(key) || [];
  const latestAnswer = [...messages]
    .reverse()
    .find(
      message =>
        message.role === 'assistant' &&
        !message.pending &&
        !message.error &&
        message.content,
    )
    ?.content || '';
  const noteText = latestAnswer || content.summary;
  let word = findByWord(term);
  let created = false;

  if (word) {
    const savedNote = `Gia sư AI (${content.title}):\n${noteText}`;
    if (!word.note?.includes(savedNote)) {
      word.note = [word.note, savedNote].filter(Boolean).join('\n\n');
    }
    if (!word.core) word.core = content.summary;
    if (!word.context) word.context = content.context;
    if (!deckById(word.deck)) {
      const restored =
        mapState.aiSaveTargetDeckId === AI_INBOX_DECK_ID ||
        !deckById(mapState.aiSaveTargetDeckId)
          ? ensureAiInboxDeck()
          : deckById(mapState.aiSaveTargetDeckId)!;
      word.deck = restored.id;
      mapState.aiSaveTargetDeckId = restored.id;
      setLastAiTargetDeck(restored.id);
    }
    persistWord(word);
  } else {
    const selectedDeck =
      mapState.aiSaveTargetDeckId === AI_INBOX_DECK_ID
        ? ensureAiInboxDeck()
        : deckById(mapState.aiSaveTargetDeckId) || ensureAiInboxDeck();
    mapState.aiSaveTargetDeckId = selectedDeck.id;
    setLastAiTargetDeck(selectedDeck.id);
    const sourceWord =
      content.word &&
      isLexical(content.word) &&
      norm(content.word.word) === norm(term)
        ? content.word
        : undefined;
    word = makeWord(
      {
        type: /\s/.test(term) ? 'phrase' : 'word',
        word: term,
        vi: sourceWord?.vi || '',
        core: sourceWord?.core || content.summary,
        note: `Gia sư AI (${content.title}):\n${noteText}`,
        context: content.context,
        example: sourceWord?.example || '',
        example_vi: sourceWord?.example_vi || '',
      },
      selectedDeck.id,
    );
    persistWord(word);
    created = true;
  }

  const savedDeck = deckById(word.deck);
  const folder = savedDeck ? folderById(savedDeck.folder) : undefined;
  const location = [
    folder ? `${folder.icon || '📁'} ${folder.name} → ` : '',
    `${savedDeck?.icon || '📘'} ${savedDeck?.name || word.deck}`,
  ].join('');
  mapState.aiSaveNotice = {
    message: created
      ? `✅ Đã lưu “${word.word}” vào ${location}.`
      : `✅ Đã cập nhật “${word.word}”; thẻ đang nằm ở ${location}.`,
    deckId: word.deck,
  };
  toast(mapState.aiSaveNotice.message, 'ok');
  if (MM === mapState && mapState.teachingNodeId) mmRenderTeaching();
}

function mmResizePointerDown(event: Event): void {
  if (!MM || MM.teachingCollapsed) return;
  const pointer = event as PointerEvent;
  const handle = (event.target as Element).closest<HTMLElement>('[data-resize-axis]');
  if (!handle || !pointer.isPrimary) return;
  const panel = MM.el.querySelector<HTMLElement>('.mm-teach-drawer');
  if (!panel) return;
  const axis = handle.dataset.resizeAxis;
  if (axis !== 'x' && axis !== 'y') return;

  event.preventDefault();
  MM.resizePointerId = pointer.pointerId;
  MM.resizeAxis = axis;
  MM.resizeStartCoord = axis === 'x' ? pointer.clientX : pointer.clientY;
  const rect = panel.getBoundingClientRect();
  MM.resizeStartSize = axis === 'x' ? rect.width : rect.height;
  MM.resizePendingSize = MM.resizeStartSize;
  panel.classList.add('is-resizing');
  handle.setPointerCapture(pointer.pointerId);
}

function mmResizePointerMove(event: Event): void {
  if (!MM || MM.resizePointerId !== (event as PointerEvent).pointerId || !MM.resizeAxis) return;
  const pointer = event as PointerEvent;
  event.preventDefault();
  const axis = MM.resizeAxis;
  const coord = axis === 'x' ? pointer.clientX : pointer.clientY;
  const delta = MM.resizeStartCoord - coord;
  const min = axis === 'x' ? 280 : window.innerHeight * 0.28;
  const max = axis === 'x' ? window.innerWidth * 0.45 : window.innerHeight * 0.85;
  MM.resizePendingSize = clamp(MM.resizeStartSize + delta, min, max);
  if (!MM.resizeFrame) {
    MM.resizeFrame = requestAnimationFrame(() => {
      if (!MM || !MM.resizeAxis || MM.resizePendingSize == null) return;
      const panel = MM.el.querySelector<HTMLElement>('.mm-teach-drawer');
      if (panel) {
        panel.style[MM.resizeAxis === 'x' ? 'width' : 'height'] =
          `${MM.resizePendingSize}px`;
      }
      MM.resizeFrame = 0;
    });
  }
}

function mmResizePointerEnd(event: Event): void {
  if (!MM || MM.resizePointerId !== (event as PointerEvent).pointerId) return;
  const mapState = MM;
  const panel = mapState.el.querySelector<HTMLElement>('.mm-teach-drawer');
  if (mapState.resizeFrame) cancelAnimationFrame(mapState.resizeFrame);
  if (panel && mapState.resizeAxis && mapState.resizePendingSize != null) {
    panel.style[mapState.resizeAxis === 'x' ? 'width' : 'height'] =
      `${mapState.resizePendingSize}px`;
    panel.classList.remove('is-resizing');
  }
  mapState.resizeFrame = 0;
  mapState.resizePointerId = null;
  mapState.resizeAxis = null;
  mapState.resizePendingSize = null;
}

function mmLocalChatAnswer(content: ReturnType<typeof mmTeachingContent>): string {
  const examples = content.examples.slice(0, 3);
  const tips = content.pitfalls.slice(0, 3);
  return [
    'Mình chưa được bật AI nên đang trả lời dựa trên ghi chú có sẵn trong thẻ:',
    `Bản chất: ${content.summary}`,
    examples.length ? `Ví dụ/cách dùng:\n${examples.map(item => `- ${item}`).join('\n')}` : '',
    tips.length ? `Mẹo cần nhớ:\n${tips.map(item => `- ${item}`).join('\n')}` : '',
    'Bạn có thể tiếp tục hỏi; bật API key trong Cài đặt để Gia sư AI trả lời tự do theo câu hỏi.',
  ].filter(Boolean).join('\n\n');
}

async function mmSendNodeChat(questionText: string): Promise<void> {
  if (!MM || !MM.teachingNodeId || MM.chatBusyKey) return;
  const mapState = MM;
  const question = questionText.trim();
  if (!question) return;
  const node = mmFind(mapState.tree, mapState.teachingNodeId!)?.node;
  if (!node) return;

  const content = mmTeachingContent(node);
  const key = mmTeachingKey(node);
  if (!mapState.aiSaveTerms.has(key)) {
    const fallbackTerm =
      content.word && isLexical(content.word) ? content.word.word : '';
    mapState.aiSaveTerms.set(key, guessAiSaveTerm(question, fallbackTerm));
  }
  const history = mapState.chatMessages.get(key) || [];
  const priorTurns: AIChatTurn[] = history
    .filter(message => !message.pending)
    .map(({ role, content: text }) => ({ role, content: text }));
  const nextMessages: AiChatBubble[] = [
    ...history,
    { role: 'user', content: question },
    { role: 'assistant', content: '', pending: true },
  ];
  mapState.chatMessages.set(key, nextMessages);
  mapState.chatBusyKey = key;
  mmRenderTeaching();

  try {
    const answer = aiOn()
      ? await aiChatNode({
          title: content.title,
          context: content.context,
          summary: content.summary,
          examples: content.examples,
          pitfalls: content.pitfalls,
          history: priorTurns,
          question,
        })
      : mmLocalChatAnswer(content);
    const messages = mapState.chatMessages.get(key) || nextMessages;
    messages[messages.length - 1] = { role: 'assistant', content: answer };
    mapState.chatMessages.set(key, messages);
  } catch (error: unknown) {
    const messages = mapState.chatMessages.get(key) || nextMessages;
    const message = error instanceof Error ? error.message : 'Chưa gửi được câu hỏi. Hãy thử lại.';
    messages[messages.length - 1] = {
      role: 'assistant',
      content: `Chưa gửi được câu hỏi: ${message}`,
      error: true,
    };
    mapState.chatMessages.set(key, messages);
  } finally {
    if (MM === mapState && mapState.chatBusyKey === key) mapState.chatBusyKey = null;
    if (MM === mapState && mapState.teachingNodeId) {
      const selected = mmFind(mapState.tree, mapState.teachingNodeId)?.node;
      if (selected && mmTeachingKey(selected) === key) mmRenderTeaching();
    }
  }
}

function mmChatSubmit(event: Event): void {
  const form = (event.target as Element).closest<HTMLFormElement>('[data-chat-form]');
  if (!form) return;
  event.preventDefault();
  const input = form.querySelector<HTMLInputElement>('[data-chat-input]');
  const question = input?.value.trim() || '';
  if (!question) return;
  if (input) input.value = '';
  void mmSendNodeChat(question);
}

function mmChatKeydown(event: Event): void {
  const keyboard = event as KeyboardEvent;
  const input = event.target as HTMLElement;
  if (
    keyboard.key !== 'Enter' ||
    keyboard.shiftKey ||
    !input.matches('input[data-chat-input]')
  ) {
    return;
  }
  event.preventDefault();
  input.closest('form')?.requestSubmit();
}

async function mmTeachTool(event: Event): Promise<void> {
  if (!MM) return;
  const target = event.target as Element;
  const prompt = target.closest<HTMLElement>('[data-chat-prompt]');
  if (prompt?.dataset.chatPrompt) {
    void mmSendNodeChat(prompt.dataset.chatPrompt);
    return;
  }
  const button = target.closest<HTMLButtonElement>('[data-teach]');
  const action = button?.dataset.teach;
  const node = MM.teachingNodeId ? mmFind(MM.tree, MM.teachingNodeId)?.node : undefined;
  if (!action || !node) return;

  if (action === 'close') {
    MM.teachingNodeId = null;
    MM.teachingCollapsed = false;
    mmRenderTeaching();
    return;
  }
  if (action === 'collapse' || action === 'expand') {
    MM.teachingCollapsed = action === 'collapse';
    mmRenderTeaching();
    return;
  }
  if (action === 'open-saved-deck' && MM.aiSaveNotice) {
    const deck = deckById(MM.aiSaveNotice.deckId);
    if (!deck) {
      toast('Bộ từ vừa lưu hiện không còn tồn tại.', 'err');
      return;
    }
    DK.open = deck.id;
    DK.folder = deck.folder || null;
    closeMindMap();
    if (S.route === 'decks') render();
    else location.hash = 'decks';
    return;
  }
  const content = mmTeachingContent(node);
  if (action === 'listen') {
    void Speech.speak(content.word?.word || node.t);
    return;
  }
  if (action === 'open' && content.word) {
    const wordId = content.word.id;
    closeMindMap();
    openWord(wordId);
    return;
  }
  if (action === 'preview' && !content.word) {
    const preview = openModal(`<div class="modal-head">
        <div><span class="small muted">FLASHCARD XEM TRƯỚC</span><h3>${esc(content.title)}</h3></div>
        <button type="button" class="icon-btn" data-preview-close aria-label="Đóng">✕</button>
      </div>
      <article class="mm-preview-card">
        <section><span>MẶT TRƯỚC</span><h2>${esc(node.t)}</h2><p>${esc(content.context)}</p></section>
        <section><span>MẶT SAU</span><p>${esc(content.summary)}</p>
          ${content.examples.length ? `<b>Ví dụ & cách dùng</b><ul>${content.examples.slice(0, 5).map(example => `<li>${esc(example)}</li>`).join('')}</ul>` : ''}
          ${content.pitfalls.length ? `<b>Mẹo / lỗi hay gặp</b><ul>${content.pitfalls.slice(0, 5).map(item => `<li>${esc(item)}</li>`).join('')}</ul>` : ''}
        </section>
      </article>`, { cls: 'sm' });
    preview.addEventListener('click', previewEvent => {
      if ((previewEvent.target as Element).closest('[data-preview-close]')) closeModal();
    });
    return;
  }
  if (action !== 'ai' || !aiOn()) return;

  const key = mmTeachingKey(node);
  const cached = mmExplanationCache.get(key);
  if (cached) {
    mmRenderTeaching();
    return;
  }

  MM.teachingBusyKey = key;
  MM.teachingError = '';
  mmRenderTeaching();
  let request = mmExplanationPending.get(key);
  if (!request) {
    request = aiExplainNode({
      title: content.title,
      context: content.context,
      summary: content.summary,
      examples: content.examples,
      pitfalls: content.pitfalls,
    });
    mmExplanationPending.set(key, request);
  }

  try {
    const explanation = await request;
    mmExplanationCache.set(key, explanation);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Không thể tạo lời giảng lúc này.';
    if (MM?.teachingNodeId === node.id) MM.teachingError = message;
  } finally {
    if (mmExplanationPending.get(key) === request) mmExplanationPending.delete(key);
    if (MM) {
      if (MM.teachingBusyKey === key) MM.teachingBusyKey = null;
      if (MM.teachingNodeId === node.id) mmRenderTeaching();
    }
  }
}

function mmRender(): void {
  if (!MM) return;
  const notebook = MM.el.querySelector<HTMLElement>('.mm-notebook')!;
  MM.svg.toggleAttribute('hidden', MM.viewMode !== 'branch');
  notebook.hidden = MM.viewMode !== 'notebook';
  if (MM.viewMode === 'notebook') {
    notebook.innerHTML = mmNotebookMarkup(MM.tree);
    MM.el.querySelector<HTMLElement>('.mm-hint')!.textContent =
      'Dạng sổ tay: chọn một ý để mở ngăn giảng bài bên cạnh.';
    mmRenderTeaching();
    return;
  }
  mmLayout();
  const links: string[] = [];
  const nodes: string[] = [];
  const walk = (n: MindMapNode, parent: MindMapNode | null) => {
    if (parent) {
      const x1 = (parent._x || 0) + ((parent._dir || n._dir || 1) * (parent._w || 0)) / 2;
      const y1 = parent._y || 0;
      const x2 = (n._x || 0) - ((n._dir || 1) * (n._w || 0)) / 2;
      const y2 = n._y || 0;
      const mx = (x1 + x2) / 2;
      links.push(
        `<path d="M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}" stroke="${n._color}" stroke-width="${n._d === 1 ? 3 : 2}" fill="none" opacity="${n._d === 1 ? 0.9 : 0.6}"/>`,
      );
    }
    const d = n._d || 0;
    const nw = n._w || 0;
    const nh = n._h || 0;
    const nx = n._x || 0;
    const ny = n._y || 0;
    const x = nx - nw / 2;
    const y = ny - nh / 2;
    const fill = d === 0 ? 'var(--accent)' : d === 1 ? n._color : 'var(--surface-2)';
    const tcol = d === 0 ? 'var(--accent-ink)' : d === 1 ? '#0b141b' : 'var(--text)';
    const sel = MM!.sel === n.id;
    const kids = (n.c || []).length;
    const toggleX = nx + (d === 0 ? 0 : n._dir || 1) * (nw / 2 + 11);
    nodes.push(`<g class="mm-node ${n.ref ? 'ref' : ''} ${n._hidden ? 'hid' : ''}" data-id="${n.id}">
      <rect x="${x}" y="${y}" width="${nw}" height="${nh}" rx="${d === 0 ? 16 : 11}" fill="${fill}" stroke="${sel ? '#fff' : d >= 2 ? n._color : 'none'}" stroke-width="${sel ? 3 : 1.5}" ${n._hidden ? 'stroke-dasharray="5 4"' : ''}/>
      ${(n._lines || []).map((l, i) => `<text x="${nx}" y="${y + (d === 0 ? 13 : 8) + (n._lh || 19) * (i + 0.78)}" text-anchor="middle" style="font:${n._font};fill:${tcol}">${esc(l)}</text>`).join('')}
      ${n.ref && !n._hidden ? `<circle cx="${x + nw - 4}" cy="${y + 4}" r="5" fill="${n._color}"/>` : ''}
      ${kids && d > 0 ? `<g class="mm-tg" data-tg="${n.id}"><circle cx="${toggleX}" cy="${ny}" r="10" fill="var(--bg)" stroke="${n._color}" stroke-width="2"/><text x="${toggleX}" y="${ny + 4}" text-anchor="middle" style="font:700 11px sans-serif;fill:var(--text)">${n.collapsed ? kids : '−'}</text></g>` : ''}
    </g>`);
    if (!n.collapsed) (n.c || []).forEach(k => walk(k, n));
  };
  walk(MM.tree, null);
  MM.world.innerHTML = links.join('') + nodes.join('');
  mmApplyView();
  const hint = MM.el.querySelector('.mm-hint')!;
  if (MM.recall) {
    const total = mmCount(MM.tree, MM.hideDepth);
    const seen = MM.shown.size;
    hint.innerHTML = `<b>Che & nhớ lại:</b> trước khi bấm vào ô “?”, hãy tự nói ra nội dung của nó. Đã mở <b>${seen}/${total}</b>.`;
  } else {
    hint.innerHTML = MM.edit
      ? 'Chế độ sửa: bấm một ô để chọn, rồi dùng thanh công cụ phía trên.'
      : 'Kéo để di chuyển, cuộn hoặc chụm hai ngón để phóng to. Ô có chấm màu là thẻ, bấm để mở. Bấm vòng tròn để thu gọn nhánh.';
  }
  mmRenderTeaching();
}

function mmApplyView(): void {
  if (!MM || mmViewFrame) return;
  mmViewFrame = requestAnimationFrame(() => {
    mmViewFrame = 0;
    if (!MM) return;
    MM.world.style.transformOrigin = '0 0';
    MM.world.style.transformBox = 'view-box';
    MM.world.style.transform = `translate3d(${MM.v.x}px, ${MM.v.y}px, 0) scale(${MM.v.k})`;
  });
}

function mmFit(): void {
  if (!MM) return;
  const r = MM.svg.getBoundingClientRect();
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  const walk = (n: MindMapNode) => {
    minX = Math.min(minX, (n._x || 0) - (n._w || 0) / 2 - 14);
    maxX = Math.max(maxX, (n._x || 0) + (n._w || 0) / 2 + 14);
    minY = Math.min(minY, (n._y || 0) - (n._h || 0) / 2);
    maxY = Math.max(maxY, (n._y || 0) + (n._h || 0) / 2);
    if (!n.collapsed) (n.c || []).forEach(walk);
  };
  walk(MM.tree);
  const k = clamp(Math.min((r.width - 40) / Math.max(1, maxX - minX), (r.height - 40) / Math.max(1, maxY - minY)), 0.25, 1.4);
  MM.v = { k, x: r.width / 2 - (k * (minX + maxX)) / 2, y: r.height / 2 - (k * (minY + maxY)) / 2 };
  mmApplyView();
}

function mmZoom(f: number, cx?: number, cy?: number): void {
  if (!MM) return;
  const r = MM.svg.getBoundingClientRect();
  cx = cx ?? r.width / 2;
  cy = cy ?? r.height / 2;
  const k = clamp(MM.v.k * f, 0.2, 3);
  const s = k / MM.v.k;
  MM.v = { k, x: cx - (cx - MM.v.x) * s, y: cy - (cy - MM.v.y) * s };
  mmApplyView();
}

function mmBindPan(): void {
  if (!MM) return;
  const svg = MM.svg;
  const pts = new Map<number, { x: number; y: number }>();
  let moved = false;
  let start: { x: number; y: number; vx: number; vy: number } | null = null;
  let pinch: { d: number; k: number } | null = null;

  svg.addEventListener(
    'wheel',
    e => {
      e.preventDefault();
      const r = svg.getBoundingClientRect();
      mmZoom(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX - r.left, e.clientY - r.top);
    },
    { passive: false },
  );
  svg.addEventListener('pointerdown', e => {
    e.preventDefault();
    svg.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved = false;
    start = { x: e.clientX, y: e.clientY, vx: MM!.v.x, vy: MM!.v.y };
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: MM!.v.k };
    }
  });
  svg.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId) || !start || !MM) return;
    e.preventDefault();
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && pinch) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const r = svg.getBoundingClientRect();
      mmZoom((pinch.k * d) / pinch.d / MM.v.k, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
      moved = true;
      return;
    }
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
    if (moved) {
      MM.v.x = start.vx + dx;
      MM.v.y = start.vy + dy;
      mmApplyView();
    }
  });
  const up = (e: PointerEvent) => {
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = null;
    if (moved || pts.size || !MM) return;
    const t = document.elementFromPoint(e.clientX, e.clientY);
    const tg = t && t.closest<HTMLElement>('[data-tg]');
    if (tg) {
      const f = mmFind(MM.tree, tg.dataset.tg!);
      if (f) {
        f.node.collapsed = !f.node.collapsed;
        mmRender();
      }
      return;
    }
    const g = t && t.closest<HTMLElement>('.mm-node');
    if (!g) {
      if (MM.edit) {
        MM.sel = null;
        mmEditBar();
        mmRender();
      }
      return;
    }
    mmNodeClick(g.dataset.id!);
  };
  svg.addEventListener('pointerup', up);
  svg.addEventListener('pointercancel', e => {
    pts.delete(e.pointerId);
    pinch = null;
  });
}

function mmNodeClick(id: string): void {
  if (!MM) return;
  const f = mmFind(MM.tree, id);
  if (!f) return;
  const n = f.node;
  if (MM.edit) {
    MM.sel = id;
    mmEditBar();
    mmRender();
    return;
  }
  if (MM.recall && n._hidden) {
    MM.shown.add(id);
    mmRender();
    if (MM.shown.size >= mmCount(MM.tree, MM.hideDepth)) {
      Sfx.play('win');
      toast('Bạn đã tự dựng lại toàn bộ sơ đồ. +3 $', 'coin');
      addCoins(3);
      addLog('g', 1);
    }
    return;
  }
  MM.teachingNodeId = id;
  MM.teachingError = '';
  mmRenderTeaching();
  if (!MM.teachingCollapsed) {
    requestAnimationFrame(() => {
      MM?.el.querySelector<HTMLInputElement>('[data-chat-input]')?.focus();
    });
  }
}

function mmTool(e: Event): void {
  if (!MM) return;
  const b = (e.target as Element).closest<HTMLButtonElement>('[data-m]');
  if (!b) return;
  const m = b.dataset.m;
  if (m === 'close') return closeMindMap();
  if (m === 'view-branch' || m === 'view-notebook') {
    MM.viewMode = m === 'view-branch' ? 'branch' : 'notebook';
    MM.el.querySelectorAll<HTMLButtonElement>('[data-m^="view-"]').forEach(button => {
      const active = button.dataset.m === m;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    mmRender();
    if (MM.viewMode === 'branch') mmFit();
    return;
  }
  if (m === 'zin') return mmZoom(1.2);
  if (m === 'zout') return mmZoom(1 / 1.2);
  if (m === 'fit') return mmFit();
  if (m === 'expand' || m === 'collapse') {
    const walk = (n: MindMapNode, d: number) => {
      if (d >= 1) n.collapsed = m === 'collapse' && (n.c || []).length > 0;
      (n.c || []).forEach(k => walk(k, d + 1));
    };
    walk(MM.tree, 0);
    mmRender();
    mmFit();
    return;
  }
  if (m === 'recall') {
    MM.recall = !MM.recall;
    MM.shown.clear();
    MM.edit = false;
    MM.sel = null;
    mmEditBar();
    if (MM.recall) {
      const walk = (n: MindMapNode) => {
        n.collapsed = false;
        (n.c || []).forEach(walk);
      };
      walk(MM.tree);
    }
    b.textContent = MM.recall ? '👁 Hiện tất cả' : '🙈 Che & nhớ lại';
    mmRender();
    mmFit();
    return;
  }
  if (m === 'edit') {
    MM.edit = !MM.edit;
    MM.recall = false;
    MM.sel = null;
    b.textContent = MM.edit ? '✓ Xong sửa' : '✎ Sửa';
    mmEditBar();
    mmRender();
    if (!MM.edit && MM.dirty && MM.opts.onSave) {
      MM.opts.onSave(mmClean(MM.tree));
      MM.dirty = false;
      toast('Đã lưu sơ đồ.', 'ok');
    }
    return;
  }
  if (MM.opts.onExtra) MM.opts.onExtra(m, b);
}

function mmEditBar(): void {
  if (!MM) return;
  const bar = MM.el.querySelector<HTMLElement>('.mm-edit')!;
  bar.hidden = !(MM.edit && MM.sel);
  if (bar.hidden || !MM.sel) return;
  const f = mmFind(MM.tree, MM.sel);
  if (!f) {
    bar.hidden = true;
    return;
  }
  const words = MM.opts.deckId ? wordsInDeck('d:' + MM.opts.deckId, true) : [];
  bar.innerHTML = `<b class="small" style="max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(f.node.t)}</b>
    <button class="btn sm" data-e="child">＋ Nhánh con</button>${f.parent ? '<button class="btn sm" data-e="sib">＋ Cùng cấp</button>' : ''}
    <button class="btn sm" data-e="ren">✎ Đổi chữ</button>
    ${words.length ? `<select class="btn sm" data-e="link" style="width:auto;max-width:200px" aria-label="Gắn với thẻ"><option value="">🔗 Gắn với thẻ…</option><option value="-">(Bỏ gắn)</option>${words.slice(0, 300).map(w => `<option value="${w.id}" ${f.node.ref === w.id ? 'selected' : ''}>${esc(w.word.slice(0, 50))}</option>`).join('')}</select>` : ''}
    ${f.parent ? '<button class="btn sm" data-e="up">↑</button><button class="btn sm" data-e="down">↓</button><button class="btn sm danger" data-e="del">🗑 Xoá</button>' : ''}`;
  bar.onclick = async ev => {
    if (!MM || !MM.sel) return;
    const a = (ev.target as Element).closest<HTMLElement>('[data-e]')?.dataset.e;
    if (!a || a === 'link') return;
    const g = mmFind(MM.tree, MM.sel);
    if (!g) return;
    const n = g.node;
    const p = g.parent;
    if (a === 'child' || a === 'sib') {
      const t = await promptBox('Nội dung nhánh mới', 'Ví dụ: Dấu hiệu: since, for');
      if (!t) return;
      const nn: MindMapNode = { id: rid('n'), t };
      if (a === 'child') {
        n.c = n.c || [];
        n.c.push(nn);
        n.collapsed = false;
      } else if (p) {
        p.c = p.c || [];
        p.c.splice(p.c.indexOf(n) + 1, 0, nn);
      }
      MM.sel = nn.id!;
    }
    if (a === 'ren') {
      const t = await promptBox('Sửa nội dung', '', n.t);
      if (!t) return;
      n.t = t;
    }
    if (a === 'del' && p?.c) {
      if (!(await confirmBox(`Xoá nhánh “${n.t}”${(n.c || []).length ? ' và các nhánh con' : ''}?`, 'Xoá'))) return;
      p.c.splice(p.c.indexOf(n), 1);
      if (!p.c.length) delete p.c;
      MM.sel = null;
    }
    if ((a === 'up' || a === 'down') && p?.c) {
      const i = p.c.indexOf(n);
      const j = a === 'up' ? i - 1 : i + 1;
      if (j >= 0 && j < p.c.length) [p.c[i], p.c[j]] = [p.c[j], p.c[i]];
    }
    MM.dirty = true;
    mmEditBar();
    mmRender();
  };
  const ls = bar.querySelector<HTMLSelectElement>('[data-e="link"]');
  if (ls) {
    ls.onchange = () => {
      if (!MM || !MM.sel) return;
      const g = mmFind(MM.tree, MM.sel);
      if (!g) return;
      if (ls.value === '-') delete g.node.ref;
      else if (ls.value) g.node.ref = ls.value;
      MM.dirty = true;
      mmRender();
    };
  }
}

const cut = (s: unknown, n = 70) => {
  const str = String(s || '');
  return str.length > n ? str.slice(0, n - 1) + '…' : str;
};

export function wordMap(w: WordItem): MindMapNode {
  const t = typeOf(w);
  if (t === 'grammar') {
    return {
      t: w.word,
      ref: w.id,
      c: [
        w.core ? { t: 'Bản chất', c: [{ t: cut(w.core, 120) }] } : null,
        (w.form || []).length ? { t: 'Công thức', c: w.form.map(f => ({ t: `${f.label}: ${f.formula}` })) } : null,
        (w.uses || []).length
          ? { t: 'Dùng khi nào', c: w.uses.map(u => ({ t: cut(u.when), c: u.example ? [{ t: cut(u.example) }] : undefined })) }
          : null,
        (w.signals || []).length ? { t: 'Dấu hiệu', c: w.signals.map(s => ({ t: s })) } : null,
        (w.contrast || []).length
          ? { t: 'Phân biệt', c: w.contrast.map(c => ({ t: 'vs ' + c.vs, c: [{ t: cut(c.diff, 100) }] })) }
          : null,
        (w.mistakes || []).length
          ? { t: 'Lỗi hay gặp', c: w.mistakes.map(m => ({ t: `✗ ${m.wrong}`, c: [{ t: `✓ ${m.right}` }] })) }
          : null,
      ].filter(Boolean) as MindMapNode[],
    };
  }
  if (t === 'gcard') {
    return {
      t: cut(w.word, 90),
      ref: w.id,
      c: [
        { t: 'Đáp án', c: [{ t: w.vi }] },
        w.explain ? { t: 'Vì sao', c: [{ t: cut(w.explain, 120) }] } : null,
        (w.examples || []).length ? { t: 'Ví dụ', c: w.examples.map(x => ({ t: cut(x.en) })) } : null,
      ].filter(Boolean) as MindMapNode[],
    };
  }
  const groups: Record<string, typeof w.collocations> = {};
  (w.collocations || []).forEach(c => {
    (groups[c.pat || 'Cụm hay gặp'] = groups[c.pat || 'Cụm hay gặp'] || []).push(c);
  });
  const m = w.memory || ({} as any);
  return {
    t: w.word,
    ref: w.id,
    c: [
      {
        t: 'Nghĩa',
        c: (w.senses || []).length
          ? w.senses.map(s => ({ t: s.vi, c: s.example ? [{ t: cut(s.example) }] : undefined }))
          : [{ t: w.vi || '…' }],
      },
      (w.collocations || []).length
        ? {
            t: 'Collocation',
            c: Object.entries(groups).map(([k, arr]) => ({ t: k, c: arr.map(c => ({ t: c.en + (c.vi ? ' – ' + c.vi : '') })) })),
          }
        : null,
      (w.family || []).length ? { t: 'Họ từ', c: w.family.map(f => ({ t: `${f.w} (${f.pos}) ${f.vi}` })) } : null,
      (w.synonyms || []).length || (w.antonyms || []).length
        ? {
            t: 'Đồng / trái nghĩa',
            c: [...(w.synonyms || []).map(s => ({ t: '= ' + s })), ...(w.antonyms || []).map(s => ({ t: '≠ ' + s }))],
          }
        : null,
      (w.grammar || []).length
        ? { t: 'Cách dùng', c: w.grammar.map(g => ({ t: g.pattern, c: g.vi ? [{ t: cut(g.vi) }] : undefined })) }
        : null,
      (w.mistakes || []).length
        ? { t: 'Người Việt hay sai', c: w.mistakes.map(x => ({ t: '✗ ' + x.wrong, c: [{ t: '✓ ' + x.right }] })) }
        : null,
      (w.related || []).length
        ? {
            t: 'Cùng chủ đề',
            c: w.related.map(r => {
              const f = findByWord(r);
              return f ? { t: r, ref: f.id } : { t: r };
            }),
          }
        : null,
      m.sound || m.story || w.mysentence
        ? {
            t: 'Mẹo nhớ',
            c: [
              m.sound ? { t: cut(m.sound, 100) } : null,
              m.story ? { t: cut(m.story, 100) } : null,
              w.mysentence ? { t: '✍️ ' + cut(w.mysentence, 100) } : null,
            ].filter(Boolean) as MindMapNode[],
          }
        : null,
    ].filter(Boolean) as MindMapNode[],
  };
}

function posGroup(w: WordItem): string {
  const t = typeOf(w);
  if (t === 'phrase') return 'Cụm từ & mẫu câu';
  if (t === 'grammar') return 'Ngữ pháp tổng quan';
  if (t === 'gcard') return 'Thẻ ngữ pháp';
  const p = (w.pos || '').toLowerCase();
  if (/phrasal|phr v/.test(p)) return 'Cụm động từ';
  if (/noun|\(n\)/.test(p)) return 'Danh từ';
  if (/verb|\(v\)/.test(p)) return 'Động từ';
  if (/adj/.test(p)) return 'Tính từ';
  if (/adv/.test(p)) return 'Trạng từ';
  return 'Khác';
}

function autoDeckMap(d: DeckItem): MindMapNode {
  const ws = wordsInDeck('d:' + d.id, true).sort((a, b) => a.created - b.created);
  const gcs = ws.filter(w => typeOf(w) === 'gcard');
  const ov = ws.find(w => typeOf(w) === 'grammar');
  if (d.kind === 'grammar' || gcs.length) {
    const kids: MindMapNode[] = [];
    if (ov) {
      kids.push(
        ...(wordMap(ov).c || []).map(node => ({ ...node, ref: ov.id })),
      );
    }
    GK_ORDER.forEach(k => {
      const arr = gcs.filter(w => w.gkind === k);
      if (arr.length) kids.push({ t: `Thẻ ${GK[k].l} (${arr.length})`, collapsed: true, c: arr.map(w => ({ t: cut(w.word, 60), ref: w.id })) });
    });
    const voc = ws.filter(w => isLexical(w));
    if (voc.length) kids.push({ t: 'Từ vựng đi kèm', c: voc.map(w => ({ t: w.word + (shortVi(w) ? ' – ' + shortVi(w) : ''), ref: w.id })) });
    return { t: d.name, c: kids };
  }
  const groups: Record<string, WordItem[]> = {};
  ws.forEach(w => {
    const g = posGroup(w);
    (groups[g] = groups[g] || []).push(w);
  });
  return {
    t: d.name,
    c: Object.entries(groups).map(([k, arr]) => ({
      t: `${k} (${arr.length})`,
      c: arr.slice(0, 60).map(w => ({ t: w.word + (shortVi(w) ? ' – ' + shortVi(w) : ''), ref: w.id })),
    })),
  };
}

function deckMapWithNew(d: DeckItem): MindMapNode {
  const tree = clone(d.mindmap!);
  const refs = new Set<string>();
  const walk = (n: MindMapNode) => {
    if (n.ref) refs.add(n.ref);
    (n.c || []).forEach(walk);
  };
  walk(tree);
  if (d.kind === 'grammar') return tree;
  const fresh = wordsInDeck('d:' + d.id, true).filter(w => !refs.has(w.id) && isLexical(w));
  if (fresh.length) {
    tree.c = tree.c || [];
    tree.c.push({
      id: rid('n'),
      t: `Mới thêm (${fresh.length})`,
      c: fresh.map(w => ({ id: rid('n'), t: w.word + (shortVi(w) ? ' – ' + shortVi(w) : ''), ref: w.id })),
    });
  }
  return tree;
}

export function openDeckMap(d: DeckItem, focusWordId?: string): void {
  const tree = d.mindmap ? deckMapWithNew(d) : autoDeckMap(d);
  const defaultWordId = focusWordId || wordsInDeck('d:' + d.id, true)[0]?.id;
  const lex = d.kind !== 'grammar';
  openMindMap(tree, {
    title: d.name,
    sub: d.mindmap ? 'Sơ đồ đã lưu' : 'Tự tạo từ các thẻ trong bộ',
    editable: true,
    deckId: d.id,
    wordId: defaultWordId,
    extra:
      (lex && aiOn() ? '<button class="btn sm" data-m="aigroup">✨ AI nhóm theo chủ đề con</button>' : '') +
      (d.mindmap ? '<button class="btn sm" data-m="rebuild">↺ Tạo lại từ thẻ</button>' : '') +
      '<button class="btn sm" data-m="study">▶ Học bộ này</button>',
    onSave: (t: MindMapNode) => {
      d.mindmap = t;
      saveProfile();
    },
    onExtra: async (m: string, b: HTMLButtonElement) => {
      if (m === 'study') {
        closeMindMap();
        setScope('d:' + d.id);
        location.hash = 'study';
      }
      if (m === 'rebuild') {
        if (await confirmBox('Tạo lại sơ đồ từ các thẻ? Phần bạn tự sửa sẽ mất.', 'Tạo lại')) {
          d.mindmap = null;
          saveProfile();
          closeMindMap();
          openDeckMap(d);
        }
      }
      if (m === 'aigroup') {
        b.disabled = true;
        b.innerHTML = '<span class="spin"></span> AI đang nhóm…';
        try {
          const ws = wordsInDeck('d:' + d.id, true).filter(isLexical).slice(0, 150);
          d.mindmap = await aiGroupDeck(d, ws);
          saveProfile();
          closeMindMap();
          openDeckMap(d);
          toast('Đã nhóm từ theo chủ đề con. Bạn có thể sửa lại bằng nút Sửa.', 'ok');
        } catch (err: any) {
          b.disabled = false;
          b.textContent = '✨ AI nhóm theo chủ đề con';
          if (!err?.code) toast('AI chưa nhóm được, thử lại nhé.', 'err');
        }
      }
    },
  });
}

export function folderMap(f: FolderItem): MindMapNode {
  const ds = S.profile.decks.filter(d => d.folder === f.id);
  return {
    t: f.name,
    c: ds.map(d => {
      const m = d.mindmap || autoDeckMap(d);
      return { t: d.name, collapsed: true, c: (m.c || []).map(k => ({ ...k, collapsed: true })) };
    }),
  };
}

export function allGrammarMap(): MindMapNode {
  return {
    t: 'Ngữ pháp của tôi',
    c: grammarDecks().map((d: DeckItem) => {
      const m = d.mindmap || autoDeckMap(d);
      return { t: d.name, collapsed: true, c: (m.c || []).map((k: MindMapNode) => ({ ...k, collapsed: true })) };
    }),
  };
}

/* ================= Shared Study & Game Helpers ================= */
export function shuffleKeepSpaces(word: string): string {
  const chars = word.trim().split('');
  const letters = shuffle(chars.filter(c => c !== ' '));
  let i = 0;
  const out = chars.map(c => (c === ' ' ? ' ' : letters[i++])).join('');
  if (out === word && word.replace(/\s/g, '').length > 2) return shuffleKeepSpaces(word);
  return out;
}

export function hideHalf(word: string): string {
  const w = word.trim();
  const idx = [...w].map((c, i) => (/[a-z]/i.test(c) ? i : -1)).filter(i => i >= 0);
  const hide = new Set(pick(idx, Math.floor(idx.length / 2)));
  return [...w].map((c, i) => (hide.has(i) ? '_' : c)).join(' ');
}

export function hideEnds(word: string): string {
  const w = word.trim();
  if (w.length <= 2) return '_' + w.slice(1);
  return ('_' + w.slice(1, -1) + '_').split('').join(' ');
}

export function wordDistractors(w: WordItem, n = 3, pool?: WordItem[]): WordItem[] {
  const allPool = pool || [...S.words.values()];
  const others0 = allPool.filter(x => x.id !== w.id && norm(x.word) !== norm(w.word));
  const sameType = others0.filter(x => typeOf(x) === typeOf(w));
  const others = sameType.length >= n ? sameType : others0;
  const p0 = (w.pos || '').split(' ')[0];
  const same = others.filter(x => (x.pos || '').split(' ')[0] === p0);
  let base = same.length >= n ? same : others;
  if (base.length < n) base = [...S.words.values()].filter(x => x.id !== w.id && norm(x.word) !== norm(w.word));
  const seenVi = new Set([norm(w.vi)]);
  const out: WordItem[] = [];
  for (const x of shuffle(base)) {
    if (seenVi.has(norm(x.vi))) continue;
    seenVi.add(norm(x.vi));
    out.push(x);
    if (out.length === n) break;
  }
  return out;
}

function prefixLen(a: string, b: string): number {
  a = a.toLowerCase();
  b = b.toLowerCase();
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

export function liveCheck(input: HTMLInputElement, word: string): void {
  const v = input.value;
  input.classList.remove('good', 'bad');
  if (!v) return;
  if (norm(v) === norm(word)) input.classList.add('good');
  else if (!word.toLowerCase().startsWith(v.toLowerCase())) input.classList.add('bad');
}

export function hintLetter(input: HTMLInputElement, word: string): void {
  const k = prefixLen(word, input.value);
  input.value = word.slice(0, Math.min(word.length, k + 1));
  liveCheck(input, word);
  input.focus();
}

export function shiftTapWatcher(onTap: () => void): void {
  let down = false;
  let other = false;
  const kd = (e: KeyboardEvent) => {
    if (e.key === 'Shift') {
      down = true;
      other = false;
    } else if (down) other = true;
  };
  const ku = (e: KeyboardEvent) => {
    if (e.key === 'Shift') {
      if (down && !other) onTap();
      down = false;
    }
  };
  document.addEventListener('keydown', kd);
  document.addEventListener('keyup', ku);
  S.cleanup.push(() => {
    document.removeEventListener('keydown', kd);
    document.removeEventListener('keyup', ku);
  });
}

export function hintBlock(w: WordItem): string {
  const types = [1];
  if ((w.suggest || []).length) types.push(2);
  if ((w.synonyms || []).length) types.push(3);
  const t = types[(Math.random() * types.length) | 0];
  if (t === 2) {
    return `<div class="hintbox"><span class="lbl">Gợi ý</span>${w.suggest.map(s => `<div>• ${esc(s)}</div>`).join('')}<div class="guess">${esc(hideHalf(w.word))}</div></div>`;
  }
  if (t === 3) {
    return `<div class="hintbox"><span class="lbl">Đồng nghĩa</span><div class="syn-chips">${w.synonyms.map(s => `<span>${esc(s)}</span>`).join('')}</div><div class="guess">${esc(hideEnds(w.word))}</div></div>`;
  }
  return `<div class="hintbox" style="align-items:center"><span class="lbl">Sắp xếp lại chữ cái</span><div class="guess">${esc(shuffleKeepSpaces(w.word))}</div></div>`;
}

export function clozeHtml(w: WordItem): string {
  const parts = clozeSplit(w.example, w.word);
  if (!parts) return '';
  return `<div class="cloze">${esc(parts[0])}<span class="blank"></span>${esc(parts[2])}</div>`;
}

export function frontPic(w: WordItem): string {
  return w.image ? `<img class="pic" src="${esc(w.image)}" alt="">` : `<div class="emoji">${esc(w.emoji || '❔')}</div>`;
}

export function collocTarget(c: { en: string }, w: WordItem) {
  const toks = c.en.split(/\s+/);
  const re = termRegex([w.word]);
  const hi = toks.findIndex(tk => re && new RegExp(re.source, 'iu').test(tk));
  if (hi < 0) return null;
  const skip = /^(a|an|the|sb|sth|someone|something|one's|somebody|sb's|your|my|his|her|their|our|its|\.\.\.|…|-)$/i;
  const order = [hi - 1, hi + 1, hi - 2, hi + 2, hi - 3, hi + 3];
  for (const i of order) {
    if (i >= 0 && i < toks.length && !skip.test(toks[i]) && /[a-z]/i.test(toks[i])) {
      return { i, answer: toks[i].replace(/[,.;:!?]$/, ''), toks };
    }
  }
  return null;
}

export function clozeSources(w: WordItem) {
  const t = typeOf(w);
  const term = t === 'phrase' ? phraseCore(w) : w.word;
  const list =
    t === 'phrase'
      ? (w.examples || []).map(x => ({ en: x.en, vi: x.vi }))
      : [
          ...(w.senses || []).map(x => ({ en: x.example, vi: x.example_vi, sense: x.vi })),
          ...(w.grammar || []).map(g => ({ en: g.example, vi: '' })),
        ];
  list.push({ en: w.example, vi: w.example_vi });
  return list.filter(x => x.en && clozeSplit(x.en, term));
}

export function availModes(w: WordItem): string[] {
  const t = typeOf(w);
  const m: string[] = [];
  if (t === 'gcard') {
    m.push('gq');
    if ((w.exercises || []).length) m.push('gex');
    return m;
  }
  if (t === 'grammar') {
    if ((w.exercises || []).length) m.push('gex');
    m.push('grecog');
    if (aiOn()) m.push('gprod');
    return m;
  }
  m.push('recog', 'produce');
  if (S.words.size >= 4) m.push('choice');
  if (clozeSources(w).length) m.push('cloze');
  if (t === 'word') {
    if ((w.collocations || []).some(c => collocTarget(c, w))) m.push('colloc');
    if ((w.senses || []).length > 1) m.push('sense');
    if ((w.family || []).some(f => f.example && norm(f.w) !== norm(w.word) && clozeSplit(f.example, f.w))) m.push('form');
  } else if (aiOn()) m.push('gprod');
  return m;
}

function pickLeast(w: WordItem, modes: string[]): string {
  if (!modes.length) return 'recog';
  const a = w.asp || {};
  const min = Math.min(...modes.map(x => a[x] || 0));
  const c = modes.filter(x => (a[x] || 0) === min);
  return c[(Math.random() * c.length) | 0];
}

export function cardMode(w: WordItem): string {
  const pref = S.profile.settings.studyMode;
  const t = typeOf(w);
  const s = w.srs || ({} as any);
  const m = availModes(w);
  if (t === 'gcard') return !s.state ? 'gq' : pickLeast(w, m);
  if (t === 'grammar') {
    if (!s.state) return m.includes('gex') ? 'gex' : 'grecog';
    return pickLeast(
      w,
      m.filter(x => x !== 'gprod' || s.state === 2),
    );
  }
  if (pref === 'recog') return 'recog';
  if (pref === 'produce') return 'produce';
  const canChoice = m.includes('choice');
  if (!s.state) return canChoice ? 'choice' : 'recog';
  if (s.state !== 2) return Math.random() < 0.5 && canChoice ? 'choice' : 'recog';
  if (s.s < 3) return pickLeast(w, m.filter(x => ['recog', 'produce', 'sense', 'cloze'].includes(x)));
  return pickLeast(
    w,
    m
      .filter(x => x !== 'choice' && x !== 'gprod' && (x !== 'recog' || s.s < 21))
      .concat(t === 'phrase' && aiOn() && s.s >= 7 ? ['gprod'] : []),
  );
}

/* ================= Study Session Builders & Custom Study ================= */
export interface StudySession {
  main: { id: string; intro?: boolean; test?: boolean }[];
  learn: Set<string>;
  done: number;
  ok: number;
  coins: number;
  start: number;
  history: { id: string; prev: any; g: number; wasLearn: boolean }[];
  lastId: string | null;
  forceNext: string | null;
  requeue: Record<string, number>;
  practice?: boolean;
  label?: string;
  smart?: boolean;
  cur?: { id: string; intro?: boolean; test?: boolean } | null;
  shownAt?: number;
  curMode?: string;
  mysInput?: HTMLInputElement | null;
}

export function sessBase(extra: Partial<StudySession> = {}): StudySession {
  return { main: [], learn: new Set(), done: 0, ok: 0, coins: 0, start: now(), history: [], lastId: null, forceNext: null, requeue: {}, ...extra };
}

export function buildPractice(ws: WordItem[], label: string): StudySession {
  return sessBase({ main: ws.map(w => ({ id: w.id })), practice: true, label });
}

export function buildAhead(days: number): StudySession {
  const lim = now() + days * DAY;
  const ws = wordsInDeck()
    .filter(w => w.srs?.state === 2 && w.srs.due <= lim)
    .sort((a, b) => a.srs.due - b.srs.due);
  return sessBase({ main: ws.map(w => ({ id: w.id })), label: 'Ôn trước ' + days + ' ngày' });
}

function srsPriority(w: WordItem, t = now()): number {
  const s = w.srs || ({} as any);
  if (!s.state) return -100;
  const recall = FSRS.retr(s, t) ?? 0.5;
  const overdue = s.state === 2 ? Math.max(0, (t - (s.due || t)) / DAY) : s.due <= t ? 1 : 0;
  const lapseRisk = (s.lapses || 0) * 110 + (s.leech ? 90 : 0) + (s.state === 3 ? 80 : 0);
  const difficulty = (s.d || 0) * 12;
  return (isDue(w, t) ? 700 : 0) + overdue * 35 + (1 - recall) * 260 + lapseRisk + difficulty;
}

export function smartSort(ws: WordItem[], t = now()): WordItem[] {
  return ws.sort((a, b) => srsPriority(b, t) - srsPriority(a, t));
}

export function buildSession(extraNew = 0): StudySession {
  const all = wordsInDeck().filter(w => !buriedToday(w));
  const revLeft = Math.max(0, (S.profile.settings.maxRev || 200) - (S.log.days[dayKey()]?.r || 0));
  const smart = S.profile.settings.studyMode === 'smart';
  const t = now();
  const due = all.filter(w => w.srs?.state === 2 && w.srs.due <= endOfToday());
  if (smart) smartSort(due, t);
  else due.sort((a, b) => a.srs.due - b.srs.due);
  due.splice(revLeft);
  const learn = all.filter(w => w.srs && (w.srs.state === 1 || w.srs.state === 3));
  if (smart) smartSort(learn, t);
  else learn.sort((a, b) => a.srs.due - b.srs.due);
  let nwAll = all.filter(w => !w.srs || !w.srs.state);
  nwAll = S.profile.settings.newOrder === 'random' ? shuffle(nwAll) : nwAll.sort((a, b) => a.created - b.created);
  const todayStr = dayKey();
  const intro = [...S.words.values()].filter(w => w.introDay === todayStr);
  const clash = (a: WordItem, b: WordItem) =>
    norm(a.word) === norm(b.word) ||
    (a.synonyms || []).some(x => norm(x) === norm(b.word)) ||
    (b.synonyms || []).some(x => norm(x) === norm(a.word)) ||
    (shortVi(a) && norm(shortVi(a)) === norm(shortVi(b)));
  const limit = newLeft() + extraNew;
  const nw: WordItem[] = [];
  for (const w of nwAll) {
    if (nw.length >= limit) break;
    if ([...nw, ...intro].some(x => clash(x, w))) continue;
    nw.push(w);
  }
  if (nw.length < limit) {
    for (const w of nwAll) {
      if (nw.length >= Math.min(limit, nwAll.length) || extraNew === 0) break;
      if (!nw.includes(w)) nw.push(w);
    }
  }
  const main: { id: string; intro?: boolean }[] = [];
  let i = 0;
  let j = 0;
  while (i < due.length || j < nw.length) {
    for (let k = 0; k < 4 && i < due.length; k++) main.push({ id: due[i++].id });
    if (j < nw.length) main.push({ id: nw[j++].id, intro: true });
  }
  return sessBase({ main, learn: new Set(learn.map(w => w.id)), smart });
}

export function openCustomStudy(scope = S.profile.settings.scope): void {
  const m = openModal(
    `<div class="modal-head"><h3>Ôn tập tuỳ chọn</h3><button class="icon-btn" data-x aria-label="Đóng">✕</button></div>
    <form id="cs" class="stack">
      <label class="field">Phạm vi<select id="cs-scope">${scopeOptions(scope)}</select></label>
      <div class="stack" style="gap:8px">${CUSTOM_OPTS.map(([k, t, pre, n, post], i) => `<label class="cs-opt"><input type="radio" name="cs" value="${k}" ${i === 0 ? 'checked' : ''}><div><b>${t}</b><div class="small muted">${pre} <input type="number" class="cs-n" data-k="${k}" value="${n}" min="1" max="500" style="width:72px;padding:4px 8px;display:inline-block"> ${post}</div></div></label>`).join('')}</div>
      <p class="small muted">Các chế độ "Luyện" không thay đổi lịch lặp lại ngắt quãng, nên bạn có thể luyện thoải mái trước kỳ thi.</p>
      <div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-x>Huỷ</button><button class="btn primary">Bắt đầu</button></div>
    </form>`,
    { cls: 'sm' },
  );
  m.addEventListener('click', e => {
    if ((e.target as Element).closest('[data-x]')) closeModal();
  });
  $('#cs', m)?.addEventListener('submit', e => {
    e.preventDefault();
    const k = $<HTMLInputElement>('input[name=cs]:checked', m)!.value;
    const n = clamp(+($<HTMLInputElement>(`.cs-n[data-k="${k}"]`, m)?.value || 1), 1, 500);
    setScope($<HTMLSelectElement>('#cs-scope', m)!.value);
    const ws = wordsInDeck();
    const t = now();
    let preset: () => StudySession;
    if (k === 'new') {
      preset = () => {
        const s = buildSession(n);
        s.label = 'thêm ' + n + ' từ mới';
        return s;
      };
    } else if (k === 'ahead') {
      if (!ws.some(w => w.srs?.state === 2 && w.srs.due <= t + n * DAY)) {
        toast('Không có từ nào đến hạn trong ' + n + ' ngày tới.', 'err');
        return;
      }
      preset = () => buildAhead(n);
    } else {
      let list: WordItem[] = [];
      if (k === 'weak') list = ws.filter(w => w.srs?.state).sort((a, b) => (FSRS.retr(a.srs, t) ?? 0) - (FSRS.retr(b.srs, t) ?? 0)).slice(0, n);
      if (k === 'hard')
        list = ws
          .filter(w => (w.srs?.lapses || 0) > 0 || (w.srs?.d || 0) >= 7 || w.srs?.leech)
          .sort((a, b) => (b.srs.lapses || 0) - (a.srs.lapses || 0) || (b.srs.d || 0) - (a.srs.d || 0))
          .slice(0, n);
      if (k === 'star') list = ws.filter(w => w.starred).slice(0, n);
      if (k === 'recent') list = ws.filter(w => w.created >= t - n * DAY);
      if (k === 'all') list = pick(ws, n);
      if (!list.length) {
        toast('Không có từ nào phù hợp trong phạm vi này.', 'err');
        return;
      }
      const label = String(CUSTOM_OPTS.find(o => o[0] === k)?.[1] || 'Luyện tập');
      preset = () => buildPractice(shuffle(list), label);
    }
    setStudyPreset(preset);
    closeModal();
    if (S.route === 'study') render();
    else location.hash = 'study';
  });
}

/* ================= Module Registrations & Global OpenMap Listener ================= */
registerOpenWord(openWord);
registerOpenCustomStudy(openCustomStudy);

if (typeof document !== 'undefined') {
  document.addEventListener('click', e => {
    const b = (e.target as Element).closest<HTMLElement>('[data-openmap]');
    if (b && b.dataset.openmap) {
      const d = deckById(b.dataset.openmap);
      if (d) openDeckMap(d);
    }
  });
}
