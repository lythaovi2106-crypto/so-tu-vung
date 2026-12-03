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
  onLookupText: (text: string, sentence: string) => void;
}

const COMMON_CONTEXT_WORDS = new Set(
  'about after again all also am an and are as at be been before being between both but by can could did do does doing down during each few for from further had has have having he her here hers herself him himself his how i if in into is it its itself just me more most my myself no nor not of off on once only or other our ours ourselves out over own same she should so some such than that the their theirs them themselves then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours yourself yourselves'.split(' '),
);

function renderContextText(
  sentence: string,
  word: WordItem,
  onOpenPopover: (anchor: PopoverAnchor) => void,
  onLookupText: (text: string, sentence: string) => void,
): React.ReactNode[] {
  return tokenizeInlineTargets(sentence, [word]).flatMap((token, tokenIndex) => {
    if (token.word) {
      return [
        <button
          key={`target-${tokenIndex}`}
          type="button"
          className="inline-word font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 px-1 py-0.5 rounded mx-0.5 hover:underline"
          data-popover-trigger="1"
          onClick={event =>
            openAnchorFromEl(
              event.currentTarget,
              token.word!.word,
              token.word!,
              onOpenPopover,
            )
          }
          title={`Nghe & lặp “${token.word.word}”`}
        >
          {token.text}
        </button>,
      ];
    }

    return token.text
      .split(/([A-Za-z]+(?:['’-][A-Za-z]+)*)/g)
      .map((part, partIndex) => {
        const normalized = part.toLowerCase();
        if (
          /^[A-Za-z]+(?:['’-][A-Za-z]+)*$/.test(part) &&
          part.length >= 3 &&
          !COMMON_CONTEXT_WORDS.has(normalized)
        ) {
          return (
            <button
              key={`lookup-${tokenIndex}-${partIndex}`}
              type="button"
              className="feed-lookup-word"
              onClick={() => onLookupText(part, sentence)}
              title={`Tra nghĩa AI của “${part}”`}
            >
              {part}
            </button>
          );
        }
        return (
          <React.Fragment key={`text-${tokenIndex}-${partIndex}`}>
            {part}
          </React.Fragment>
        );
      });
  });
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
  onLookupText,
}) => {
  const [selectedChoice, setSelectedChoice] = React.useState<string | null>(null);
  const [audioRate, setAudioRate] = React.useState<0.8 | 1.0>(1.0);
  const [isPlaying, setIsPlaying] = React.useState(false);

  const mcText = post.microContext?.text || '';

  React.useEffect(() => {
    setSelectedChoice(null);
  }, [post.postId, mcText]);

  const sentences = React.useMemo(() => {
    if (!mcText) return [];
    const parts = mcText.split(/(?<=[.!?])\s+/).filter(Boolean);
    return parts.length >= 3 ? parts : [mcText];
  }, [mcText]);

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
              {renderContextText(d.example, word, onOpenPopover, onLookupText)}
            </p>
            {spoilerOpen && d.exampleVi && <p className="feed-quote-vi">{d.exampleVi}</p>}
          </blockquote>
        )}

        {d.grammarCore && (
          <div className="p-3 bg-gray-50 dark:bg-gray-800/50 rounded-xl text-sm">
            <span className="font-semibold text-xs text-gray-500 uppercase tracking-wider block mb-1">
              🧩 Cốt lõi ngữ pháp
            </span>
            <div>{d.grammarCore}</div>
            {d.grammarForms?.map((form, idx) => (
              <div key={`${form.label}-${idx}`} className="mt-2">
                <b>{form.label}:</b> {form.formula}
              </div>
            ))}
          </div>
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

  /* ---- FORMAT 4: CONTEXT LEARNING 2.0 ---- */
  if (post.type === 'micro_context' && post.microContext) {
    const mc = post.microContext;

    const handleListenSentence = (sentenceText: string) => {
      setIsPlaying(true);
      import('../../core/speech').then(({ RepeatController }) => {
        RepeatController.speakOnce(sentenceText, audioRate, word.id);
        setTimeout(() => setIsPlaying(false), 2500);
      });
    };

    const handleListenFull = () => {
      setIsPlaying(true);
      import('../../core/speech').then(({ RepeatController }) => {
        RepeatController.speakOnce(mc.text, audioRate, word.id);
        setTimeout(() => setIsPlaying(false), 4000);
      });
    };

    const handleStop = () => {
      setIsPlaying(false);
      import('../../core/speech').then(({ RepeatController }) => {
        RepeatController.stop();
      });
    };

    return (
      <div className="feed-fmt-context p-4 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="font-bold text-lg text-blue-600 dark:text-blue-400 hover:underline"
              onClick={() => onOpenWord(word.id)}
            >
              {word.word}
            </button>
            {word.ipa && <span className="text-sm font-mono text-gray-500">[{word.ipa}]</span>}
          </div>
          <span className="px-2 py-0.5 text-xs bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 rounded font-medium">
            Context Learning 2.0
          </span>
        </div>

        {/* Listening Control Bar */}
        <div className="flex items-center flex-wrap gap-2 p-2 bg-gray-50 dark:bg-gray-800/60 rounded-xl border border-gray-200 dark:border-gray-700">
          <button
            type="button"
            className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-semibold hover:bg-blue-500 transition shadow-sm"
            onClick={handleListenFull}
          >
            {isPlaying ? '🔊 Đang phát…' : '🔊 Nghe cả đoạn'}
          </button>
          <button
            type="button"
            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition border ${
              audioRate === 0.8
                ? 'bg-blue-50 dark:bg-blue-900/40 border-blue-500 text-blue-600 dark:text-blue-300'
                : 'bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600'
            }`}
            onClick={() => setAudioRate(r => (r === 0.8 ? 1.0 : 0.8))}
          >
            Tốc độ: {audioRate}x
          </button>
          <button
            type="button"
            className="px-3 py-1.5 bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-lg text-xs font-semibold hover:bg-gray-300 transition"
            onClick={handleStop}
          >
            ⏹ Dừng
          </button>
        </div>

        {/* Context Story Sentences */}
        <div className="space-y-2">
          {sentences.map((sent, sIdx) => (
            <div
              key={sIdx}
              className="flex items-start justify-between gap-3 p-3 bg-white dark:bg-gray-900/50 rounded-xl border border-gray-200/80 dark:border-gray-800 shadow-sm"
            >
              <p className="text-base leading-relaxed flex-1">
                {renderContextText(sent, word, onOpenPopover, onLookupText)}
              </p>
              <button
                type="button"
                className="px-2 py-1 bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 rounded text-xs hover:bg-blue-50 dark:hover:bg-blue-900/30 shrink-0"
                onClick={() => handleListenSentence(sent)}
                title="Nghe câu này (lặp lại)"
              >
                ▶ Lặp câu
              </button>
            </div>
          ))}
        </div>

        {/* Vocabulary in Context Quiz */}
        {mc.quiz && (
          <div className="p-4 bg-gray-50 dark:bg-gray-800/40 rounded-xl border border-gray-200 dark:border-gray-700 space-y-3">
            <div className="font-semibold text-sm">🧠 Vocabulary in Context Quiz</div>
            <div className="text-sm font-medium">{mc.quiz.q}</div>
            <div className="space-y-2">
              {mc.quiz.options.map((opt, oIdx) => {
                const isSelected = selectedChoice === opt.label;
                const isCorrectOpt = opt.isCorrect;
                let btnCls =
                  'bg-white dark:bg-gray-700 border-gray-200 dark:border-gray-600 text-gray-800 dark:text-gray-200';
                if (selectedChoice) {
                  if (isCorrectOpt) {
                    btnCls =
                      'bg-green-100 dark:bg-green-900/50 border-green-500 text-green-800 dark:text-green-200 font-bold';
                  } else if (isSelected && !isCorrectOpt) {
                    btnCls = 'bg-red-100 dark:bg-red-900/50 border-red-500 text-red-800 dark:text-red-200';
                  }
                }
                return (
                  <button
                    key={oIdx}
                    type="button"
                    disabled={Boolean(selectedChoice)}
                    className={`w-full text-left px-3 py-2.5 rounded-lg border text-sm transition ${btnCls}`}
                    onClick={() => {
                      if (!selectedChoice) {
                        setSelectedChoice(opt.label);
                        import('../../core/speech').then(({ Sfx }) => {
                          Sfx.play(opt.isCorrect ? 'ok' : 'bad');
                        });
                        import('../../core/feedEngine').then(({ FeedState }) => {
                          FeedState.incrementSessionReviewed();
                        });
                      }
                    }}
                  >
                    {String.fromCharCode(65 + oIdx)}. {opt.label}
                  </button>
                );
              })}
            </div>
            {selectedChoice && (
              <div className="mt-3 p-3 bg-blue-50 dark:bg-blue-900/30 rounded-lg text-sm text-blue-900 dark:text-blue-200 space-y-1">
                <div>
                  <b>Giải thích ngắn:</b> {mc.quiz.explain}
                </div>
                {mc.vi && (
                  <div className="text-xs opacity-80">
                    <b>Bản dịch toàn đoạn:</b> {mc.vi}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Expandable Translation, Collocations & Grammar */}
        <div className="space-y-2 pt-2 border-t border-gray-200 dark:border-gray-700">
          {mc.vi && (
            <div className="p-3 bg-gray-50 dark:bg-gray-800/50 rounded-xl text-sm">
              <button
                type="button"
                className="w-full flex items-center justify-between font-semibold text-xs text-gray-500 uppercase tracking-wider"
                onClick={() => onToggleContextVi(post.postId)}
              >
                <span>🌐 Dịch toàn đoạn</span>
                <span>{contextViOpen ? '▾' : '▸'}</span>
              </button>
              {contextViOpen && <div className="mt-1.5">{mc.vi}</div>}
            </div>
          )}

          {mc.collocations && mc.collocations.length > 0 && (
            <div className="p-3 bg-gray-50 dark:bg-gray-800/50 rounded-xl text-sm">
              <span className="font-semibold text-xs text-gray-500 uppercase tracking-wider block mb-1">
                🔗 Phân tích từ khóa / Collocations
              </span>
              <div className="space-y-1">
                {mc.collocations.map((c, cIdx) => (
                  <div key={cIdx} className="flex items-center justify-between text-xs">
                    <span className="font-medium text-blue-600 dark:text-blue-400">{c.en}</span>
                    <span className="text-gray-600 dark:text-gray-300">{c.vi}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {mc.grammarNote && (
            <div className="p-3 bg-gray-50 dark:bg-gray-800/50 rounded-xl text-sm">
              <span className="font-semibold text-xs text-gray-500 uppercase tracking-wider block mb-1">
                🧩 Phân tích ngữ pháp
              </span>
              <div className="text-sm">{mc.grammarNote}</div>
            </div>
          )}
        </div>

        {contextError && (
          <div className="p-3 bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-300 rounded-xl text-sm flex items-center justify-between">
            <span>{contextError}</span>
            <button
              type="button"
              className="px-3 py-1 bg-red-600 text-white rounded-lg text-xs font-semibold hover:bg-red-500 transition"
              onClick={() => onRegenerateContext(post, word)}
            >
              Thử lại
            </button>
          </div>
        )}

        <div className="flex justify-end pt-2">
          <button
            type="button"
            className="px-4 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-xl text-sm font-semibold hover:opacity-90 transition shadow-md flex items-center gap-2"
            disabled={contextLoading}
            onClick={() => onRegenerateContext(post, word)}
          >
            {contextLoading ? (
              <>
                <span className="spin inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />{' '}
                Đang đổi ngữ cảnh…
              </>
            ) : (
              '✨ Đổi ngữ cảnh'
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
                ) : null}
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
            <div className="feed-cmp-meta">{[c.pos, c.register].filter(Boolean).join(' · ')}</div>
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