import { listGeminiModels, pickGeminiModel, providerSample } from '../core/ai';
import { FSRS } from '../core/fsrs';
import { IOS_ACCENTS, THEMES } from '../core/sampleData';
import { Speech } from '../core/speech';
import {
  AICFG,
  LS,
  S,
  Sync,
  applyMerged,
  applyTheme,
  confirmBox,
  copyText,
  counts,
  currentStreak,
  deleteWord,
  downloadFile,
  exportData,
  mergeData,
  notificationStatus,
  persistWord,
  promptBox,
  recordMasterySnapshot,
  render,
  requestNotificationPermission,
  saveProfile,
  scheduleStudyReminder,
  showStudyReminder,
  toast,
  wordsInDeck,
} from '../core/store';
import { $, $$, DAY, clamp, dayKey, esc, now, startOfDay } from '../core/utils';
import { openWord } from './modals';
import { setAddTab, toTSV } from './viewsAddLib';

/* ================= STATS ================= */
export function viewStats(main: HTMLElement): void {
  recordMasterySnapshot();
  const all = wordsInDeck('all');
  const c = counts(all);
  const t0 = startOfDay();
  const days = S.log.days;
  const dk = (k: string) => days[k] || ({} as any);

  let r30 = 0;
  let c30 = 0;
  let act30 = 0;
  let add30 = 0;
  for (let i = 0; i < 30; i++) {
    const k = dayKey(t0 - i * DAY);
    const d = dk(k);
    r30 += d.r || 0;
    c30 += d.c || 0;
    add30 += d.a || 0;
    if ((d.r || 0) + (d.g || 0) > 0) act30++;
  }

  const weeks = 20;
  const firstDay = t0 - (weeks * 7 - 1) * DAY;
  const offset = (new Date(firstDay).getDay() + 6) % 7;
  let cells = '';
  for (let i = 0; i < offset; i++) cells += '<i style="visibility:hidden"></i>';
  for (let i = 0; i < weeks * 7; i++) {
    const t = firstDay + i * DAY;
    const k = dayKey(t);
    const n = (dk(k).r || 0) + (dk(k).g || 0);
    const l = n === 0 ? 0 : n < 10 ? 1 : n < 25 ? 2 : n < 50 ? 3 : 4;
    cells += `<i data-l="${l}" title="${new Date(t).toLocaleDateString('vi-VN')}: ${n} lượt"></i>`;
  }

  const fc = Array.from({ length: 14 }, () => 0);
  for (const w of all) {
    const s = w.srs;
    if (!s || s.state !== 2) continue;
    const i = Math.max(0, Math.floor((startOfDay(s.due) - t0) / DAY));
    if (i < 14) fc[i]++;
  }
  const max = Math.max(4, ...fc);
  const bw = 34;
  const gap = 8;
  const H = 150;
  const bars = fc
    .map((v, i) => {
      const h = Math.round((v / max) * (H - 30));
      const x = i * (bw + gap);
      return `<rect x="${x}" y="${H - 20 - h}" width="${bw}" height="${Math.max(h, 2)}" rx="6" fill="${i === 0 ? 'var(--word)' : 'var(--accent)'}" opacity="${i === 0 ? 1 : 0.85}"><title>${v} thẻ</title></rect>${
        v ? `<text x="${x + bw / 2}" y="${H - 26 - h}" text-anchor="middle" font-size="11">${v}</text>` : ''
      }<text x="${x + bw / 2}" y="${H - 4}" text-anchor="middle" font-size="11">${i === 0 ? 'Nay' : new Date(t0 + i * DAY).getDate()}</text>`;
    })
    .join('');

  const tot = Math.max(1, all.length);
  const dist: [string, number, string][] = [
    ['Mới', c.nw, 'var(--info)'],
    ['Đang học', c.learn, 'var(--warn)'],
    ['Đang nhớ', c.young, 'var(--accent-2)'],
    ['Đã thuộc', c.mature, 'var(--ok)'],
  ];

  const history = S.profile.masteryHistory || {};
  const chartDays = 30;
  const chartW = 720;
  const chartH = 220;
  const chartLeft = 42;
  const chartRight = 16;
  const chartTop = 18;
  const chartBottom = 30;
  let previous: any = null;
  const trend: { t: number; h: any }[] = [];
  for (let i = chartDays - 1; i >= 0; i--) {
    const t = t0 - i * DAY;
    const k = dayKey(t);
    const h = history[k];
    if (h) previous = h;
    trend.push({ t, h: previous });
  }
  const chartMax = Math.max(5, ...trend.map(x => x.h?.r || 0));
  const innerW = chartW - chartLeft - chartRight;
  const innerH = chartH - chartTop - chartBottom;
  const xAt = (i: number) => chartLeft + (i * innerW) / (chartDays - 1);
  const yAt = (v: number) => chartTop + innerH - (v / chartMax) * innerH;
  const pAt = (v: number) => chartTop + innerH - (v / 100) * innerH;

  const grid = [0, 0.5, 1]
    .map(
      q =>
        `<line class="chart-grid" x1="${chartLeft}" x2="${chartW - chartRight}" y1="${chartTop + innerH * (1 - q)}" y2="${chartTop + innerH * (1 - q)}"></line>`,
    )
    .join('');
  const chartBars = trend
    .map((x, i) => {
      if (!x.h) return '';
      const barW = Math.max(3, (innerW / chartDays) * 0.62);
      const rx = xAt(i) - barW / 2;
      const rh = ((x.h.r || 0) / chartMax) * innerH;
      const ch = ((x.h.c || 0) / chartMax) * innerH;
      return `<rect x="${rx}" y="${chartTop + innerH - rh}" width="${barW}" height="${Math.max(1, rh)}" rx="3" fill="var(--info)" opacity=".48"><title>${new Date(x.t).toLocaleDateString('vi-VN')}: ${x.h.r || 0} lượt ôn</title></rect><rect x="${rx}" y="${chartTop + innerH - ch}" width="${barW}" height="${Math.max(1, ch)}" rx="3" fill="var(--ok)" opacity=".82"><title>${new Date(x.t).toLocaleDateString('vi-VN')}: ${x.h.c || 0} câu đúng</title></rect>`;
    })
    .join('');
  const linePoints = trend
    .map((x, i) => (x.h ? `${xAt(i)},${pAt(x.h.pct || 0)}` : ''))
    .filter(Boolean)
    .join(' ');
  const labels = trend
    .map((x, i) =>
      i % 5 === 0 || i === chartDays - 1
        ? `<text class="chart-axis" x="${xAt(i)}" y="${chartH - 8}" text-anchor="middle">${new Date(x.t).getDate()}/${new Date(x.t).getMonth() + 1}</text>`
        : '',
    )
    .join('');
  const masteryLabels = [0, 50, 100]
    .map(v => `<text class="chart-axis" x="${chartW - chartRight + 4}" y="${pAt(v) + 4}">${v}%</text>`)
    .join('');
  const reviewLabels = [0, Math.round(chartMax / 2), chartMax]
    .map(v => `<text class="chart-axis" x="${chartLeft - 7}" y="${yAt(v) + 4}" text-anchor="end">${v}</text>`)
    .join('');

  const masteryChart = `<div class="chart-wrap"><svg viewBox="0 0 ${chartW} ${chartH}" role="img" aria-label="Biểu đồ tiến bộ 30 ngày"><g>${grid}${reviewLabels}${masteryLabels}${chartBars}${
    linePoints
      ? `<polyline points="${linePoints}" fill="none" stroke="var(--word)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"></polyline>${trend
          .map((x, i) =>
            x.h
              ? `<circle cx="${xAt(i)}" cy="${pAt(x.h.pct || 0)}" r="3.5" fill="var(--word)"><title>${new Date(x.t).toLocaleDateString('vi-VN')}: ${x.h.pct || 0}% đã thuộc</title></circle>`
              : '',
          )
          .join('')}`
      : ''
  }${labels}</g></svg></div><div class="chart-note"><span style="--c:var(--info)"><i></i>Lượt ôn</span><span style="--c:var(--ok)"><i></i>Câu đúng</span><span style="--c:var(--word)"><i></i>Tỷ lệ từ đã thuộc</span></div>`;

  const historyDays = Object.keys(history).length;
  const hard = all
    .filter(w => (w.srs?.lapses || 0) > 0)
    .sort((a, b) => (b.srs.lapses || 0) - (a.srs.lapses || 0) || (b.srs.d || 0) - (a.srs.d || 0))
    .slice(0, 8);
  const cefr: Record<string, number> = {};
  all.forEach(w => {
    const k = (w.cefr || '?').toUpperCase();
    cefr[k] = (cefr[k] || 0) + 1;
  });

  main.innerHTML = `<div class="page">
    <div class="page-head"><div><h1>Thống kê</h1><p>Tiến bộ của bạn qua từng ngày.</p></div></div>
    <div class="kpis">
      <div class="kpi"><b>🔥 ${currentStreak()}</b><span>ngày liên tiếp · ${act30}/30 ngày có học</span></div>
      <div class="kpi"><b>${r30 ? Math.round((c30 / r30) * 100) : 0}%</b><span>tỉ lệ nhớ khi ôn (30 ngày)</span></div>
      <div class="kpi"><b>${r30}</b><span>lượt ôn 30 ngày</span></div>
      <div class="kpi"><b>${add30}</b><span>từ mới thêm 30 ngày</span></div>
    </div>
    <section class="card stack"><div class="row between"><h3>Lịch học 20 tuần</h3><span class="small muted">Mỗi ô là một ngày, càng đậm càng học nhiều</span></div><div class="heat">${cells}</div></section>
    <section class="card stack"><div class="row between"><h3>Tiến bộ theo thời gian</h3><span class="small muted">30 ngày gần nhất · ${historyDays} ngày đã ghi nhận</span></div>${masteryChart}<p class="small muted">Cột biểu diễn số lượt ôn và câu đúng mỗi ngày. Đường màu đỏ là tỷ lệ thẻ đạt trạng thái “đã thuộc” (SRS ≥ 21 ngày). Dữ liệu lịch sử sẽ tích lũy từ ngày bạn bắt đầu dùng biểu đồ.</p></section>
    <div class="grid2">
      <section class="card stack"><h3>Lịch ôn 14 ngày tới</h3><div style="overflow-x:auto"><svg viewBox="0 0 ${14 * (bw + gap)} ${H}" width="100%" style="min-width:420px" role="img" aria-label="Số thẻ đến hạn mỗi ngày">${bars}</svg></div></section>
      <section class="card stack"><h3>Mức độ ghi nhớ</h3>
        <div class="dist">${dist.map(([l, v, col]) => `<i style="width:${(v / tot) * 100}%;background:${col}" title="${l}: ${v}"></i>`).join('')}</div>
        <div class="legend">${dist.map(([l, v, col]) => `<span style="--c:${col}">${l}: <b>${v}</b></span>`).join('')}</div>
        <hr class="sep"><div class="small muted">Theo trình độ CEFR</div>
        <div class="row">${['A1', 'A2', 'B1', 'B2', 'C1', 'C2', '?'].filter(k => cefr[k]).map(k => `<span class="chip" style="cursor:default">${k}: ${cefr[k]}</span>`).join('') || '<span class="muted small">Chưa có dữ liệu</span>'}</div>
      </section>
    </div>
    <section class="card stack"><h3>Từ khó nhớ nhất</h3>${
      hard.length
        ? `<div class="word-chips">${hard.map(w => `<button class="wchip" data-open="${esc(w.id)}"><b>${esc(w.word)}</b><span>quên ${w.srs.lapses} lần</span></button>`).join('')}</div>`
        : '<p class="muted">Chưa có từ nào bị quên. Tuyệt!</p>'
    }</section>
  </div>`;

  main.addEventListener('click', e => {
    const btn = (e.target as Element).closest<HTMLElement>('[data-open]');
    if (btn && btn.dataset.open) openWord(btn.dataset.open);
  });
}

/* ================= PREFS & STANDALONE SYNC/AI ================= */
export function standalonePrefsHtml(): string {
  const a = AICFG();
  const c = Sync.cfg();
  return `<section class="card stack" id="sp-sync"><h3>Đồng bộ giữa các thiết bị</h3>
      <p class="small muted">Dữ liệu lưu trên từng thiết bị. Để điện thoại, iPad và máy tính dùng chung, app cất một bản dữ liệu vào một <b>secret Gist</b> trên tài khoản GitHub miễn phí của bạn. Mỗi thiết bị chỉ cần dán cùng một token một lần.</p>
      <details ${c.token ? '' : 'open'}><summary class="small" style="cursor:pointer;font-weight:700">Cách lấy token (làm 1 lần, khoảng 2 phút)</summary>
        <ol class="small steps-ol"><li>Đăng nhập <a href="https://github.com/signup" target="_blank" rel="noopener">GitHub</a> (tạo tài khoản miễn phí nếu chưa có).</li>
        <li>Mở <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">tạo Fine-grained token</a>. Đặt tên “Sổ Từ Vựng”, chọn Expiration dài nhất bạn muốn.</li>
        <li>Ở <b>Permissions → Account permissions</b>, tìm <b>Gists</b> và chọn <b>Read and write</b>. Không cần quyền nào khác.</li>
        <li>Bấm <b>Generate token</b>, sao chép chuỗi bắt đầu bằng <code>github_pat_</code> và dán vào ô dưới. Làm lại bước dán này trên từng thiết bị.</li></ol></details>
      <div class="row"><input type="text" id="sp-token" placeholder="github_pat_…" value="${c.token ? '••••••••' + esc(c.token.slice(-4)) : ''}" style="flex:1;min-width:220px" autocomplete="off"><button class="btn primary" id="sp-connect">${c.token ? 'Đổi token' : 'Kết nối'}</button></div>
      ${
        c.token
          ? `<div class="row"><button class="btn sm" id="sp-now">⟳ Đồng bộ ngay</button><label class="row small"><input type="checkbox" id="sp-auto" ${c.auto ? 'checked' : ''}> Tự đồng bộ</label><button class="btn sm danger" id="sp-off">Ngắt kết nối thiết bị này</button></div>
      <p class="small muted">Lần cuối: ${c.last ? new Date(c.last).toLocaleString('vi-VN') : 'chưa'}${Sync.lastErr ? ` · <span style="color:var(--danger)">${esc(Sync.lastErr)}</span>` : ''}${c.gistId ? ` · <a href="https://gist.github.com/${esc(c.gistId)}" target="_blank" rel="noopener">xem Gist</a>` : ''}</p>`
          : ''
      }
      <p class="small muted">Lưu ý: secret Gist không hiện công khai nhưng ai có đường link Gist vẫn xem được, nên đừng chia sẻ link đó. Token chỉ lưu trên thiết bị này.</p>
    </section>
    <section class="card stack" id="sp-ai"><h3>AI tạo thẻ</h3>
      <p class="small muted">Dùng AI bằng key riêng của bạn, lưu trên thiết bị này. Gemini có gói miễn phí giới hạn lượt dùng mỗi ngày, không cần thẻ thanh toán. Nếu không muốn dùng key, nút “Tạo bằng chatbot miễn phí” ở mục Thêm từ vẫn dùng được.</p>
      <div class="grid2">
        <label class="field">Dịch vụ<select id="sp-prov"><option value="none">Không dùng</option><option value="gemini">Google Gemini (có gói miễn phí)</option><option value="anthropic">Claude API (trả phí theo lượt)</option></select></label>
        <label class="field">Model (để trống = tự chọn)<input type="text" id="sp-model" value="${esc(a.model || '')}" placeholder="tự chọn"></label>
        <label class="field" style="grid-column:1/-1">API key<input type="text" id="sp-key" value="${a.key ? '••••••••' + esc(a.key.slice(-4)) : ''}" autocomplete="off" placeholder="Dán key vào đây"></label>
      </div>
      <p class="small muted">Lấy key Gemini: mở <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">Google AI Studio → API keys</a>, đăng nhập Google, bấm Create API key. Key Claude lấy ở <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noopener">console.anthropic.com</a>.</p>
      <div class="row"><button class="btn primary" id="sp-ai-save">Lưu &amp; kiểm tra</button><span class="small muted" id="sp-ai-st">${S.caps.sample ? '✓ AI đang bật' : 'AI đang tắt'}</span></div>
    </section>`;
}

export function bindStandalonePrefs(main: HTMLElement): void {
  const a = AICFG();
  const provSel = $<HTMLSelectElement>('#sp-prov', main);
  if (provSel) provSel.value = a.provider || 'none';

  const connBtn = $<HTMLButtonElement>('#sp-connect', main);
  if (connBtn) {
    connBtn.onclick = async () => {
      const v = $<HTMLInputElement>('#sp-token', main)?.value.trim() || '';
      if (!v || v.startsWith('••')) {
        toast('Dán token GitHub vào ô trước.', 'err');
        return;
      }
      const c = Sync.cfg();
      c.token = v;
      c.gistId = '';
      c.auto = true;
      Sync.save(c);
      connBtn.disabled = true;
      connBtn.innerHTML = '<span class="spin"></span> Đang kết nối…';
      const ok = await Sync.run(true);
      if (!ok) {
        connBtn.disabled = false;
        connBtn.textContent = 'Kết nối';
      } else {
        Sync.init();
        render();
      }
    };
  }

  const nowBtn = $('#sp-now', main);
  if (nowBtn) {
    nowBtn.onclick = async () => {
      await Sync.run(true);
      render();
    };
  }
  const autoCb = $<HTMLInputElement>('#sp-auto', main);
  if (autoCb) {
    autoCb.onchange = () => {
      const c = Sync.cfg();
      c.auto = autoCb.checked;
      Sync.save(c);
    };
  }
  const offBtn = $('#sp-off', main);
  if (offBtn) {
    offBtn.onclick = async () => {
      if (await confirmBox('Ngắt đồng bộ trên thiết bị này? Dữ liệu trên máy vẫn giữ nguyên.', 'Ngắt')) {
        LS.set('sotuvung:sync', { token: '', gistId: '', last: 0, auto: true });
        Sync.status();
        render();
      }
    };
  }

  const aiSave = $('#sp-ai-save', main);
  if (aiSave) {
    aiSave.onclick = async () => {
      const prov = ($<HTMLSelectElement>('#sp-prov', main)?.value || 'none') as 'none' | 'gemini' | 'anthropic';
      let key = $<HTMLInputElement>('#sp-key', main)?.value.trim() || '';
      let model = $<HTMLInputElement>('#sp-model', main)?.value.trim() || '';
      const old = AICFG();
      if (key.startsWith('••')) key = old.key;
      const st = $('#sp-ai-st', main)!;
      if (prov === 'none' || !key) {
        LS.set('sotuvung:ai', { provider: 'none', key: '', model: '' });
        S.caps.sample = null;
        st.textContent = 'AI đang tắt';
        toast('Đã tắt AI.');
        return;
      }
      st.innerHTML = '<span class="spin"></span> Đang kiểm tra…';
      try {
        if (prov === 'gemini' && !model) {
          const list = await listGeminiModels(key);
          model = pickGeminiModel(list);
        }
        LS.set('sotuvung:ai', { provider: prov, key, model });
        const r = await providerSample('Reply with exactly: OK');
        if (!/ok/i.test(r.text)) throw { message: 'Phản hồi lạ: ' + r.text.slice(0, 60) };
        S.caps.sample = providerSample;
        st.textContent = '✓ AI đang bật · ' + model;
        const mIn = $<HTMLInputElement>('#sp-model', main);
        if (mIn) mIn.value = model;
        toast('Đã kết nối AI.', 'ok');
      } catch (e: any) {
        S.caps.sample = null;
        st.textContent = 'Chưa dùng được: ' + (e.message || 'lỗi');
        toast('Kiểm tra key chưa đạt: ' + (e.message || ''), 'err');
      }
    };
  }
}

export function viewPrefs(main: HTMLElement): void {
  const st = S.profile.settings;
  const p = S.profile;
  const vs = Speech.voices;
  main.innerHTML = `<div class="page narrow">
    <div class="page-head"><div><h1>Cài đặt</h1><p>Điều chỉnh nhịp học, giọng đọc và dữ liệu.</p></div></div>
    <section class="card"><h3 style="margin-bottom:6px">Giao diện</h3>
      <div class="pref"><div><div class="t">Chế độ hiển thị</div><div class="d">Mặc định là giao diện sáng, chữ tối và độ tương phản cao. Chọn tối khi học trong phòng thiếu sáng, hoặc chọn Tự động để app đi theo cài đặt của thiết bị.</div></div><select id="p-theme"><option value="light">Sáng · rõ và thoáng</option><option value="dark">Tối · dịu mắt ban đêm</option><option value="auto">Tự động · theo hệ điều hành</option></select></div>
    </section>
    <section class="card"><h3 style="margin-bottom:6px">Màu chủ đạo</h3>
      <div class="pref"><div><div class="t">Accent color theo phong cách iOS</div><div class="d">Màu này được dùng cho nút chính, thanh tiến độ, trạng thái đang chọn và điểm nhấn ghi nhớ.</div></div></div>
      <div class="accent-palette">${IOS_ACCENTS.map(([c, n]) => `<button type="button" class="accent-swatch ${(st.customAccent || '').toLowerCase() === c ? 'active' : ''}" data-accent-preset="${c}" style="background:${c}" aria-label="${n}" title="${n}"></button>`).join('')}</div>
      <div class="accent-custom"><input id="p-accent" type="color" value="${/^#[0-9a-f]{6}$/i.test(st.customAccent || '') ? st.customAccent : '#007aff'}" aria-label="Chọn màu chủ đạo tùy chỉnh"><span class="accent-name" id="p-accent-name">${st.customAccent ? 'Đang dùng màu tùy chỉnh' : 'Đang dùng màu chủ đề Cửa hàng'}</span><button type="button" class="btn sm" id="p-accent-reset">Dùng theo chủ đề Cửa hàng</button></div>
    </section>
    <section class="card"><h3 style="margin-bottom:6px">Nhịp học</h3>
      <div class="pref"><div><div class="t">Từ mới mỗi ngày</div><div class="d">Mỗi từ mới sẽ quay lại nhiều lần trong vài tuần đầu. 10 từ/ngày tạo ra khoảng 100 lượt ôn/ngày về lâu dài.</div></div><input type="number" id="p-new" min="0" max="200" value="${st.newPerDay}"></div>
      <div class="pref"><div><div class="t">Giới hạn lượt ôn mỗi ngày</div><div class="d">Khi bị dồn nhiều thẻ (sau mấy ngày nghỉ), app chia bớt sang hôm sau để bạn không bị ngợp.</div></div><input type="number" id="p-maxrev" min="10" max="2000" value="${st.maxRev}"></div>
      <div class="pref"><div><div class="t">Thứ tự từ mới</div><div class="d">Theo thứ tự đã thêm, hoặc trộn ngẫu nhiên giữa các bộ trong phạm vi đang học.</div></div><select id="p-order"><option value="added">Theo thứ tự thêm</option><option value="random">Ngẫu nhiên</option></select></div>
      <div class="pref"><div><div class="t">Mục tiêu mỗi ngày</div><div class="d">Số lượt ôn tập + câu trả lời trong game để giữ chuỗi và nhận +20 $.</div></div><input type="number" id="p-goal" min="5" max="500" value="${st.goal}"></div>
      <div class="pref"><div><div class="t">Mức nhớ mong muốn: <span id="p-ret-v">${Math.round(st.retention * 100)}%</span></div><div class="d">Cao hơn thì ôn dày hơn nhưng ít quên. 90% là mức cân bằng được khuyên dùng.</div></div><input type="range" id="p-ret" min="0.8" max="0.97" step="0.01" value="${st.retention}"></div>
      <div class="pref"><div><div class="t">Kiểu ôn tập</div><div class="d">“Thông minh” ưu tiên thẻ quá hạn, khả năng nhớ thấp, độ khó cao và các từ từng quên; đồng thời tăng dần độ chủ động của câu hỏi.</div></div><select id="p-mode"><option value="smart">Thông minh · ưu tiên SRS (khuyên dùng)</option><option value="recog">Lật thẻ: Anh → Việt</option><option value="produce">Gõ từ: Việt → Anh</option></select></div>
      <div class="pref"><div><div class="t">Hiện nghĩa tiếng Việt khi gõ từ</div><div class="d">Tắt để luyện đoán từ chỉ bằng gợi ý tiếng Anh, giống thẻ Anki "hard mode" của bạn.</div></div><input type="checkbox" id="p-vi" ${st.showVi ? 'checked' : ''}></div>
    </section>
    <section class="card"><h3 style="margin-bottom:6px">Nhắc học mỗi ngày</h3>
      <div class="pref"><div><div class="t">Bật thông báo theo lịch SRS</div><div class="d">Mỗi ngày app sẽ đếm thẻ đến hạn và gửi lời nhắc vào giờ bạn chọn. Tắt mặc định; bạn cần cấp quyền cho trình duyệt.</div></div><input type="checkbox" id="p-notify" ${st.notificationsEnabled ? 'checked' : ''}></div>
      <div class="pref"><div><div class="t">Giờ nhắc</div><div class="d">Giờ địa phương trên thiết bị này.</div></div><input type="time" id="p-notify-time" value="${esc(st.notificationTime || '19:00')}"></div>
      <div class="pref"><div><div class="t">Nhắc trước ngày đến hạn</div><div class="d">Cho biết thêm các thẻ sẽ đến hạn trong số ngày tới.</div></div><select id="p-notify-lead"><option value="0">Chỉ thẻ đến hạn hôm nay</option><option value="1">Trong 1 ngày tới</option><option value="3">Trong 3 ngày tới</option><option value="7">Trong 7 ngày tới</option></select></div>
      <div class="small muted" id="p-notify-status">${notificationStatus()}</div>
      <div class="row"><button class="btn sm primary" id="p-notify-permission">Cho phép thông báo</button><button class="btn sm" id="p-notify-test">Gửi thông báo thử</button></div>
    </section>
    <section class="card"><h3 style="margin-bottom:6px">Âm thanh</h3>
      <div class="pref"><div><div class="t">Nguồn giọng đọc</div><div class="d">${vs.length ? vs.length + ' giọng tiếng Anh có sẵn trên thiết bị.' : 'Thiết bị chưa có giọng tiếng Anh.'}</div></div><select id="p-voice"><option value="auto">Tự động</option><option value="browser" ${vs.length ? '' : 'disabled'}>Giọng của thiết bị</option></select></div>
      <div class="pref"><div><div class="t">Giọng Anh – Anh hay Anh – Mỹ</div></div><select id="p-acc"><option value="uk">Anh – Anh (UK)</option><option value="us">Anh – Mỹ (US)</option></select></div>
      ${vs.length ? `<div class="pref"><div><div class="t">Chọn giọng cụ thể</div></div><select id="p-vname"><option value="">Tự chọn theo UK/US</option>${vs.map(v => `<option ${v.name === st.voiceName ? 'selected' : ''} value="${esc(v.name)}">${esc(v.name)} (${esc(v.lang)})</option>`).join('')}</select></div>` : ''}
      <div class="pref"><div><div class="t">Tốc độ đọc: <span id="p-rate-v">${st.rate}</span></div></div><div class="row"><input type="range" id="p-rate" min="0.6" max="1.3" step="0.05" value="${st.rate}" style="flex:1"><button class="btn sm" data-say="The conservatory is the warmest room in the house.">Nghe thử</button></div></div>
      <div class="pref"><div><div class="t">Tự phát âm khi lật thẻ</div></div><input type="checkbox" id="p-auto" ${st.autoplay ? 'checked' : ''}></div>
      <div class="pref"><div><div class="t">Âm hiệu ứng đúng / sai</div></div><input type="checkbox" id="p-sfx" ${st.sfx ? 'checked' : ''}></div>
    </section>
    <section class="card stack"><div class="row between"><h3>Bộ từ &amp; folder</h3><a class="btn sm" href="#decks">Quản lý bộ từ →</a></div><p class="small muted">${p.decks.length} bộ trong ${p.folders.length} folder. Tạo, đổi tên, chuyển bộ vào folder ở mục "Bộ của tôi".</p></section>
    <section class="card stack"><div class="row between"><h3>Cửa hàng</h3><span class="coins" style="font-weight:800">${p.coins} $</span></div>
      <div class="shop">
        <div class="shop-item"><b>🛡 Lá chắn chuỗi</b><span class="small muted">Tự dùng khi bạn lỡ một ngày, giữ nguyên chuỗi 🔥. Đang có: ${p.freezes}</span><button class="btn sm primary" data-buy="freeze" ${p.coins < 50 ? 'disabled' : ''}>Mua · 50 $</button></div>
        ${THEMES.map(([k, l, col, price]) => {
          const own = p.owned.includes(k);
          const on = (p.accentTheme || 'leaf') === k && !st.customAccent;
          return `<div class="shop-item ${on ? 'active' : ''}"><div class="swatch" style="background:${col}"></div><b>${l}</b>${on ? '<span class="pill young">Đang dùng</span>' : own ? `<button class="btn sm" data-theme="${k}">Dùng</button>` : `<button class="btn sm primary" data-buytheme="${k}" ${p.coins < price ? 'disabled' : ''}>Mua · ${price} $</button>`}</div>`;
        }).join('')}
      </div>
    </section>
    ${standalonePrefsHtml()}
    <section class="card stack"><h3>Sao lưu &amp; chuyển dữ liệu</h3>
      <p class="small muted">Dữ liệu lưu trên thiết bị này. Hãy bật đồng bộ hoặc tải file sao lưu định kỳ.</p>
      <div class="row"><button class="btn sm primary" id="dl-json">⬇ Tải file sao lưu (.json)</button><label class="btn sm" for="rs-file">⬆ Khôi phục / gộp từ file</label><input id="rs-file" type="file" accept=".json,application/json" hidden></div>
      <div class="row"><button class="btn sm" id="ex-tsv">Sao chép TSV (nhập được vào Anki)</button><button class="btn sm" id="ex-json">Sao chép bản sao lưu JSON</button><a class="btn sm" href="#add" id="go-import">Nhập dữ liệu</a></div>
      <textarea id="ex-box" rows="5" readonly hidden></textarea>
      <hr class="sep">
      <div class="row"><button class="btn sm danger" id="reset-prog">Đặt lại toàn bộ tiến độ học</button><button class="btn sm danger" id="wipe">Xoá toàn bộ từ vựng</button></div>
    </section>
    <section class="card stack"><h3>Phương pháp app đang dùng</h3>
      <ul class="clean small">
        <li><b>Lặp lại ngắt quãng FSRS-5</b>: mỗi thẻ có độ khó và độ ổn định riêng; app tính ngày ôn để khả năng nhớ còn khoảng ${Math.round(st.retention * 100)}% khi gặp lại.</li>
        <li><b>Gợi nhớ chủ động</b>: chọn đáp án, gõ lại từ từ nghĩa và gợi ý, nghe rồi viết, nói thành tiếng.</li>
        <li><b>Ngữ cảnh</b>: câu ví dụ, 10 collocations, họ từ và cách dùng theo đúng mẫu thẻ của bạn.</li>
        <li><b>Mã hoá kép và mẹo nhớ</b>: emoji/ảnh, phát âm, câu liên tưởng tiếng Việt.</li>
        <li><b>Tự tạo câu</b>: AI chấm câu bạn tự viết.</li>
      </ul>
    </section>
  </div>`;

  $<HTMLSelectElement>('#p-order', main)!.value = st.newOrder || 'added';
  $<HTMLInputElement>('#p-maxrev', main)!.onchange = e => {
    st.maxRev = clamp(+(e.target as HTMLInputElement).value || 200, 10, 2000);
    saveProfile();
  };
  $<HTMLSelectElement>('#p-order', main)!.onchange = e => {
    st.newOrder = (e.target as HTMLSelectElement).value as 'added' | 'random';
    saveProfile();
  };
  $<HTMLSelectElement>('#p-mode', main)!.value = st.studyMode;
  $<HTMLSelectElement>('#p-voice', main)!.value = st.voice === 'claude' ? 'auto' : st.voice;
  $<HTMLSelectElement>('#p-acc', main)!.value = st.accent;

  const set = (k: keyof typeof st, v: any) => {
    (st as any)[k] = v;
    saveProfile();
  };
  $<HTMLSelectElement>('#p-theme', main)!.value = ['light', 'dark', 'auto'].includes(st.themeMode) ? st.themeMode : 'light';
  $<HTMLSelectElement>('#p-theme', main)!.onchange = e => {
    const v = (e.target as HTMLSelectElement).value;
    st.themeMode = (['light', 'dark', 'auto'].includes(v) ? v : 'light') as 'light' | 'dark' | 'auto';
    applyTheme();
    saveProfile();
  };
  $$<HTMLElement>('.accent-swatch', main).forEach(b => {
    b.onclick = () => {
      st.customAccent = b.dataset.accentPreset || '';
      applyTheme();
      saveProfile();
      render();
    };
  });
  $<HTMLInputElement>('#p-accent', main)!.oninput = e => {
    st.customAccent = (e.target as HTMLInputElement).value;
    $('#p-accent-name', main)!.textContent = 'Màu tùy chỉnh';
    applyTheme();
    saveProfile();
  };
  $('#p-accent-reset', main)!.onclick = () => {
    st.customAccent = '';
    applyTheme();
    saveProfile();
    render();
  };
  $<HTMLInputElement>('#p-new', main)!.onchange = e => set('newPerDay', clamp(+(e.target as HTMLInputElement).value || 0, 0, 200));
  $<HTMLInputElement>('#p-goal', main)!.onchange = e => set('goal', clamp(+(e.target as HTMLInputElement).value || 20, 5, 500));
  $<HTMLInputElement>('#p-ret', main)!.oninput = e => {
    $('#p-ret-v', main)!.textContent = Math.round(+(e.target as HTMLInputElement).value * 100) + '%';
  };
  $<HTMLInputElement>('#p-ret', main)!.onchange = e => set('retention', +(e.target as HTMLInputElement).value);
  $<HTMLSelectElement>('#p-mode', main)!.onchange = e => set('studyMode', (e.target as HTMLSelectElement).value);
  $<HTMLInputElement>('#p-vi', main)!.onchange = e => set('showVi', (e.target as HTMLInputElement).checked);
  $<HTMLSelectElement>('#p-notify-lead', main)!.value = String(st.notificationLeadDays || 0);
  $<HTMLInputElement>('#p-notify', main)!.onchange = e => {
    const chk = (e.target as HTMLInputElement).checked;
    st.notificationsEnabled = chk;
    saveProfile();
    if (chk && window.Notification?.permission !== 'granted') requestNotificationPermission();
    scheduleStudyReminder();
  };
  $<HTMLInputElement>('#p-notify-time', main)!.onchange = e => {
    st.notificationTime = (e.target as HTMLInputElement).value || '19:00';
    saveProfile();
    scheduleStudyReminder();
  };
  $<HTMLSelectElement>('#p-notify-lead', main)!.onchange = e => set('notificationLeadDays', clamp(+(e.target as HTMLSelectElement).value || 0, 0, 7));
  $('#p-notify-permission', main)!.onclick = () => requestNotificationPermission(false);
  $('#p-notify-test', main)!.onclick = async () => {
    if (window.Notification?.permission !== 'granted') return requestNotificationPermission(true);
    if (await showStudyReminder()) toast('Đã gửi thông báo thử.', 'ok');
  };
  $<HTMLSelectElement>('#p-voice', main)!.onchange = e => set('voice', (e.target as HTMLSelectElement).value);
  $<HTMLSelectElement>('#p-acc', main)!.onchange = e => set('accent', (e.target as HTMLSelectElement).value);
  const vnameSel = $<HTMLSelectElement>('#p-vname', main);
  if (vnameSel) vnameSel.onchange = e => set('voiceName', (e.target as HTMLSelectElement).value);
  $<HTMLInputElement>('#p-rate', main)!.oninput = e => {
    const val = +(e.target as HTMLInputElement).value;
    $('#p-rate-v', main)!.textContent = String(val);
    st.rate = val;
  };
  $<HTMLInputElement>('#p-rate', main)!.onchange = () => saveProfile();
  $<HTMLInputElement>('#p-auto', main)!.onchange = e => set('autoplay', (e.target as HTMLInputElement).checked);
  $<HTMLInputElement>('#p-sfx', main)!.onchange = e => set('sfx', (e.target as HTMLInputElement).checked);

  main.addEventListener('click', async e => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button');
    if (!b) return;
    if (b.dataset.buy === 'freeze' && p.coins >= 50) {
      p.coins -= 50;
      p.freezes++;
      saveProfile();
      toast('Đã mua 1 lá chắn chuỗi.', 'ok');
      render();
    }
    if (b.dataset.buytheme) {
      const th = THEMES.find(x => x[0] === b.dataset.buytheme);
      if (th && p.coins >= th[3]) {
        p.coins -= th[3];
        p.owned.push(th[0]);
        p.accentTheme = th[0];
        p.settings.customAccent = '';
        applyTheme();
        saveProfile();
        toast('Đã mở khoá màu ' + th[1] + '!', 'ok');
        render();
      }
    }
    if (b.dataset.theme) {
      p.accentTheme = b.dataset.theme;
      p.settings.customAccent = '';
      applyTheme();
      saveProfile();
      render();
    }
    if (b.id === 'dl-json') {
      const ok = await downloadFile(`sotuvung-${dayKey()}.json`, JSON.stringify(exportData()));
      if (ok) toast('Đã tạo file sao lưu.', 'ok');
    }
    if (b.id === 'ex-tsv' || b.id === 'ex-json') {
      const ws = [...S.words.values()].sort((a, c) => a.created - c.created);
      const text =
        b.id === 'ex-tsv'
          ? toTSV(ws)
          : JSON.stringify({ app: 'sotuvung', version: 1, exported: new Date().toISOString(), words: ws, profile: p }, null, 0);
      const box = $<HTMLTextAreaElement>('#ex-box', main)!;
      box.hidden = false;
      box.value = text;
      box.select();
      copyText(text);
    }
    if (b.id === 'reset-prog') {
      if (await confirmBox('Đặt lại tiến độ của tất cả từ? Lịch ôn sẽ bắt đầu lại từ đầu.', 'Đặt lại')) {
        for (const w of S.words.values()) {
          w.srs = FSRS.blank();
          persistWord(w);
        }
        toast('Đã đặt lại tiến độ.');
        render();
      }
    }
    if (b.id === 'wipe') {
      const v = await promptBox('Gõ XOA để xoá toàn bộ ' + S.words.size + ' từ', 'XOA');
      if (v === 'XOA') {
        [...S.words.keys()].forEach(deleteWord);
        toast('Đã xoá toàn bộ từ vựng.');
        render();
      }
    }
  });

  $('#go-import', main)!.onclick = () => {
    setAddTab('import');
  };
  $<HTMLInputElement>('#rs-file', main)!.onchange = async e => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (!d || !Array.isArray(d.words)) throw new Error('invalid');
      const n0 = S.words.size;
      applyMerged(mergeData(exportData(), d));
      toast(`Đã gộp file sao lưu: ${S.words.size} thẻ (thêm ${Math.max(0, S.words.size - n0)}).`, 'ok');
      render();
    } catch {
      toast('File không đúng định dạng sao lưu của app.', 'err');
    }
  };
  bindStandalonePrefs(main);
}
