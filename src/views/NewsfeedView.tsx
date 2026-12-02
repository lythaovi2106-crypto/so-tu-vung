
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  AudioRepeatPopover,
  type PopoverAnchor,
} from '../components/AudioRepeatPopover';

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

/* =========================================================
   CONFIGURATION
========================================================= */

const BATCH_SIZE = 6;

/* =========================================================
   COMPONENT
========================================================= */

export const NewsfeedView: React.FC = () => {
  useStoreTick();

  /* -------------------------------------------------------
     1. MAIN STATE
  ------------------------------------------------------- */

  const [navMode, setNavMode] = useState<FeedNavMode>('foryou');
  const [filter, setFilter] = useState<FeedFilter>('all');

  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [exhausted, setExhausted] = useState(false);

  const [sessionReviewed, setSessionReviewed] = useState(
    () => FeedState.sessionReviewed,
  );

  const [popover, setPopover] = useState<PopoverAnchor | null>(null);

  const [repeatActive, setRepeatActive] = useState(
    () => RepeatController.getState().active,
  );

  const [activeAudioPostId, setActiveAudioPostId] = useState<string | null>(
    null,
  );

  /* -------------------------------------------------------
     2. PER-POST INTERACTION STATE
  ------------------------------------------------------- */

  const [revealedSpoilers, setRevealedSpoilers] = useState<
    Record<string, boolean>
  >({});

  const [contextViOpen, setContextViOpen] = useState<
    Record<string, boolean>
  >({});

  const [contextLoading, setContextLoading] = useState<
    Record<string, boolean>
  >({});

  const [contextErrors, setContextErrors] = useState<
    Record<string, string>
  >({});

  const [expandedCollocs, setExpandedCollocs] = useState<
    Record<string, boolean>
  >({});

  const [reviewRevealed, setReviewRevealed] = useState<
    Record<string, boolean>
  >({});

  const [choiceAnswers, setChoiceAnswers] = useState<
    Record<string, string>
  >({});

  const [fillInputs, setFillInputs] = useState<
    Record<string, string>
  >({});

  const [fillSubmitted, setFillSubmitted] = useState<
    Record<string, { value: string; isCorrect: boolean }>
  >({});

  const [mistakeAnswers, setMistakeAnswers] = useState<
    Record<string, number>
  >({});

  const [audioRates, setAudioRates] = useState<
    Record<string, 0.8 | 1.0>
  >({});

  const [audioTargets, setAudioTargets] = useState<
    Record<string, 'word' | 'example'>
  >({});

  const [ratingStatus, setRatingStatus] = useState<
    Record<string, PostRatingStatus>
  >({});

  const [ratingBusy, setRatingBusy] = useState<
    Record<string, boolean>
  >({});

  const [feedbackBanner, setFeedbackBanner] = useState<
    Record<string, string>
  >({});

  /* -------------------------------------------------------
     3. REFS
  ------------------------------------------------------- */

  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const prevWordCountRef = useRef<number>(S.words.size);

  const autoGenAttemptedRef = useRef<Set<string>>(new Set());

  const mountedRef = useRef(true);

  /* -------------------------------------------------------
     4. RESET FEED
  ------------------------------------------------------- */

  const resetAndGenerate = useCallback(
    (nextFilter: FeedFilter, nextNav: FeedNavMode) => {
      RepeatController.stop();

      setActiveAudioPostId(null);
      setPopover(null);

      autoGenAttemptedRef.current.clear();

      FeedState.refreshSession();

      const result = generateFeedBatch(
        [],
        nextFilter,
        BATCH_SIZE,
        nextNav,
      );

      setPosts(result.posts);
      setExhausted(result.exhausted);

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
    },
    [],
  );

  /* -------------------------------------------------------
     5. INITIALIZATION
  ------------------------------------------------------- */

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      RepeatController.stop();
    };
  }, []);

  useEffect(() => {
    resetAndGenerate(filter, navMode);
  }, [filter, navMode, resetAndGenerate]);

  /* -------------------------------------------------------
     6. REACT TO VOCABULARY CHANGES
  ------------------------------------------------------- */

  const totalWords = S.words.size;

  useEffect(() => {
    const previousCount = prevWordCountRef.current;

    prevWordCountRef.current = totalWords;

    // Vocabulary changed from empty to populated.
    if (previousCount === 0 && totalWords > 0) {
      resetAndGenerate(filter, navMode);
      return;
    }

    // Some vocabulary cards were deleted.
    if (totalWords < previousCount) {
      setPosts(current =>
        current.filter(post => S.words.has(post.wordId)),
      );
    }
  }, [totalWords, filter, navMode, resetAndGenerate]);

  /* -------------------------------------------------------
     7. SUBSCRIPTIONS
  ------------------------------------------------------- */

  useEffect(() => {
    const unsubscribeFeed = FeedState.subscribe(() => {
      setSessionReviewed(FeedState.sessionReviewed);
    });

    const unsubscribeRepeat = RepeatController.subscribe(state => {
      setRepeatActive(state.active);

      if (!state.active) {
        setActiveAudioPostId(null);
      }
    });

    return () => {
      unsubscribeFeed();
      unsubscribeRepeat();
    };
  }, []);

  /* -------------------------------------------------------
     8. LOAD MORE POSTS
  ------------------------------------------------------- */

  const loadMore = useCallback(() => {
    if (exhausted) return;

    const result = generateFeedBatch(
      posts,
      filter,
      BATCH_SIZE,
      navMode,
    );

    if (result.posts.length > posts.length) {
      setPosts(result.posts);
    }

    setExhausted(result.exhausted);
  }, [posts, filter, navMode, exhausted]);

  /* -------------------------------------------------------
     9. INFINITE SCROLL
  ------------------------------------------------------- */

  useEffect(() => {
    const element = sentinelRef.current;

    if (
      !element ||
      exhausted ||
      typeof IntersectionObserver === 'undefined'
    ) {
      return;
    }

    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          loadMore();
        }
      },
      {
        rootMargin: '280px 0px',
      },
    );

    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, [loadMore, exhausted, posts.length]);

  /* -------------------------------------------------------
     10. AVAILABLE SESSION COUNT
  ------------------------------------------------------- */

  const availableCount = useMemo(
    () => countAvailableSessionPosts(filter, navMode),
    [filter, navMode, totalWords, posts.length, sessionReviewed],
  );

  /* -------------------------------------------------------
     11. POPOVER
  ------------------------------------------------------- */

  const closePopover = useCallback(() => {
    setPopover(null);
  }, []);

  const openPopover = useCallback((anchor: PopoverAnchor) => {
    setActiveAudioPostId(null);
    setPopover(anchor);
  }, []);

  /* -------------------------------------------------------
     12. AUDIO CONTROL
  ------------------------------------------------------- */

  const handleStopAudio = useCallback(() => {
    RepeatController.stop();
    setActiveAudioPostId(null);
  }, []);

  const handlePlayAudio = useCallback(
    (
      post: FeedPost,
      target: 'word' | 'example',
      rate: 0.8 | 1.0,
    ) => {
      const text =
        target === 'example' && post.exampleAudioText
          ? post.exampleAudioText
          : post.audioText;

      if (!text) return;

      const current = RepeatController.getState();

      if (
        current.active &&
        activeAudioPostId === post.postId &&
        current.text === text
      ) {
        RepeatController.stop();
        setActiveAudioPostId(null);
        return;
      }

      setPopover(null);
      setActiveAudioPostId(post.postId);

      RepeatController.speakOnce(
        text,
        rate,
        post.wordId,
      );
    },
    [activeAudioPostId],
  );

  const handleToggleRate = useCallback((postId: string) => {
    setAudioRates(previous => ({
      ...previous,
      [postId]: previous[postId] === 0.8 ? 1.0 : 0.8,
    }));
  }, []);

  const handleToggleAudioTarget = useCallback((postId: string) => {
    setAudioTargets(previous => ({
      ...previous,
      [postId]:
        previous[postId] === 'example' ? 'word' : 'example',
    }));
  }, []);

  /* -------------------------------------------------------
     13. STAR / PIN
  ------------------------------------------------------- */

  const handleToggleStar = useCallback((word: WordItem) => {
    const nextStarred = !word.starred;

    const updated: WordItem = {
      ...word,
      starred: nextStarred,
    };

    persistWord(updated);

    toast(
      nextStarred
        ? `Đã ghim ★ “${word.word}”.`
        : `Đã bỏ ghim “${word.word}”.`,
    );
  }, []);

  /* -------------------------------------------------------
     14. REMEMBERED
  ------------------------------------------------------- */

  const handleRemember = useCallback(
    (post: FeedPost, word: WordItem) => {
      if (FeedState.isPostRated(post.postId)) return;

      setRatingBusy(previous => ({
        ...previous,
        [post.postId]: true,
      }));

      try {
        const updated = FeedState.markRemembered(
          word.id,
          post.postId,
        );

        if (!updated) return;

        Sfx.play('ok');

        setRatingStatus(previous => ({
          ...previous,
          [post.postId]: 'remembered',
        }));

        setFeedbackBanner(previous => ({
          ...previous,
          [post.postId]:
            `👍 Đã ghi nhận nhớ “${word.word}” — cập nhật lịch FSRS (Good).`,
        }));

        toast(
          `Đã nhớ “${word.word}” — giãn lịch ôn FSRS.`,
          'ok',
        );
      } finally {
        setRatingBusy(previous => ({
          ...previous,
          [post.postId]: false,
        }));
      }
    },
    [],
  );

  /* -------------------------------------------------------
     15. FUZZY / REVIEW AGAIN
  ------------------------------------------------------- */

  const handleFuzzy = useCallback(
    (post: FeedPost, word: WordItem) => {
      if (FeedState.isPostRated(post.postId)) return;

      setRatingBusy(previous => ({
        ...previous,
        [post.postId]: true,
      }));

      try {
        const updated = FeedState.markFuzzy(
          word.id,
          post.type,
          post.postId,
        );

        if (!updated) return;

        setRatingStatus(previous => ({
          ...previous,
          [post.postId]: 'fuzzy',
        }));

        setFeedbackBanner(previous => ({
          ...previous,
          [post.postId]:
            `🔁 Đã đưa “${word.word}” vào hàng đợi nhắc lại sau 3–5 bài dưới định dạng khác.`,
        }));

        toast(
          `Sẽ nhắc lại “${word.word}” ngay trên bảng tin.`,
          'ok',
        );
      } finally {
        setRatingBusy(previous => ({
          ...previous,
          [post.postId]: false,
        }));
      }
    },
    [],
  );

  /* -------------------------------------------------------
     16. MULTIPLE CHOICE
  ------------------------------------------------------- */

  const handleSelectChoice = useCallback(
    (postId: string, option: FeedChoiceOption) => {
      // Prevent answering the same post twice.
      if (choiceAnswers[postId]) return;

      Sfx.play(option.isCorrect ? 'ok' : 'bad');

      FeedState.incrementSessionReviewed();

      setChoiceAnswers(previous => {
        if (previous[postId]) return previous;

        return {
          ...previous,
          [postId]: option.label,
        };
      });
    },
    [choiceAnswers],
  );

  /* -------------------------------------------------------
     17. FILL IN THE BLANK
  ------------------------------------------------------- */

  const handleFillInputChange = useCallback(
    (postId: string, value: string) => {
      setFillInputs(previous => ({
        ...previous,
        [postId]: value,
      }));
    },
    [],
  );

  const handleFillSubmit = useCallback(
    (post: FeedPost) => {
      const value = (fillInputs[post.postId] || '').trim();

      if (!value || fillSubmitted[post.postId]) return;

      const isCorrect = checkFillBlankAnswer(post, value);

      Sfx.play(isCorrect ? 'ok' : 'bad');

      FeedState.incrementSessionReviewed();

      setFillSubmitted(previous => ({
        ...previous,
        [post.postId]: {
          value,
          isCorrect,
        },
      }));
    },
    [fillInputs, fillSubmitted],
  );

  /* -------------------------------------------------------
     18. MISTAKE QUIZ
  ------------------------------------------------------- */

  const handleSelectMistake = useCallback(
    (postId: string, index: number, isCorrect: boolean) => {
      if (typeof mistakeAnswers[postId] === 'number') return;

      Sfx.play(isCorrect ? 'ok' : 'bad');

      FeedState.incrementSessionReviewed();

      setMistakeAnswers(previous => {
        if (typeof previous[postId] === 'number') {
          return previous;
        }

        return {
          ...previous,
          [postId]: index,
        };
      });
    },
    [mistakeAnswers],
  );

  /* -------------------------------------------------------
     19. REGENERATE AI CONTEXT
  ------------------------------------------------------- */

  const handleRegenerateContext = useCallback(
    async (
      post: FeedPost,
      word: WordItem,
      silent = false,
    ) => {
      if (contextLoading[post.postId]) return;

      setContextLoading(previous => ({
        ...previous,
        [post.postId]: true,
      }));

      setContextErrors(previous => {
        const next = { ...previous };
        delete next[post.postId];
        return next;
      });

      try {
        const pack = await aiContextPack(word, {
          previousText: post.microContext?.text,
        });

        if (!mountedRef.current) return;

        const firstQuestion = pack.questions?.[0];

        const options = firstQuestion?.options || [];

        const nextQuiz = firstQuestion
          ? {
              q: firstQuestion.q,
              options: options.map(label => ({
                label,
                isCorrect: label === firstQuestion.answer,
              })),
              answer: firstQuestion.answer,
              explain: firstQuestion.explain || '',
            }
          : undefined;

        setPosts(previous =>
          previous.map(current => {
            if (
              current.postId !== post.postId ||
              !current.microContext
            ) {
              return current;
            }

            return {
              ...current,

              exampleAudioText: pack.text,

              microContext: {
                ...current.microContext,

                text: pack.text,
                textVi: pack.vi,
                vi: pack.vi || current.microContext.vi,

                source: pack.source === 'ai' ? 'ai' : 'card',

                variantIdx:
                  current.microContext.variantIdx + 1,

                grammarNote:
                  pack.grammarNote ||
                  current.microContext.grammarNote,

                quiz: nextQuiz || current.microContext.quiz,
              },
            };
          }),
        );

        if (!silent) {
          toast(
            `Đã tạo ngữ cảnh mới cho “${word.word}”.`,
            'ok',
          );
        }
      } catch (error: unknown) {
        if (!mountedRef.current) return;

        const message =
          error instanceof Error
            ? error.message
            : 'Chưa gọi được AI. Hãy kiểm tra cấu hình trong Cài đặt.';

        setContextErrors(previous => ({
          ...previous,
          [post.postId]: message,
        }));
      } finally {
        if (mountedRef.current) {
          setContextLoading(previous => ({
            ...previous,
            [post.postId]: false,
          }));
        }
      }
    },
    [contextLoading],
  );

  /* -------------------------------------------------------
     20. AUTOMATIC AI CONTEXT GENERATION
  ------------------------------------------------------- */

  useEffect(() => {
    if (!aiOn()) return;

    const hasLoadingContext = Object.values(contextLoading).some(
      Boolean,
    );

    if (hasLoadingContext) return;

    const pendingPost = posts.find(post =>
      post.type === 'micro_context' &&
      post.microContext?.source !== 'ai' &&
      !autoGenAttemptedRef.current.has(post.postId),
    );

    if (!pendingPost) return;

    const word = S.words.get(pendingPost.wordId);

    if (!word) return;

    // Mark before calling AI to prevent duplicate requests.
    autoGenAttemptedRef.current.add(pendingPost.postId);

    void handleRegenerateContext(
      pendingPost,
      word,
      true,
    );
  }, [posts, contextLoading, handleRegenerateContext]);

  /* -------------------------------------------------------
     21. SPOILER
  ------------------------------------------------------- */

  const handleToggleSpoiler = useCallback((postId: string) => {
    setRevealedSpoilers(previous => ({
      ...previous,
      [postId]: !previous[postId],
    }));
  }, []);

  /* -------------------------------------------------------
     22. VIETNAMESE CONTEXT
  ------------------------------------------------------- */

  const handleToggleContextVi = useCallback((postId: string) => {
    setContextViOpen(previous => ({
      ...previous,
      [postId]: !previous[postId],
    }));
  }, []);

  /* -------------------------------------------------------
     23. COLLOCATIONS
  ------------------------------------------------------- */

  const handleToggleCollocRow = useCallback(
    (postId: string, index: number) => {
      const key = `${postId}:${index}`;

      setExpandedCollocs(previous => ({
        ...previous,
        [key]: !previous[key],
      }));
    },
    [],
  );

  const handleToggleAllCollocs = useCallback(
    (post: FeedPost) => {
      const rows = post.collocation?.rows || [];

      if (!rows.length) return;

      const allOpen = rows.every((_, index) =>
        Boolean(expandedCollocs[`${post.postId}:${index}`]),
      );

      setExpandedCollocs(previous => {
        const next = { ...previous };

        rows.forEach((_, index) => {
          next[`${post.postId}:${index}`] = !allOpen;
        });

        return next;
      });
    },
    [expandedCollocs],
  );

  /* -------------------------------------------------------
     24. REVIEW REVEAL
  ------------------------------------------------------- */

  const handleToggleReviewReveal = useCallback((postId: string) => {
    setReviewRevealed(previous => ({
      ...previous,
      [postId]: !previous[postId],
    }));
  }, []);

  /* -------------------------------------------------------
     25. REFRESH
  ------------------------------------------------------- */

  const handleRefresh = useCallback(() => {
    resetAndGenerate(filter, navMode);

    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    });
  }, [filter, navMode, resetAndGenerate]);

  /* -------------------------------------------------------
     26. EMPTY STATE
  ------------------------------------------------------- */

  const emptyMessage = useMemo(() => {
    if (navMode === 'review') {
      return {
        title: 'Chưa có từ nào cần ôn tập trong bộ lọc này',
        desc:
          'Tab Ôn tập hiển thị các từ bạn đã bắt đầu học hoặc đến hạn FSRS. Hãy học vài từ mới ở tab Khám phá hoặc Dành cho bạn nhé.',
      };
    }

    if (filter === 'due') {
      return {
        title: 'Không có từ nào đến hạn ôn tập hôm nay',
        desc:
          'Tuyệt vời! Bạn có thể chuyển sang “Tất cả” hoặc tab “Khám phá” để tiếp tục lướt bảng tin.',
      };
    }

    if (filter === 'starred') {
      return {
        title: 'Chưa có từ nào được ghim quan trọng',
        desc:
          'Hãy bấm nút ☆ Ghim trên bài đăng bất kỳ để gom những từ ưu tiên vào đây.',
      };
    }

    if (filter === 'hard') {
      return {
        title: 'Chưa có từ hay quên nào',
        desc:
          'Các từ có số lần quên cao hoặc được đánh dấu 🔁 Nhắc lại sẽ tự động xuất hiện ở mục này.',
      };
    }

    if (filter === 'quiz' || navMode === 'challenge') {
      return {
        title: 'Chưa đủ dữ liệu thật để tạo thử thách',
        desc:
          'Cần thêm ít nhất 3 từ cùng từ loại hoặc thẻ có câu ví dụ / lỗi sai hợp lệ để tạo quiz mà không sinh dữ liệu giả.',
      };
    }

    return {
      title: 'Không có bài đăng hợp lệ khớp bộ lọc',
      desc:
        'Thử chuyển sang bộ lọc “Tất cả” hoặc tab “Dành cho bạn”.',
    };
  }, [filter, navMode]);

  /* =======================================================
     27. RENDER
  ======================================================= */

  return (
    <div className="feed-page">

      {/* FEED HEADER */}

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

      {/* EMPTY VOCABULARY */}

      {!S.words.size ? (
        <section className="card empty">
          <h3>Chưa có từ vựng nào trong sổ</h3>

          <p
            className="small muted"
            style={{ maxWidth: 460 }}
          >
            Hãy thêm từ đầu tiên hoặc nạp bộ từ mẫu để Bảng Tin tự động tạo các bài đăng học tập cá nhân hóa.
          </p>

          <div className="row">
            <a
              className="btn primary"
              href="#add"
            >
              ＋ Thêm từ mới
            </a>

            <button
              type="button"
              className="btn"
              onClick={() => loadSample()}
            >
              Dùng thử bộ mẫu
            </button>
          </div>
        </section>

      ) : !posts.length ? (

        /* EMPTY FEED */

        <section className="card empty">
          <h3>{emptyMessage.title}</h3>

          <p
            className="small muted"
            style={{ maxWidth: 460 }}
          >
            {emptyMessage.desc}
          </p>

          <div className="row">
            {filter !== 'all' && (
              <button
                type="button"
                className="btn primary"
                onClick={() => setFilter('all')}
              >
                Xem tất cả
              </button>
            )}

            {navMode !== 'foryou' && (
              <button
                type="button"
                className="btn"
                onClick={() => setNavMode('foryou')}
              >
                Sang tab Dành cho bạn
              </button>
            )}
          </div>
        </section>

      ) : (

        /* FEED STREAM */

        <div className="feed-stream">

          {posts.map(post => {
            const word = S.words.get(post.wordId);

            if (!word) return null;

            return (
              <FeedPostCard
                key={post.postId}
                post={post}
                word={word}

                spoilerOpen={Boolean(
                  revealedSpoilers[post.postId],
                )}

                contextViOpen={Boolean(
                  contextViOpen[post.postId],
                )}

                contextLoading={Boolean(
                  contextLoading[post.postId],
                )}

                contextError={contextErrors[post.postId]}

                expandedCollocs={expandedCollocs}

                reviewRevealed={Boolean(
                  reviewRevealed[post.postId],
                )}

                pickedOption={choiceAnswers[post.postId]}

                fillInputValue={
                  fillInputs[post.postId] || ''
                }

                fillSubmitted={fillSubmitted[post.postId]}

                mistakePickedIdx={mistakeAnswers[post.postId]}

                audioRate={audioRates[post.postId] || 1.0}

                audioTarget={
                  audioTargets[post.postId] || 'word'
                }

                isSpeakingThis={
                  repeatActive &&
                  activeAudioPostId === post.postId
                }

                ratingStatus={ratingStatus[post.postId]}

                isRatingBusy={Boolean(
                  ratingBusy[post.postId],
                )}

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

          {/* END OF FEED */}

          {exhausted ? (
            <section className="card feed-end-card">

              <div className="feed-end-title">
                🎉 Bạn đã xem hết {posts.length} bài hợp lệ trong vòng này
              </div>

              <p className="small muted">
                Toàn bộ trạng thái FSRS và từ đã ghim được giữ nguyên. Làm mới để trộn một vòng khám phá mới.
              </p>

              <button
                type="button"
                className="btn primary"
                onClick={handleRefresh}
              >
                ↻ Làm mới vòng mới
              </button>

            </section>
          ) : (

            /* LOAD MORE */

            <div
              ref={sentinelRef}
              className="feed-load-more"
            >
              <button
                type="button"
                className="btn"
                onClick={loadMore}
              >
                Tải thêm bài trên Bảng Tin
              </button>
            </div>
          )}

        </div>
      )}

      {/* AUDIO REPEAT POPOVER */}

      <AudioRepeatPopover
        anchor={popover}
        onClose={closePopover}
      />

    </div>
  );
};
