import React from 'react';
import { tokenizeInlineTargets } from '../../core/feedEngine';
import type { FeedPost, WordItem } from '../../core/types';
import { PopoverAnchor } from '../AudioRepeatPopover';

interface ExploreProps {
  post: FeedPost;
  word: WordItem;
  spoilerOpen: boolean;
  onToggleSpoiler: (postId: string) => void;
  contextViOpen: boolean;
  onToggleContextVi: (postId: string) => void;
  contextLoading: boolean;
  contextError?: string;
  onRegenerateContext: (post: FeedPost, word: WordItem) => void;
  expandedCollocs: Record<string, boolean>;
  onToggleCollocRow: (postId: string, idx: number) => void;
  onToggleAllCollocs: (post: FeedPost) => void;
  reviewRevealed: boolean;
  onToggleReviewReveal: (postId: string) => void;
  onOpenWord: (wordId: string) => void;
  onOpenPopover: (anchor: PopoverAnchor) => void;
}

function openAnchorFromEl(
  el: HTMLElement,
  text: string,
  word: WordItem,
  onOpenPopover: (anchor: PopoverAnchor) => void,
) {
  const r = el.getBoundingClientRect();
  onOpenPopover({
    text,
    wordId: word.id,
    wordLabel: word.word,
    fromInlineWord: true,
    rect: { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width },
  });
}

export const FeedExploreFormats: React.FC<ExploreProps> = ({
  post,
  word,
  spoilerOpen,
  onToggleSpoiler,
  contextViOpen,
  onToggleContextVi,
  contextLoading,
  contextError,
  onRegenerateContext,
  expandedCollocs,
  onToggleCollocRow,
  onToggleAllCollocs,
  reviewRevealed,
  onToggleReviewReveal,
  onOpenWord,
  onOpenPopover,
}) => {
  /* ---- FORMAT 1: DISCOVERY ---- */
  if (post.type === 'discovery' && post.discovery) {
    const d = post.discovery;
    return (
      <div className="feed-fmt-discovery">
        <div className="feed-spotlight-word-row">
          <button
            type="button"
            className="feed-spotlight-word"
            onClick={() => onOpenWord(word.id)}
            title="Mở chi tiết thẻ từ"
          >
            {d.word}
          </button>
          <div className="feed-spotlight-badges">
            {d.pos && <span className="feed-chip-tag">{d.pos}</span>}
            {d.cefr && <span className="feed-chip-tag cefr">{d.cefr}</span>}
          </div>
        </div>

        {(d.ipa || d.ipaUs) && (
          <div className="feed-ipa-line">
            {d.ipa && <span>UK {d.ipa}</span>}
            {d.ipaUs && d.ipaUs !== d.ipa && <span>US {d.ipaUs}</span>}
          </div>
        )}

        {d.example && (
          <blockquote className="feed-quote-box">
            <p className="feed-quote-en">
              {tokenizeInlineTargets(d.example, [word]).map((tok, idx) =>
                tok.word ? (
                  <button
                    key={idx}
                    type="button"
                    className="inline-word"
                    data-popover-trigger="1"
                    onClick={e => openAnchorFromEl(e.currentTarget, tok.word!.word, tok.word!, onOpenPopover)}
                    title={`Nghe & lặp “${tok.word.word}”`}
                  >
                    {tok.text}
                  </button>
                ) : (
                  <React.Fragment key={idx}>{tok.text}</React.Fragment>
                ),
              )}
            </p>
            {spoilerOpen && d.exampleVi && <p className="feed-quote-vi">{d.exampleVi}</p>}
          </blockquote>
        )}

        {!d.example && d.defEn && <p className="feed-def-en">{d.defEn}</p>}

        <button
          type="button"
          className={`spoiler-blur ${spoilerOpen ? 'revealed' : ''}`}
          onClick={() => onToggleSpoiler(post.postId)}
          aria-expanded={spoilerOpen}
        >
          <span className="spoiler-hint">{spoilerOpen ? 'Nghĩa:' : 'Chạm để mở nghĩa:'}</span>
          <span className="spoiler-val">{d.vi}</span>
        </button>
      </div>
    );
  }

  /* ---- FORMAT 4: MICRO CONTEXT ---- */
  if (post.type === 'micro_context' && post.microContext) {
    const mc = post.microContext;
    return (
      <div className="feed-fmt-context">
        <div className="feed-context-headword-bar">
          <button type="button" className="feed-inline-title-btn" onClick={() => onOpenWord(word.id)}>
            {word.word}
          </button>
          {word.ipa && <span className="feed-ipa-inline">{word.ipa}</span>}
          {mc.source === 'ai' && <span className="feed-chip-tag accent">Gemini AI</span>}
        </div>

        <p className="feed-body-text">
          {tokenizeInlineTargets(mc.text, [word]).map((tok, idx) =>
            tok.word ? (
              <button
                key={idx}
                type="button"
                className="inline-word"
                data-popover-trigger="1"
                onClick={e => openAnchorFromEl(e.currentTarget, tok.word!.word, tok.word!, onOpenPopover)}
                title={`Nghe & lặp “${tok.word.word}”`}
              >
                {tok.text}
              </button>
            ) : (
              <React.Fragment key={idx}>{tok.text}</React.Fragment>
            ),
          )}
        </p>

        {contextViOpen && mc.vi && (
          <div className="feed-translation-box">
            <span className="feed-translation-lbl">Bản dịch:</span> {mc.vi}
          </div>
        )}

        {contextError && (
          <div className="feed-inline-error" role="alert">
            {contextError}
          </div>
        )}

        <div className="feed-context-tools">
          <button
            type="button"
            className={`btn sm ${contextViOpen ? 'primary' : ''}`}
            onClick={() => onToggleContextVi(post.postId)}
          >
            {contextViOpen ? 'Ẩn bản dịch' : '🌐 Dịch câu'}
          </button>
          <button
            type="button"
            className="btn sm"
            disabled={contextLoading}
            onClick={() => onRegenerateContext(post, word)}
          >
            {contextLoading ? (
              <>
                <span className="spin" aria-hidden="true" /> Đang tạo ví dụ…
              </>
            ) : (
              '✨ Đổi ví dụ khác'
            )}
          </button>
        </div>
      </div>
    );
  }

  /* ---- FORMAT 5: COLLOCATION DISCOVERY ---- */
  if (post.type === 'collocation' && post.collocation) {
    const rows = post.collocation.rows;
    const allOpen = rows.length > 0 && rows.every((_, idx) => Boolean(expandedCollocs[`${post.postId}:${idx}`]));

    return (
      <div className="feed-fmt-colloc">
        <div className="feed-colloc-top">
          <div>
            <button type="button" className="feed-inline-title-btn" onClick={() => onOpenWord(word.id)}>
              {word.word}
            </button>
            {word.pos && <span className="feed-meta-inline"> · {word.pos}</span>}
          </div>
          {rows.length > 1 && (
            <button type="button" className="btn sm ghost" onClick={() => onToggleAllCollocs(post)}>
              {allOpen ? 'Thu gọn' : 'Mở tất cả'}
            </button>
          )}
        </div>

        <div className="colloc-news-table">
          {rows.map((row, idx) => {
            const isOpen = Boolean(expandedCollocs[`${post.postId}:${idx}`]);
            return (
              <button
                key={idx}
                type="button"
                className={`colloc-news-row ${isOpen ? 'open' : ''}`}
                aria-expanded={isOpen}
                onClick={() => onToggleCollocRow(post.postId, idx)}
              >
                <div className="colloc-news-head">
                  <div className="colloc-en-wrap">
                    <span className="colloc-en">{row.en}</span>
                    {row.pat && <span className="feed-chip-tag">{row.pat}</span>}
                    {row.diff && (
                      <span className="diff" title={row.note || 'Dịch từng chữ từ tiếng Việt sẽ sai'}>
                        ≠ TV
                      </span>
                    )}
                  </div>
                  <span className="small muted" aria-hidden="true">
                    {isOpen ? '▾' : '▸'}
                  </span>
                </div>
                {isOpen ? (
                  <div className="colloc-news-vi">
                    <div>{row.vi}</div>
                    {row.diff && row.note && <div className="colloc-note">Lưu ý: {row.note}</div>}
                  </div>
                ) : (
                  <span className="colloc-tap-hint">Chạm để mở nghĩa cụm từ</span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  /* ---- FORMAT 6: WORD COMPARISON ---- */
  if (post.type === 'comparison' && post.comparison) {
    const c = post.comparison;
    return (
      <div className="feed-fmt-comparison">
        <div className="feed-cmp-grid">
          <div className="feed-cmp-col primary">
            <div className="feed-cmp-label">Từ khóa chính</div>
            <button type="button" className="feed-inline-title-btn" onClick={() => onOpenWord(word.id)}>
              {c.word}
            </button>
            <div className="feed-cmp-meta">
              {[c.pos, c.register].filter(Boolean).join(' · ')}
            </div>
            <div className="feed-cmp-vi">{c.vi}</div>
            {c.defEn && <p className="feed-cmp-def">{c.defEn}</p>}
          </div>

          <div className="feed-cmp-col">
            {c.synonyms.length > 0 && (
              <div className="feed-cmp-group">
                <div className="feed-cmp-label">Đồng nghĩa (Synonyms)</div>
                <div className="feed-cmp-chips">
                  {c.synonyms.map(s => (
                    <span key={s} className="feed-cmp-chip syn">
                      {s}
                    </span>
                  ))}
                </div>
                {c.synonymSentences.length > 0 && (
                  <ul className="feed-cmp-examples">
                    {c.synonymSentences.slice(0, 2).map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {c.antonyms.length > 0 && (
              <div className="feed-cmp-group">
                <div className="feed-cmp-label">Trái nghĩa (Antonyms)</div>
                <div className="feed-cmp-chips">
                  {c.antonyms.map(a => (
                    <span key={a} className="feed-cmp-chip ant">
                      ≠ {a}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {c.family.length > 0 && (
              <div className="feed-cmp-group">
                <div className="feed-cmp-label">Họ từ (Word Family)</div>
                <ul className="feed-cmp-family">
                  {c.family.slice(0, 4).map((f, i) => (
                    <li key={i}>
                      <b>{f.w}</b> {f.pos ? <span className="muted">({f.pos})</span> : null}
                      {f.vi ? ` — ${f.vi}` : ''}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  /* ---- FORMAT 10: SMART REVIEW ---- */
  if (post.type === 'smart_review' && post.smartReview) {
    const r = post.smartReview;
    return (
      <div className="feed-fmt-review">
        <div className="feed-review-top">
          <span className="feed-review-prompt">{r.promptQuestion}</span>
          {r.retrievabilityPct !== null && (
            <span className="feed-chip-tag num">Độ nhớ ~{r.retrievabilityPct}%</span>
          )}
        </div>

        <div className="feed-review-target">
          <button type="button" className="feed-spotlight-word" onClick={() => onOpenWord(word.id)}>
            {r.word}
          </button>
          <div className="feed-ipa-line">
            {r.ipa && <span>{r.ipa}</span>}
            {r.pos && <span>· {r.pos}</span>}
          </div>
        </div>

        {!reviewRevealed ? (
          <button
            type="button"
            className="feed-reveal-btn"
            onClick={() => onToggleReviewReveal(post.postId)}
          >
            👁 Tự nhớ trong đầu rồi chạm để kiểm tra đáp án
          </button>
        ) : (
          <div className="feed-review-answer">
            <div className="feed-review-vi">{r.vi}</div>
            {r.example && (
              <div className="feed-review-ex">
                <p>{r.example}</p>
                {r.exampleVi && <p className="muted small">{r.exampleVi}</p>}
              </div>
            )}
            {r.mySentence && (
              <div className="feed-review-tip">
                <b>Câu của bạn:</b> {r.mySentence}
              </div>
            )}
            {r.memoryTip && (
              <div className="feed-review-tip">
                <b>Mẹo nhớ:</b> {r.memoryTip}
              </div>
            )}
            <p className="feed-review-cta-hint">
              Chọn <b>👍 Đã nhớ</b> hoặc <b>🔁 Nhắc lại</b> ở thanh bên dưới để cập nhật FSRS.
            </p>
          </div>
        )}
      </div>
    );
  }

  return null;
};
