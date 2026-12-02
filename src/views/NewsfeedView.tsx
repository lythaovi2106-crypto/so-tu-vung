import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AudioRepeatPopover, type PopoverAnchor } from '../components/AudioRepeatPopover';
import { type PostRatingStatus } from '../components/feed/FeedActionBar';
import { FeedHeader } from '../components/feed/FeedHeader';
import { FeedPostCard } from '../components/feed/FeedPostCard';
import { checkFillBlankAnswer } from '../components/feed/FeedQuizFormats';
import { aiContextPack, aiOn } from '../core/ai';
import {
  FeedState,
  countAvailableSessionPosts,
  generateFeedBatch,
} from '../core/feedEngine';
import { RepeatController, Sfx } from '../core/speech';
import {
  S,
  loadSample,
  openWord,
  persistWord,
  toast,
  useStoreTick,
} from '../core/store';
import type {
  FeedChoiceOption,
  FeedFilter,
  FeedNavMode,
  FeedPost,
  WordItem,
} from '../core/types';

const BATCH_SIZE = 6;

export const NewsfeedView: React.FC = () => {
  useStoreTick();

  const [navMode, setNavMode] = useState<FeedNavMode>('foryou');
  const [filter, setFilter] = useState<FeedFilter>('all');
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [exhausted, setExhausted] = useState<boolean>(false);
  const [sessionReviewed, setSessionReviewed] = useState<number>(() => FeedState.sessionReviewed);
  const [popover, setPopover] = useState<PopoverAnchor | null>(null);
  const [repeatActive, setRepeatActive] = useState<boolean>(() => RepeatController.getState().active);
  const [activeAudioPostId, setActiveAudioPostId] = useState<string | null>(null);

  // Per-post interactive states
  const [revealedSpoilers, setRevealedSpoilers] = useState<Record<string, boolean>>({});
  const [contextViOpen, setContextViOpen] = useState<Record<string, boolean>>({});
  const [contextLoading, setContextLoading] = useState<Record<string, boolean>>({});
  const [contextErrors, setContextErrors] = useState<Record<string, string>>({});
  const [expandedCollocs, setExpandedCollocs] = useState<Record<string, boolean>>({});
  const [reviewRevealed, setReviewRevealed] = useState<Record<string, boolean>>({});
  const [choiceAnswers, setChoiceAnswers] = useState<Record<string, string>>({});
  const [fillInputs, setFillInputs] = useState<Record<string, string>>({});
  const [fillSubmitted, setFillSubmitted] = useState<
    Record<string, { value: string; isCorrect: boolean }>
  >({});
  const [mistakeAnswers, setMistakeAnswers] = useState<Record<string, number>>({});
  const [audioRates, setAudioRates] = useState<Record<string, 0.8 | 1.0>>({});
  const [audioTargets, setAudioTargets] = useState<Record<string, 'word' | 'example'>>({});
  const [ratingStatus, setRatingStatus] = useState<Record<string, PostRatingStatus>>({});
  const [ratingBusy, setRatingBusy] = useState<Record<string, boolean>>({});
  const [feedbackBanner, setFeedbackBanner] = useState<Record<string, string>>({});

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const prevWordCountRef = useRef<number>(S.words.size);
  const autoGenAttemptedRef = useRef<Set<string>>(new Set());

  const resetAndGenerate = useCallback((nextFilter: FeedFilter, nextNav: FeedNavMode) => {
    RepeatController.stop();
    setActiveAudioPostId(null);
    setPopover(null);
    autoGenAttemptedRef.current.clear();
    FeedState.refreshSession();
    const res = generateFeedBatch([], nextFilter, BATCH_SIZE, nextNav);
    setPosts(res.posts);
    setExhausted(res.exhausted);
    setRevealedSpoilers({});
    setContextViOpen({});
    setContextLoading({});
    setContextErrors({});
    setExpandedCollocs({});
    setReviewRevealed({});
    setChoiceAnswers({});
    setFillInputs({});
    setFillSubmitted({});
    setMistakeAnswers({});
    setRatingStatus({});
    setRatingBusy({});
    setFeedbackBanner({});
  }, []);

  // Initialize feed on mount and when filter/navMode changes
  useEffect(() => {
    resetAndGenerate(filter, navMode);
  }, [filter, navMode, resetAndGenerate]);

  // React to vocabulary database going from empty -> populated (e.g. loadSample) or deletions
  const totalWords = S.words.size;
  useEffect(() => {
    const prev = prevWordCountRef.current;
    prevWordCountRef.current = totalWords;
    if (prev === 0 && totalWords > 0) {
      resetAndGenerate(filter, navMode);
    } else if (totalWords < prev) {
      setPosts(curr => curr.filter(p => S.words.has(p.wordId)));
    }
  }, [totalWords, filter, navMode, resetAndGenerate]);

  useEffect(() => {
    const unsubFeed = FeedState.subscribe(() => {
      setSessionReviewed(FeedState.sessionReviewed);
    });
    const unsubRepeat = RepeatController.subscribe(st => {
      setRepeatActive(st.active);
      if (!st.active) {
        setActiveAudioPostId(null);
      }
    });
    return () => {
      unsubFeed();
      unsubRepeat();
    };
  }, []);

  useEffect(() => {
    return () => {
      RepeatController.stop();
    };
  }, []);

  const loadMore = useCallback(() => {
    if (exhausted) return;
    setPosts(prev => {
      const res = generateFeedBatch(prev, filter, BATCH_SIZE, navMode);
      setExhausted(res.exhausted);
      return res.posts.length ? [...prev, ...res.posts] : prev;
    });
  }, [exhausted, filter, navMode]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || exhausted || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      entries => {
        if (entries.some(e => e.isIntersecting)) {
          loadMore();
        }
      },
      { rootMargin: '280px 0px' },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [loadMore, exhausted, posts.length]);

  const availableCount = useMemo(
    () => countAvailableSessionPosts(filter, navMode),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filter, navMode, totalWords, posts.length, sessionReviewed],
  );

  const closePopover = useCallback(() => {
    setPopover(null);
  }, []);

  const openPopover = useCallback((anchor: PopoverAnchor) => {
    setActiveAudioPostId(null);
    setPopover(anchor);
  }, []);

  const handleStopAudio = useCallback(() => {
    RepeatController.stop();
    setActiveAudioPostId(null);
  }, []);

  const handlePlayAudio = useCallback(
    (post: FeedPost, target: 'word' | 'example', rate: 0.8 | 1.0) => {
      const text =
        target === 'example' && post.exampleAudioText ? post.exampleAudioText : post.audioText;
      if (!text) return;

      const cur = RepeatController.getState();
      if (cur.active && activeAudioPostId === post.postId && cur.text === text) {
        RepeatController.stop();
        setActiveAudioPostId(null);
        return;
      }

      setPopover(null);
      setActiveAudioPostId(post.postId);
      RepeatController.speakOnce(text, rate, post.wordId);
    },
    [activeAudioPostId],
  );

  const handleToggleRate = useCallback((postId: string) => {
    setAudioRates(prev => ({
      ...prev,
      [postId]: prev[postId] === 0.8 ? 1.0 : 0.8,
    }));
  }, []);

  const handleToggleAudioTarget = useCallback((postId: string) => {
    setAudioTargets(prev => ({
      ...prev,
      [postId]: prev[postId] === 'example' ? 'word' : 'example',
    }));
  }, []);

  const handleToggleStar = useCallback((w: WordItem) => {
    w.starred = !w.starred;
    persistWord(w);
    toast(w.starred ? `Đã ghim ★ “${w.word}”.` : `Đã bỏ ghim “${w.word}”.`);
  }, []);

  const handleRemember = useCallback((post: FeedPost, w: WordItem) => {
    if (FeedState.isPostRated(post.postId)) return;
    setRatingBusy(prev => ({ ...prev, [post.postId]: true }));
    try {
      const updated = FeedState.markRemembered(w.id, post.postId);
      if (updated) {
        Sfx.play('ok');
        setRatingStatus(prev => ({ ...prev, [post.postId]: 'remembered' }));
        setFeedbackBanner(prev => ({
          ...prev,
          [post.postId]: `👍 Đã ghi nhận nhớ “${w.word}” — cập nhật lịch FSRS (Good).`,
        }));
        toast(`Đã nhớ “${w.word}” — giãn lịch ôn FSRS.`, 'ok');
      }
    } finally {
      setRatingBusy(prev => ({ ...prev, [post.postId]: false }));
    }
  }, []);

  const handleFuzzy = useCallback((post: FeedPost, w: WordItem) => {
    if (FeedState.isPostRated(post.postId)) return;
    setRatingBusy(prev => ({ ...prev, [post.postId]: true }));
    try {
      const updated = FeedState.markFuzzy(w.id, post.type, post.postId);
      if (updated) {
        setRatingStatus(prev => ({ ...prev, [post.postId]: 'fuzzy' }));
        setFeedbackBanner(prev => ({
          ...prev,
          [post.postId]: `🔁 Đã đưa “${w.word}” vào hàng đợi nhắc lại sau 3–5 bài dưới định dạng khác.`,
        }));
        toast(`Sẽ nhắc lại “${w.word}” ngay trên bảng tin.`, 'ok');
      }
    } finally {
      setRatingBusy(prev => ({ ...prev, [post.postId]: false }));
    }
  }, []);

  const handleSelectChoice = useCallback((postId: string, opt: FeedChoiceOption) => {
    setChoiceAnswers(prev => {
      if (prev[postId]) return prev;
      Sfx.play(opt.isCorrect ? 'ok' : 'bad');
      FeedState.incrementSessionReviewed();
      return { ...prev, [postId]: opt.label };
    });
  }, []);

  const handleFillInputChange = useCallback((postId: string, val: string) => {
    setFillInputs(prev => ({ ...prev, [postId]: val }));
  }, []);

  const handleFillSubmit = useCallback(
    (post: FeedPost) => {
      const val = (fillInputs[post.postId] || '').trim();
      if (!val || fillSubmitted[post.postId]) return;
      const isCorrect = checkFillBlankAnswer(post, val);
      Sfx.play(isCorrect ? 'ok' : 'bad');
      FeedState.incrementSessionReviewed();
      setFillSubmitted(prev => ({
        ...prev,
        [post.postId]: { value: val, isCorrect },
      }));
    },
    [fillInputs, fillSubmitted],
  );

  const handleSelectMistake = useCallback((postId: string, idx: number, isCorrect: boolean) => {
    setMistakeAnswers(prev => {
      if (typeof prev[postId] === 'number') return prev;
      Sfx.play(isCorrect ? 'ok' : 'bad');
      FeedState.incrementSessionReviewed();
      return { ...prev, [postId]: idx };
    });
  }, []);

  const handleRegenerateContext = useCallback(async (post: FeedPost, w: WordItem, silent = false) => {
    setContextLoading(prev => ({ ...prev, [post.postId]: true }));
    setContextErrors(prev => {
      const next = { ...prev };
      delete next[post.postId];
      return next;
    });
    try {
      const pack = await aiContextPack(w, { previousText: post.microContext?.text });
      const q0 = pack.questions[0];
      setPosts(prev =>
        prev.map(p =>
          p.postId === post.postId && p.microContext
            ? {
                ...p,
                exampleAudioText: pack.text,
                microContext: {
                  ...p.microContext,
                  text: pack.text,
                  textVi: pack.vi,
                  vi: pack.vi || p.microContext.vi,
                  source: 'ai',
                  variantIdx: p.microContext.variantIdx + 1,
                  grammarNote: pack.grammarNote || p.microContext.grammarNote,
                  quiz: q0
                    ? {
                        q: q0.q,
                        options: (q0.options || []).map(optLabel => ({
                          label: optLabel,
                          isCorrect: optLabel === q0.answer,
                        })),
                        answer: q0.answer,
                        explain: q0.explain || '',
                      }
                    : p.microContext.quiz,
                },
              }
            : p,
        ),
      );
      if (!silent) {
        toast(`Đã tạo ngữ cảnh mới cho “${w.word}”.`, 'ok');
      }
    } catch (err: any) {
      const msg = err?.message || 'Chưa gọi được Gemini API. Hãy kiểm tra cấu hình AI trong Cài đặt.';
      setContextErrors(prev => ({ ...prev, [post.postId]: msg }));
    } finally {
      setContextLoading(prev => ({ ...prev, [post.postId]: false }));
    }
  }, []);

  // Tự động gọi AI tạo đoạn truyện ngữ cảnh 3-5 câu cho thẻ micro_context mới xuất hiện
  useEffect(() => {
    if (!aiOn()) return;
    const isAnyLoading = Object.values(contextLoading).some(Boolean);
    if (isAnyLoading) return;

    const pendingPost = posts.find(
      p =>
        p.type === 'micro_context' &&
        p.microContext?.source !== 'ai' &&
        !autoGenAttemptedRef.current.has(p.postId),
    );
    if (!pendingPost) return;

    const w = S.words.get(pendingPost.wordId);
    if (!w) return;

    autoGenAttemptedRef.current.add(pendingPost.postId);
    handleRegenerateContext(pendingPost, w, true);
  }, [posts, contextLoading, handleRegenerateContext]);

  const handleToggleSpoiler = useCallback((postId: string) => {
    setRevealedSpoilers(prev => ({ ...prev, [postId]: !prev[postId] }));
  }, []);

  const handleToggleContextVi = useCallback((postId: string) => {
    setContextViOpen(prev => ({ ...prev, [postId]: !prev[postId] }));
  }, []);

  const handleToggleCollocRow = useCallback((postId: string, idx: number) => {
    const key = `${postId}:${idx}`;
    setExpandedCollocs(prev => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handleToggleAllCollocs = useCallback(
    (post: FeedPost) => {
      const rows = post.collocation?.rows || [];
      if (!rows.length) return;
      const allOpen = rows.every((_, idx) => Boolean(expandedCollocs[`${post.postId}:${idx}`]));
      setExpandedCollocs(prev => {
        const next = { ...prev };
        rows.forEach((_, idx) => {
          next[`${post.postId}:${idx}`] = !allOpen;
        });
        return next;
      });
    },
    [expandedCollocs],
  );

  const handleToggleReviewReveal = useCallback((postId: string) => {
    setReviewRevealed(prev => ({ ...prev, [postId]: !prev[postId] }));
  }, []);

  const handleRefresh = useCallback(() => {
    resetAndGenerate(filter, navMode);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [filter, navMode, resetAndGenerate]);

  const emptyMessage = useMemo(() => {
    if (navMode === 'review') {
      return {
        title: 'Chưa có từ nào cần ôn tập trong bộ lọc này',
        desc: 'Tab Ôn tập hiển thị các từ bạn đã bắt đầu học hoặc đến hạn FSRS. Hãy học vài từ mới ở tab Khám phá hoặc Dành cho bạn nhé.',
      };
    }
    if (filter === 'due') {
      return {
        title: 'Không có từ nào đến hạn ôn tập hôm nay',
        desc: 'Tuyệt vời! Bạn có thể chuyển sang “Tất cả” hoặc tab “Khám phá” để tiếp tục lướt bảng tin.',
      };
    }
    if (filter === 'starred') {
      return {
        title: 'Chưa có từ nào được ghim quan trọng',
        desc: 'Hãy bấm nút ☆ Ghim trên bài đăng bất kỳ để gom những từ ưu tiên vào đây.',
      };
    }
    if (filter === 'hard') {
      return {
        title: 'Chưa có từ hay quên nào',
        desc: 'Các từ có số lần quên cao hoặc được đánh dấu 🔁 Nhắc lại sẽ tự động xuất hiện ở mục này.',
      };
    }
    if (filter === 'quiz' || navMode === 'challenge') {
      return {
        title: 'Chưa đủ dữ liệu thật để tạo thử thách',
        desc: 'Cần thêm ít nhất 3 từ cùng từ loại hoặc thẻ có câu ví dụ / lỗi sai hợp lệ để tạo quiz mà không sinh dữ liệu giả.',
      };
    }
    return {
      title: 'Không có bài đăng hợp lệ khớp bộ lọc',
      desc: 'Thử chuyển sang bộ lọc “Tất cả” hoặc tab “Dành cho bạn”.',
    };
  }, [filter, navMode]);

  return (
    <div className="feed-page">
      <FeedHeader
        navMode={navMode}
        filter={filter}
        availableCount={availableCount}
        visibleCount={posts.length}
        sessionReviewed={sessionReviewed}
        repeatActive={repeatActive}
        onNavChange={setNavMode}
        onFilterChange={setFilter}
        onRefresh={handleRefresh}
        onStopAudio={handleStopAudio}
      />

      {!S.words.size ? (
        <section className="card empty">
          <h3>Chưa có từ vựng nào trong sổ</h3>
          <p className="small muted" style={{ maxWidth: 460 }}>
            Hãy thêm từ đầu tiên hoặc nạp bộ từ mẫu để Bảng Tin tự động tạo các bài đăng học tập cá nhân hóa.
          </p>
          <div className="row">
            <a className="btn primary" href="#add">
              ＋ Thêm từ mới
            </a>
            <button type="button" className="btn" onClick={() => loadSample()}>
              Dùng thử bộ mẫu
            </button>
          </div>
        </section>
      ) : !posts.length ? (
        <section className="card empty">
          <h3>{emptyMessage.title}</h3>
          <p className="small muted" style={{ maxWidth: 460 }}>
            {emptyMessage.desc}
          </p>
          <div className="row">
            {filter !== 'all' && (
              <button type="button" className="btn primary" onClick={() => setFilter('all')}>
                Xem tất cả
              </button>
            )}
            {navMode !== 'foryou' && (
              <button type="button" className="btn" onClick={() => setNavMode('foryou')}>
                Sang tab Dành cho bạn
              </button>
            )}
          </div>
        </section>
      ) : (
        <div className="feed-stream">
          {posts.map(post => {
            const w = S.words.get(post.wordId);
            if (!w) return null;
            return (
              <FeedPostCard
                key={post.postId}
                post={post}
                word={w}
                spoilerOpen={Boolean(revealedSpoilers[post.postId])}
                contextViOpen={Boolean(contextViOpen[post.postId])}
                contextLoading={Boolean(contextLoading[post.postId])}
                contextError={contextErrors[post.postId]}
                expandedCollocs={expandedCollocs}
                reviewRevealed={Boolean(reviewRevealed[post.postId])}
                pickedOption={choiceAnswers[post.postId]}
                fillInputValue={fillInputs[post.postId] || ''}
                fillSubmitted={fillSubmitted[post.postId]}
                mistakePickedIdx={mistakeAnswers[post.postId]}
                audioRate={audioRates[post.postId] || 1.0}
                audioTarget={audioTargets[post.postId] || 'word'}
                isSpeakingThis={repeatActive && activeAudioPostId === post.postId}
                ratingStatus={ratingStatus[post.postId]}
                isRatingBusy={Boolean(ratingBusy[post.postId])}
                feedbackBanner={feedbackBanner[post.postId]}
                onToggleSpoiler={handleToggleSpoiler}
                onToggleContextVi={handleToggleContextVi}
                onRegenerateContext={handleRegenerateContext}
                onToggleCollocRow={handleToggleCollocRow}
                onToggleAllCollocs={handleToggleAllCollocs}
                onToggleReviewReveal={handleToggleReviewReveal}
                onSelectChoice={handleSelectChoice}
                onFillInputChange={handleFillInputChange}
                onFillSubmit={handleFillSubmit}
                onSelectMistake={handleSelectMistake}
                onPlayAudio={handlePlayAudio}
                onToggleRate={handleToggleRate}
                onToggleAudioTarget={handleToggleAudioTarget}
                onToggleStar={handleToggleStar}
                onRemember={handleRemember}
                onFuzzy={handleFuzzy}
                onOpenWord={openWord}
                onOpenPopover={openPopover}
              />
            );
          })}

          {exhausted ? (
            <section className="card feed-end-card">
              <div className="feed-end-title">🎉 Bạn đã xem hết {posts.length} bài hợp lệ trong vòng này</div>
              <p className="small muted">
                Toàn bộ trạng thái FSRS và từ đã ghim được giữ nguyên. Làm mới để trộn một vòng khám phá mới.
              </p>
              <button type="button" className="btn primary" onClick={handleRefresh}>
                ↻ Làm mới vòng mới
              </button>
            </section>
          ) : (
            <div ref={sentinelRef} className="feed-load-more">
              <button type="button" className="btn" onClick={loadMore}>
                Tải thêm bài trên Bảng Tin
              </button>
            </div>
          )}
        </div>
      )}

      <AudioRepeatPopover anchor={popover} onClose={closePopover} />
    </div>
  );
};