import React from 'react';
import { TIPS } from '../core/sampleData';
import {
  S,
  counts,
  currentStreak,
  deckStats,
  getHkHomeCardHtml,
  loadSample,
  openWord,
  readiness,
  setScope,
  today,
  useStoreTick,
  wordsInDeck,
} from '../core/store';
import { DAY, clamp, esc, now, sanitizeHtml } from '../core/utils';

const GoalRing: React.FC<{ pct: number; label: string }> = ({ pct, label }) => {
  const r = 40;
  const c = 2 * Math.PI * r;
  const p = clamp(pct, 0, 1);
  return (
    <svg className="ring" viewBox="0 0 100 100" role="img" aria-label={label}>
      <circle cx="50" cy="50" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="10" />
      <circle
        cx="50"
        cy="50"
        r={r}
        fill="none"
        stroke="var(--accent)"
        strokeWidth="10"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - p)}
        transform="rotate(-90 50 50)"
      />
      <text
        x="50"
        y="56"
        textAnchor="middle"
        style={{ fill: 'var(--text)', fontWeight: 800, fontSize: 20 }}
      >
        {Math.round(p * 100)}%
      </text>
    </svg>
  );
};

export const HomeView: React.FC = () => {
  useStoreTick();

  const all = wordsInDeck('all');
  const c = counts(all);
  const t = today();
  const goal = S.profile.settings.goal;
  const done = (t.r || 0) + (t.g || 0);
  const rd = readiness(all);
  const h = new Date().getHours();
  const greet =
    h < 11 ? 'Chào buổi sáng' : h < 14 ? 'Chào buổi trưa' : h < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';
  const dateStr = new Date().toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'long' });
  const tipStart = Math.floor(now() / DAY) % TIPS.length;
  const tips = [0, 1, 2].map(i => TIPS[(tipStart + i) % TIPS.length]);
  const recent = [...S.words.values()].sort((a, b) => b.created - a.created).slice(0, 10);
  const leeches = all.filter(w => w.srs?.leech).slice(0, 6);
  const studyN = c.due + c.learn + c.newAvail;

  const homeDecksList = S.profile.decks
    .map(d => ({ d, st: deckStats('d:' + d.id) }))
    .filter(x => x.st.total)
    .sort((a, b) => b.st.todo - a.st.todo || (b.d.created || 0) - (a.d.created || 0))
    .slice(0, 6);

  const hkCardHtml = getHkHomeCardHtml();

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">{dateStr}</div>
          <h1>{greet}!</h1>
        </div>
        <div className="mobile-wallet">
          <span className="mw-streak">🔥 {currentStreak()}</span>
          <span className="mw-coins" style={{ color: 'var(--coin)' }}>
            {S.profile.coins} $
          </span>
          <a className="icon-btn" href="#prefs" aria-label="Cài đặt">
            ⚙
          </a>
          <a className="icon-btn" href="#library" aria-label="Thư viện">
            ☰
          </a>
        </div>
      </div>

      {!S.words.size && (
        <div className="card stack" style={{ gap: 16 }}>
          <h2 style={{ fontSize: 24 }}>Sổ từ vựng của riêng bạn, không giới hạn số từ</h2>
          <p className="muted" style={{ maxWidth: '62ch' }}>
            Gõ những từ bạn gặp ở bất kỳ đâu. AI sẽ tự tạo thẻ đầy đủ: phiên âm, nghĩa, câu ví dụ, từ đồng nghĩa, 10
            collocations, họ từ, cách dùng và mẹo nhớ. Sau đó app hẹn lịch ôn theo phương pháp lặp lại ngắt quãng và
            cho bạn luyện bằng trò chơi.
          </p>
          <div className="row">
            <a className="btn primary big" href="#add">
              ＋ Thêm từ đầu tiên
            </a>
            <button type="button" className="btn big" onClick={loadSample}>
              Dùng thử bộ mẫu (10 từ + 1 ngữ pháp + 1 cụm từ)
            </button>
          </div>
          <p className="notice info">
            Đã có dữ liệu từ bản cũ? Vào Cài đặt → “Khôi phục / gộp từ file” để chuyển sang. Muốn dùng chung trên điện
            thoại, iPad và máy tính, bật “Đồng bộ giữa các thiết bị” trong Cài đặt.
          </p>
        </div>
      )}

      <div className="hero">
        <section className="card today">
          <div className="row between">
            <h2 style={{ fontSize: 20 }}>Hôm nay</h2>
            <span className="small muted">{S.profile.settings.newPerDay} từ mới/ngày</span>
          </div>
          <div className="today-nums">
            <div className="n-due">
              <b>{c.due}</b>
              <span>cần ôn</span>
            </div>
            <div className="n-learn">
              <b>{c.learn}</b>
              <span>đang học</span>
            </div>
            <div className="n-new">
              <b>{c.newAvail}</b>
              <span>từ mới</span>
            </div>
          </div>
          <div className="row">
            {studyN ? (
              <a className="btn primary big" href="#study">
                Bắt đầu ôn tập · {studyN} thẻ
              </a>
            ) : (
              <span className="btn big" aria-disabled="true" style={{ cursor: 'default' }}>
                Đã xong lịch hôm nay ✓
              </span>
            )}
            <a className="btn big" href="#feed">
              📰 Lướt Bảng Tin
            </a>
            <a className="btn big" href="#games">
              Luyện bằng trò chơi
            </a>
          </div>
        </section>

        <section className="card ring-wrap">
          <GoalRing pct={done / goal} label="Mục tiêu ngày" />
          <div className="stack" style={{ gap: 4 }}>
            <b style={{ fontSize: 17 }}>Mục tiêu ngày</b>
            <span className="muted small num">
              {done} / {goal} lượt ôn &amp; trả lời
            </span>
            <span className="muted small">
              {t.goal ? 'Đã nhận thưởng +20 $ hôm nay' : 'Hoàn thành để nhận +20 $'}
            </span>
          </div>
        </section>
      </div>

      {hkCardHtml && (
        <div
          dangerouslySetInnerHTML={{
            __html: hkCardHtml || '',
          }}
        />
      )}

      <div className="kpis">
        <div className="kpi">
          <b>🔥 {currentStreak()}</b>
          <span>
            ngày liên tiếp{S.profile.freezes ? ` · ${S.profile.freezes} lá chắn` : ''}
          </span>
        </div>
        <div className="kpi">
          <b>{S.words.size}</b>
          <span>từ trong sổ</span>
        </div>
        <div className="kpi">
          <b>{c.mature}</b>
          <span>từ đã thuộc (≥ 21 ngày)</span>
        </div>
        <div className="kpi">
          <b style={{ color: 'var(--coin)' }}>{S.profile.coins} $</b>
          <span>xu tích luỹ</span>
        </div>
      </div>

      {homeDecksList.length > 0 && (
        <section className="stack">
          <div className="row between">
            <h3>Bộ từ của bạn</h3>
            <a className="small" href="#decks">
              Tất cả bộ &amp; folder
            </a>
          </div>
          <div className="mini-decks">
            {homeDecksList.map(({ d, st }) => (
              <button
                key={d.id}
                type="button"
                className="mini-deck"
                onClick={() => {
                  setScope('d:' + d.id);
                  location.hash = 'study';
                }}
              >
                <span className="dc-ic">{d.icon || '📘'}</span>
                <span className="md-t">
                  <b>{d.name}</b>
                  <span className="small muted num">
                    {st.total} từ · {st.pct}% đã thuộc
                  </span>
                </span>
                {st.todo ? (
                  <span className="badge">{st.todo}</span>
                ) : (
                  <span className="small" style={{ color: 'var(--ok)' }}>
                    ✓
                  </span>
                )}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="card ready">
        <div className="row between">
          <b>Ôn luyện bằng game</b>
          <span className="muted small num">
            <b>{rd.pct}%</b> khả năng nhớ trung bình · <b>{rd.n}</b> từ sẵn sàng
          </span>
        </div>
        <div className="progress">
          <i style={{ width: `${rd.pct}%` }} />
        </div>
      </section>

      <div className="grid2">
        <section className="card stack">
          <div className="row between">
            <h3>Từ mới thêm</h3>
            <a href="#library" className="small">
              Xem thư viện
            </a>
          </div>
          {recent.length ? (
            <div className="word-chips">
              {recent.map(w => (
                <button
                  key={w.id}
                  type="button"
                  className="wchip"
                  onClick={() => openWord(w.id)}
                >
                  <b>{w.word}</b>
                  <span>{(w.vi || '').split(';')[0]}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="muted">Chưa có từ nào.</p>
          )}
          {S.profile.inbox.length > 0 && (
            <a className="notice info" href="#add" style={{ textDecoration: 'none' }}>
              Hộp chờ có {S.profile.inbox.length} từ chưa tạo thẻ → Tạo ngay
            </a>
          )}
          {leeches.length > 0 && (
            <div className="stack" style={{ gap: 8 }}>
              <b className="small" style={{ color: 'var(--danger)' }}>
                Từ hay quên, nên thêm mẹo nhớ:
              </b>
              <div className="word-chips">
                {leeches.map(w => (
                  <button
                    key={w.id}
                    type="button"
                    className="wchip"
                    onClick={() => openWord(w.id)}
                  >
                    <b>{w.word}</b>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="card stack">
          <div className="row between">
            <h3>Học sao cho nhớ lâu</h3>
            <a className="small" href="#method">
              Xem nghiên cứu →
            </a>
          </div>
          {tips.map((tip, i) => (
            <div key={i} className="tip">
              <span className="tip-n">{i + 1}</span>
              <div>
                <b>{tip[0]}</b>
                <p className="muted small">{tip[1]}</p>
              </div>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
};
