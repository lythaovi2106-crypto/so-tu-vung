import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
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
import { aiContextPack } from '../core/ai';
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
  subscribeStore,
  toast,
} from '../core/store';
import type {
  FeedChoiceOption,
  FeedFilter,
  FeedNavMode,
  FeedPost,
  WordItem,
} from '../core/types';

const BATCH_SIZE = 6;
const FEED_DECK_KEY = 'stv_feed_active_deck';
const FEED_SESSION_MILESTONES = [15, 30, 50, 75, 100];

function nextFeedSessionGoal(completed: number): number {
  const milestone = FEED_SESSION_MILESTONES.find(goal => completed < goal);
  return milestone ?? 100 + (Math.floor((completed - 100) / 25) + 1) * 25;
}

function isFeedSessionMilestone(completed: number): boolean {
  return (
    FEED_SESSION_MILESTONES.includes(completed) ||
    (completed > 100 && (completed - 100) % 25 === 0)
  );
}

interface FloatingFeedback {
  id: number;
  x: number;
  y: number;
  label: string;
  kind: 'xp' | 'heart';
}

function retainPostState<T>(
  state: Record<string, T>,
  postIds: Set<string>,
  collocationKeys = false,
): Record<string, T> {
  const next: Record<string, T> = {};
  for (const [key, value] of Object.entries(state)) {
    const postId = collocationKeys ? key.slice(0, key.lastIndexOf(':')) : key;
    if (postIds.has(postId)) next[key] = value;
  }
  return next;
}

interface NewsfeedViewProps {
  onLookupText: (text: string, sentence?: string) => void;
}

export const NewsfeedView: React.FC<NewsfeedViewProps> = ({ onLookupText }) => {
  /* 1. Main State */
  const [navMode, setNavMode] = useState<FeedNavMode>('foryou');
  const [filter, setFilter] = useState<FeedFilter>('all');
  const [selectedDeckId, setSelectedDeckId] = useState<string>(() => {
    try {
      return localStorage.getItem(FEED_DECK_KEY) || 'all';
    } catch {
      return 'all';
    }
  });
  const [multiSelectOpen, setMultiSelectOpen] = useState(false);
  const [pendingMultiSources, setPendingMultiSources] = useState<string[]>([]);
  const [totalWords, setTotalWords] = useState(() => S.words.size);
  const [profileCollectionsRevision, setProfileCollectionsRevision] = useState(0);
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [exhausted, setExhausted] = useState(false);
  const [sessionReviewed, setSessionReviewed] = useState(
    () => FeedState.sessionReviewed,
  );
  const [sessionCompleted, setSessionCompleted] = useState(0);
  const [comboStreak, setComboStreak] = useState(0);
  const [milestoneCelebration, setMilestoneCelebration] = useState(false);
  const [floatingFeedback, setFloatingFeedback] = useState<FloatingFeedback[]>([]);
  const [popover, setPopover] = useState<PopoverAnchor | null>(null);
  const [repeatActive, setRepeatActive] = useState(
    () => RepeatController.getState().active,
  );
  const [activeAudioPostId, setActiveAudioPostId] = useState<string | null>(
    null,
  );

  /* 2. Per-Post Interaction State */
  const [revealedSpoilers, setRevealedSpoilers] = useState<
    Record<string, boolean>
  >({});
  const [contextViOpen, setContextViOpen] = useState<Record<string, boolean>>(
    {},
  );
  const [contextLoading, setContextLoading] = useState<Record<string, boolean>>(
    {},
  );
  const [contextErrors, setContextErrors] = useState<Record<string, string>>(
    {},
  );
  const [expandedCollocs, setExpandedCollocs] = useState<
    Record<string, boolean>
  >({});
  const [reviewRevealed, setReviewRevealed] = useState<Record<string, boolean>>(
    {},
  );
  const [choiceAnswers, setChoiceAnswers] = useState<Record<string, string>>(
    {},
  );
  const [fillInputs, setFillInputs] = useState<Record<string, string>>({});
  const [fillSubmitted, setFillSubmitted] = useState<
    Record<string, { value: string; isCorrect: boolean }>
  >({});
  const [mistakeAnswers, setMistakeAnswers] = useState<Record<string, number>>(
    {},
  );
  const [audioRates, setAudioRates] = useState<Record<string, 0.8 | 1.0>>({});
  const [audioTargets, setAudioTargets] = useState<
    Record<string, 'word' | 'example'>
  >({});
  const [ratingStatus, setRatingStatus] = useState<
    Record<string, PostRatingStatus>
  >({});
  const [ratingBusy, setRatingBusy] = useState<Record<string, boolean>>({});
  const [feedbackBanner, setFeedbackBanner] = useState<Record<string, string>>(
    {},
  );
  const [starredOverrides, setStarredOverrides] = useState<
    Record<string, boolean>
  >({});

  /* 3. Refs */
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const prevWordCountRef = useRef(totalWords);
  const loadingContextRef = useRef<Set<string>>(new Set());
  const loadingMoreRef = useRef(false);
  const trimAnchorRef = useRef<{ postId: string; top: number } | null>(null);
  const emptyCycleRef = useRef(false);
  const mountedRef = useRef(true);
  const activeAudioPostIdRef = useRef(activeAudioPostId);
  const choiceAnswersRef = useRef(choiceAnswers);
  const fillInputsRef = useRef(fillInputs);
  const fillSubmittedRef = useRef(fillSubmitted);
  const mistakeAnswersRef = useRef(mistakeAnswers);
  const completedPostIdsRef = useRef(new Set<string>());
  const feedbackTimersRef = useRef(new Map<number, number>());
  const feedbackSequenceRef = useRef(0);
  const milestoneTimerRef = useRef<number | null>(null);
  activeAudioPostIdRef.current = activeAudioPostId;
  choiceAnswersRef.current = choiceAnswers;
  fillInputsRef.current = fillInputs;
  fillSubmittedRef.current = fillSubmitted;
  mistakeAnswersRef.current = mistakeAnswers;

  useEffect(() => {
    let previousWordCount = totalWords;
    if (S.words.size !== previousWordCount) {
      previousWordCount = S.words.size;
      setTotalWords(previousWordCount);
    }
    let previousCollections = JSON.stringify([
      (S.profile.decks || []).map(deck => [
        deck.id,
        deck.name,
        deck.icon,
        deck.folder,
      ]),
      (S.profile.folders || []).map(folder => [
        folder.id,
        folder.name,
        folder.icon,
      ]),
    ]);

    return subscribeStore(() => {
      const nextWordCount = S.words.size;
      if (nextWordCount !== previousWordCount) {
        previousWordCount = nextWordCount;
        setTotalWords(nextWordCount);
      }

      const nextCollections = JSON.stringify([
        (S.profile.decks || []).map(deck => [
          deck.id,
          deck.name,
          deck.icon,
          deck.folder,
        ]),
        (S.profile.folders || []).map(folder => [
          folder.id,
          folder.name,
          folder.icon,
        ]),
      ]);
      if (nextCollections !== previousCollections) {
        previousCollections = nextCollections;
        setProfileCollectionsRevision(revision => revision + 1);
      }
    });
  }, []);

  /* 3.1 Danh sách tất cả các thư mục & bộ từ hiện có trong sổ */
  const wordCountsByDeck = useMemo(() => {
    const all = new Map<string, number>();
    const active = new Map<string, number>();
    for (const w of S.words.values()) {
      const dId = w.deck || 'Chung';
      all.set(dId, (all.get(dId) || 0) + 1);
      if (!w.suspended) active.set(dId, (active.get(dId) || 0) + 1);
    }
    return { all, active };
  }, [totalWords]);

  const availableDecks = useMemo(() => {
    const list: { id: string; name: string; count: number }[] = [];

    if (selectedDeckId && selectedDeckId.startsWith('m:')) {
      const ids = selectedDeckId.slice(2).split(',').filter(Boolean);
      const multiCount = ids.reduce(
        (count, id) => count + (wordCountsByDeck.active.get(id) || 0),
        0,
      );
      list.push({
        id: selectedDeckId,
        name: `📦 ${ids.length} bộ đã chọn`,
        count: multiCount,
      });
    }

    const activeFolderCounts = new Map<string, number>();
    for (const deck of S.profile.decks || []) {
      if (!deck.folder) continue;
      activeFolderCounts.set(
        deck.folder,
        (activeFolderCounts.get(deck.folder) || 0) +
          (wordCountsByDeck.active.get(deck.id) || 0),
      );
    }

    for (const f of S.profile.folders || []) {
      const folderScope = 'f:' + f.id;
      const folderCount = activeFolderCounts.get(f.id) || 0;
      if (folderCount > 0 || selectedDeckId === folderScope) {
        list.push({
          id: folderScope,
          name: `${f.icon || '📁'} Folder: ${f.name}`,
          count: folderCount,
        });
      }
    }

    const counts = new Map(wordCountsByDeck.all);
    for (const d of S.profile.decks || []) {
      const count = counts.get(d.id) || 0;
      if (count > 0 || d.id === selectedDeckId) {
        list.push({
          id: d.id,
          name: `${d.icon || '📘'} ${d.name}`,
          count,
        });
      }
      counts.delete(d.id);
    }

    for (const [id, count] of counts.entries()) {
      list.push({
        id,
        name: id,
        count,
      });
    }

    return list;
  }, [wordCountsByDeck, profileCollectionsRevision, selectedDeckId]);

  const multiSourceGroups = useMemo(() => {
    const grammarDeckIds = new Set(
      [...S.words.values()]
        .filter(word => ['grammar', 'gcard'].includes(word.type))
        .map(word => word.deck),
    );
    const folders = (S.profile.folders || []).map(folder => ({
      id: `folder:${folder.id}`,
      folderId: folder.id,
      label: `${folder.icon || '📁'} ${folder.name}`,
      count: (S.profile.decks || [])
        .filter(deck => deck.folder === folder.id)
        .reduce(
          (count, deck) => count + (wordCountsByDeck.active.get(deck.id) || 0),
          0,
        ),
    }));
    const decks = (S.profile.decks || []).map(deck => ({
      id: `deck:${deck.id}`,
      deckId: deck.id,
      label: `${deck.icon || '📘'} ${deck.name}`,
      count: wordCountsByDeck.active.get(deck.id) || 0,
      grammar: deck.kind === 'grammar' || grammarDeckIds.has(deck.id),
    }));

    return {
      folders,
      vocabularyDecks: decks.filter(deck => !deck.grammar),
      grammarDecks: decks.filter(deck => deck.grammar),
    };
  }, [wordCountsByDeck, profileCollectionsRevision]);

  const handleSelectDeck = useCallback(
    (nextDeckId: string, announce = false) => {
      React.startTransition(() => setSelectedDeckId(nextDeckId));
      try {
        localStorage.setItem(FEED_DECK_KEY, nextDeckId);
      } catch {
        // Ignore storage errors.
      }

      if (announce) {
        if (nextDeckId === 'all') {
          toast('Đã chuyển Bảng tin sang toàn bộ sổ từ vựng.', 'ok');
        } else {
          const found = availableDecks.find(d => d.id === nextDeckId);
          const count = found?.count ?? 0;
          toast(
            `🚀 Đã đẩy toàn bộ “${found?.name || nextDeckId}” (${count} từ) lên Newsfeed!`,
            'ok',
          );
        }
      }
    },
    [availableDecks],
  );

  const openMultiSourcePicker = useCallback(() => {
    let selectedIds: string[] = [];
    if (selectedDeckId.startsWith('m:')) {
      selectedIds = selectedDeckId.slice(2).split(',').filter(Boolean);
    } else if (selectedDeckId.startsWith('f:')) {
      setPendingMultiSources([`folder:${selectedDeckId.slice(2)}`]);
      setMultiSelectOpen(true);
      return;
    } else if (selectedDeckId.startsWith('d:')) {
      selectedIds = [selectedDeckId.slice(2)];
    } else if ((S.profile.decks || []).some(deck => deck.id === selectedDeckId)) {
      selectedIds = [selectedDeckId];
    }
    setPendingMultiSources(selectedIds.map(id => `deck:${id}`));
    setMultiSelectOpen(true);
  }, [selectedDeckId]);

  const applyMultiSources = useCallback(() => {
    const selectedDecks = new Set<string>();
    for (const sourceId of pendingMultiSources) {
      if (sourceId.startsWith('folder:')) {
        const folderId = sourceId.slice(7);
        for (const deck of S.profile.decks || []) {
          if (deck.folder === folderId) selectedDecks.add(deck.id);
        }
      } else if (sourceId.startsWith('deck:')) {
        selectedDecks.add(sourceId.slice(5));
      }
    }
    if (!selectedDecks.size) {
      toast('Hãy chọn ít nhất một folder hoặc bộ từ.', 'warn');
      return;
    }
    const nextScope = `m:${[...selectedDecks].join(',')}`;
    handleSelectDeck(nextScope, true);
    setMultiSelectOpen(false);
  }, [handleSelectDeck, pendingMultiSources]);

  const handleNavChange = useCallback((mode: FeedNavMode) => {
    React.startTransition(() => setNavMode(mode));
  }, []);

  const handleFilterChange = useCallback((nextFilter: FeedFilter) => {
    React.startTransition(() => setFilter(nextFilter));
  }, []);

  /* Lắng nghe sự kiện đẩy bộ từ lên Newsfeed từ các tab khác (ví dụ Decks / Grammar) */
  useEffect(() => {
    const onPushDeck = (event: Event) => {
      const custom = event as CustomEvent<{ deckId?: string }>;
      const deckId =
        custom.detail?.deckId || localStorage.getItem(FEED_DECK_KEY) || 'all';
      React.startTransition(() => {
        setFilter('all');
        setNavMode('foryou');
      });
      handleSelectDeck(deckId, false);
    };

    window.addEventListener('stv:push-deck-to-feed', onPushDeck);
    return () =>
      window.removeEventListener('stv:push-deck-to-feed', onPushDeck);
  }, [handleSelectDeck]);

  /* 4. Reset Feed */
  const resetAndGenerate = useCallback(
    (nextFilter: FeedFilter, nextNav: FeedNavMode, nextDeckId: string) => {
      RepeatController.stop();
      activeAudioPostIdRef.current = null;
      setActiveAudioPostId(null);
      setPopover(null);
      loadingContextRef.current.clear();
      loadingMoreRef.current = false;
      trimAnchorRef.current = null;
      emptyCycleRef.current = false;

      FeedState.refreshSession();
      completedPostIdsRef.current.clear();
      setSessionCompleted(0);
      setComboStreak(0);
      setMilestoneCelebration(false);
      if (milestoneTimerRef.current !== null) {
        window.clearTimeout(milestoneTimerRef.current);
        milestoneTimerRef.current = null;
      }
      let result = generateFeedBatch(
        [],
        nextFilter,
        BATCH_SIZE,
        nextNav,
        nextDeckId,
      );

      setPosts(result.posts);
      setExhausted(result.exhausted);
      setRevealedSpoilers({});
      setContextViOpen({});
      setContextLoading({});
      setContextErrors({});
      setExpandedCollocs({});
      setReviewRevealed({});
      choiceAnswersRef.current = {};
      setChoiceAnswers({});
      fillInputsRef.current = {};
      setFillInputs({});
      fillSubmittedRef.current = {};
      setFillSubmitted({});
      mistakeAnswersRef.current = {};
      setMistakeAnswers({});
      setRatingStatus({});
      setRatingBusy({});
      setFeedbackBanner({});
    },
    [],
  );

  /* 5. Lifecycle & Initialization */
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      RepeatController.stop();
      feedbackTimersRef.current.forEach(timer => window.clearTimeout(timer));
      feedbackTimersRef.current.clear();
      if (milestoneTimerRef.current !== null) {
        window.clearTimeout(milestoneTimerRef.current);
        milestoneTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    resetAndGenerate(filter, navMode, selectedDeckId);
  }, [filter, navMode, selectedDeckId, resetAndGenerate]);

  /* 6. React only to vocabulary inventory changes */
  useEffect(() => {
    const previousCount = prevWordCountRef.current;
    prevWordCountRef.current = totalWords;

    if (previousCount === 0 && totalWords > 0) {
      resetAndGenerate(filter, navMode, selectedDeckId);
      return;
    }

    if (totalWords < previousCount) {
      setPosts(current => current.filter(post => S.words.has(post.wordId)));
    }
  }, [totalWords, filter, navMode, selectedDeckId, resetAndGenerate]);

  /* 7. Store & Audio Subscriptions */
  useEffect(() => {
    const unsubscribeFeed = FeedState.subscribe(() => {
      setSessionReviewed(FeedState.sessionReviewed);
    });

    const unsubscribeRepeat = RepeatController.subscribe(state => {
      setRepeatActive(state.active);
      if (!state.active) {
        activeAudioPostIdRef.current = null;
        setActiveAudioPostId(null);
      }
    });

    return () => {
      unsubscribeFeed();
      unsubscribeRepeat();
    };
  }, []);

  /* 8. Available Session Count */
  const availableCount = useMemo(
    () => countAvailableSessionPosts(filter, navMode, selectedDeckId),
    [filter, navMode, selectedDeckId, totalWords],
  );

  /* 9. Load More Posts */
  const loadMore = useCallback(() => {
    if (loadingMoreRef.current || (exhausted && (!availableCount || emptyCycleRef.current))) {
      return;
    }
    loadingMoreRef.current = true;

    let postsPending = false;
    try {
      if (exhausted) FeedState.refreshSession();
      const result = generateFeedBatch(
        posts,
        filter,
        BATCH_SIZE,
        navMode,
        selectedDeckId,
      );
      setExhausted(result.exhausted);
      if (!result.posts.length) {
        if (exhausted) emptyCycleRef.current = true;
        return;
      }

      emptyCycleRef.current = false;
      const nextPosts = [...posts, ...result.posts];
      if (nextPosts.length > 60) {
        const keptFirstPost = nextPosts[nextPosts.length - 50];
        const keptPosts = nextPosts.slice(-50);
        const keptPostIds = new Set(keptPosts.map(post => post.postId));
        const existingCard = Array.from(
          document.querySelectorAll<HTMLElement>('.feed-card[data-feed-post-id]'),
        ).find(card => card.dataset.feedPostId === keptFirstPost.postId);
        if (existingCard) {
          trimAnchorRef.current = {
            postId: keptFirstPost.postId,
            top: existingCard.getBoundingClientRect().top,
          };
        }
        setRevealedSpoilers(previous => retainPostState(previous, keptPostIds));
        setContextViOpen(previous => retainPostState(previous, keptPostIds));
        setContextLoading(previous => retainPostState(previous, keptPostIds));
        setContextErrors(previous => retainPostState(previous, keptPostIds));
        setExpandedCollocs(previous =>
          retainPostState(previous, keptPostIds, true),
        );
        setReviewRevealed(previous => retainPostState(previous, keptPostIds));
        choiceAnswersRef.current = retainPostState(
          choiceAnswersRef.current,
          keptPostIds,
        );
        setChoiceAnswers(previous => retainPostState(previous, keptPostIds));
        fillInputsRef.current = retainPostState(
          fillInputsRef.current,
          keptPostIds,
        );
        setFillInputs(previous => retainPostState(previous, keptPostIds));
        fillSubmittedRef.current = retainPostState(
          fillSubmittedRef.current,
          keptPostIds,
        );
        setFillSubmitted(previous => retainPostState(previous, keptPostIds));
        mistakeAnswersRef.current = retainPostState(
          mistakeAnswersRef.current,
          keptPostIds,
        );
        setMistakeAnswers(previous => retainPostState(previous, keptPostIds));
        setAudioRates(previous => retainPostState(previous, keptPostIds));
        setAudioTargets(previous => retainPostState(previous, keptPostIds));
        setRatingStatus(previous => retainPostState(previous, keptPostIds));
        setRatingBusy(previous => retainPostState(previous, keptPostIds));
        setFeedbackBanner(previous => retainPostState(previous, keptPostIds));
        setPosts(keptPosts);
      } else {
        setPosts(nextPosts);
      }
      postsPending = true;
    } finally {
      if (!postsPending) loadingMoreRef.current = false;
    }
  }, [availableCount, exhausted, filter, navMode, posts, selectedDeckId]);

  useLayoutEffect(() => {
    loadingMoreRef.current = false;
    const anchor = trimAnchorRef.current;
    if (!anchor) return;
    const card = Array.from(
      document.querySelectorAll<HTMLElement>('.feed-card[data-feed-post-id]'),
    ).find(element => element.dataset.feedPostId === anchor.postId);
    if (card) {
      window.scrollBy(0, card.getBoundingClientRect().top - anchor.top);
    }
    trimAnchorRef.current = null;
  }, [posts]);

  /* 10. Infinite Scroll Observer */
  useEffect(() => {
    const element = sentinelRef.current;
    if (!element || typeof IntersectionObserver === 'undefined') {
      return;
    }

    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          loadMore();
        }
      },
      { rootMargin: '1200px 0px' },
    );

    observer.observe(element);
    return () => observer.disconnect();
  }, [loadMore, exhausted, posts.length]);

  /* 11. Popover & Audio Handlers */
  const closePopover = useCallback(() => setPopover(null), []);

  const openPopover = useCallback((anchor: PopoverAnchor) => {
    activeAudioPostIdRef.current = null;
    setActiveAudioPostId(null);
    setPopover(anchor);
  }, []);

  const handleStopAudio = useCallback(() => {
    RepeatController.stop();
    activeAudioPostIdRef.current = null;
    setActiveAudioPostId(null);
  }, []);

  const handlePlayAudio = useCallback(
    (post: FeedPost, target: 'word' | 'example', rate: 0.8 | 1.0) => {
      const text =
        target === 'example' && post.exampleAudioText
          ? post.exampleAudioText
          : post.audioText;
      if (!text) return;

      const current = RepeatController.getState();
      if (
        current.active &&
        activeAudioPostIdRef.current === post.postId &&
        current.text === text
      ) {
        RepeatController.stop();
        activeAudioPostIdRef.current = null;
        setActiveAudioPostId(null);
        return;
      }

      setPopover(null);
      activeAudioPostIdRef.current = post.postId;
      setActiveAudioPostId(post.postId);
      RepeatController.speakOnce(text, rate, post.wordId);
    },
    [],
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
      [postId]: previous[postId] === 'example' ? 'word' : 'example',
    }));
  }, []);

  /* 12. Card Actions (Star, Remember, Fuzzy) */
  const handleToggleStar = useCallback((word: WordItem) => {
    const nextStarred = !word.starred;
    const updated: WordItem = { ...word, starred: nextStarred };
    setStarredOverrides(previous => ({
      ...previous,
      [word.id]: nextStarred,
    }));
    persistWord(updated);
    toast(
      nextStarred ? `Đã ghim ★ “${word.word}”.` : `Đã bỏ ghim “${word.word}”.`,
    );
  }, []);

  const showFloatingFeedback = useCallback(
    (anchor: HTMLElement | undefined, label: string, kind: FloatingFeedback['kind']) => {
      const rect = anchor?.getBoundingClientRect();
      const id = ++feedbackSequenceRef.current;
      setFloatingFeedback(previous => [
        ...previous,
        {
          id,
          x: rect ? rect.left + rect.width / 2 : window.innerWidth / 2,
          y: rect ? rect.top + rect.height / 2 : window.innerHeight / 2,
          label,
          kind,
        },
      ]);
      const timer = window.setTimeout(() => {
        setFloatingFeedback(previous => previous.filter(item => item.id !== id));
        feedbackTimersRef.current.delete(id);
      }, 700);
      feedbackTimersRef.current.set(id, timer);
    },
    [],
  );

  const markPostCompleted = useCallback((postId: string) => {
    if (completedPostIdsRef.current.has(postId)) return;
    completedPostIdsRef.current.add(postId);
    const completed = completedPostIdsRef.current.size;
    setSessionCompleted(completed);

    if (isFeedSessionMilestone(completed)) {
      setMilestoneCelebration(true);
      if (milestoneTimerRef.current !== null) {
        window.clearTimeout(milestoneTimerRef.current);
      }
      milestoneTimerRef.current = window.setTimeout(
        () => setMilestoneCelebration(false),
        1100,
      );
    }
  }, []);

  const handleQuizResult = useCallback(
    (postId: string, isCorrect: boolean, anchor?: HTMLElement) => {
      markPostCompleted(postId);
      if (isCorrect) {
        setComboStreak(previous => previous + 1);
        showFloatingFeedback(anchor, '+10 XP ✨', 'xp');
      } else {
        setComboStreak(0);
      }
    },
    [markPostCompleted, showFloatingFeedback],
  );

  const handleRemember = useCallback(
    (post: FeedPost, word: WordItem, anchor?: HTMLElement) => {
      if (FeedState.isPostRated(post.postId)) return;
      setRatingBusy(previous => ({ ...previous, [post.postId]: true }));

      try {
        const updated = FeedState.markRemembered(word.id, post.postId);
        if (!updated) return;

        markPostCompleted(post.postId);
        setComboStreak(previous => previous + 1);
        showFloatingFeedback(anchor, '❤️ +10 XP', 'heart');
        Sfx.play('ok');
        setRatingStatus(previous => ({
          ...previous,
          [post.postId]: 'remembered',
        }));
        setFeedbackBanner(previous => ({
          ...previous,
          [post.postId]: `👍 Đã ghi nhận nhớ “${word.word}” — cập nhật lịch FSRS (Good).`,
        }));
        toast(`Đã nhớ “${word.word}” — giãn lịch ôn FSRS.`, 'ok');
      } finally {
        setRatingBusy(previous => ({ ...previous, [post.postId]: false }));
      }
    },
    [markPostCompleted, showFloatingFeedback],
  );

  const handleFuzzy = useCallback((post: FeedPost, word: WordItem) => {
    if (FeedState.isPostRated(post.postId)) return;
    setRatingBusy(previous => ({ ...previous, [post.postId]: true }));

    try {
      const updated = FeedState.markFuzzy(word.id, post.type, post.postId);
      if (!updated) return;

      markPostCompleted(post.postId);
      setComboStreak(0);
      setRatingStatus(previous => ({ ...previous, [post.postId]: 'fuzzy' }));
      setFeedbackBanner(previous => ({
        ...previous,
        [post.postId]: `🔁 Đã đưa “${word.word}” vào hàng đợi nhắc lại sau 3–5 bài dưới định dạng khác.`,
      }));
      toast(`Sẽ nhắc lại “${word.word}” ngay trên bảng tin.`, 'ok');
    } finally {
      setRatingBusy(previous => ({ ...previous, [post.postId]: false }));
    }
  }, [markPostCompleted]);

  /* 13. Quiz & Exercise Handlers */
  const handleSelectChoice = useCallback(
    (postId: string, option: FeedChoiceOption, anchor?: HTMLElement) => {
      if (choiceAnswersRef.current[postId]) return;
      Sfx.play(option.isCorrect ? 'ok' : 'bad');
      FeedState.incrementSessionReviewed();
      handleQuizResult(postId, option.isCorrect, anchor);
      choiceAnswersRef.current = {
        ...choiceAnswersRef.current,
        [postId]: option.label,
      };
      setChoiceAnswers(choiceAnswersRef.current);
    },
    [handleQuizResult],
  );

  const handleFillInputChange = useCallback((postId: string, value: string) => {
    fillInputsRef.current = { ...fillInputsRef.current, [postId]: value };
    setFillInputs(fillInputsRef.current);
  }, []);

  const handleFillSubmit = useCallback(
    (post: FeedPost, anchor?: HTMLElement) => {
      const value = (fillInputsRef.current[post.postId] || '').trim();
      if (!value || fillSubmittedRef.current[post.postId]) return;

      const isCorrect = checkFillBlankAnswer(post, value);
      Sfx.play(isCorrect ? 'ok' : 'bad');
      FeedState.incrementSessionReviewed();
      handleQuizResult(post.postId, isCorrect, anchor);
      fillSubmittedRef.current = {
        ...fillSubmittedRef.current,
        [post.postId]: { value, isCorrect },
      };
      setFillSubmitted(fillSubmittedRef.current);
    },
    [handleQuizResult],
  );

  const handleSelectMistake = useCallback(
    (postId: string, index: number, isCorrect: boolean, anchor?: HTMLElement) => {
      if (typeof mistakeAnswersRef.current[postId] === 'number') return;
      Sfx.play(isCorrect ? 'ok' : 'bad');
      FeedState.incrementSessionReviewed();
      handleQuizResult(postId, isCorrect, anchor);
      mistakeAnswersRef.current = {
        ...mistakeAnswersRef.current,
        [postId]: index,
      };
      setMistakeAnswers(mistakeAnswersRef.current);
    },
    [handleQuizResult],
  );

  /* 14. AI Context Generation & Persistence */
  const handleRegenerateContext = useCallback(
    async (post: FeedPost, word: WordItem) => {
      if (loadingContextRef.current.has(post.postId)) return;
      loadingContextRef.current.add(post.postId);

      setContextLoading(previous => ({ ...previous, [post.postId]: true }));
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

        if (pack.source === 'ai') {
          const latestWord = S.words.get(word.id) || word;
          persistWord({
            ...latestWord,
            contextPack: pack,
          });
        }

        const firstQuestion = pack.questions?.[0];
        const nextQuiz = firstQuestion
          ? {
              q: firstQuestion.q,
              options: (firstQuestion.options || []).map(label => ({
                label,
                isCorrect: label === firstQuestion.answer,
              })),
              answer: firstQuestion.answer,
              explain: firstQuestion.explain || '',
            }
          : undefined;

        const splitSentences = pack.text
          .split(/(?<=[.!?])\s+/)
          .filter(Boolean);

        setPosts(previous =>
          previous.map(current => {
            if (current.postId !== post.postId || !current.microContext) {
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
                sentences:
                  splitSentences.length >= 2 ? splitSentences : [pack.text],
                source: pack.source === 'ai' ? 'ai' : 'card',
                variantIdx: current.microContext.variantIdx + 1,
                grammarNote:
                  pack.grammarNote || current.microContext.grammarNote,
                quiz: nextQuiz || current.microContext.quiz,
              },
            };
          }),
        );

        toast(`Đã tạo ngữ cảnh mới cho “${word.word}”.`, 'ok');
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
        loadingContextRef.current.delete(post.postId);
        if (mountedRef.current) {
          setContextLoading(previous => ({
            ...previous,
            [post.postId]: false,
          }));
        }
      }
    },
    [],
  );

  /* 15. UI Toggles & Refresh */
  const handleToggleSpoiler = useCallback((postId: string) => {
    setRevealedSpoilers(previous => ({
      ...previous,
      [postId]: !previous[postId],
    }));
  }, []);

  const handleToggleContextVi = useCallback((postId: string) => {
    setContextViOpen(previous => ({
      ...previous,
      [postId]: !previous[postId],
    }));
  }, []);

  const handleToggleCollocRow = useCallback((postId: string, index: number) => {
    const key = `${postId}:${index}`;
    setExpandedCollocs(previous => ({ ...previous, [key]: !previous[key] }));
  }, []);

  const handleToggleAllCollocs = useCallback(
    (post: FeedPost) => {
      const rows = post.collocation?.rows || [];
      if (!rows.length) return;

      setExpandedCollocs(previous => {
        const allOpen = rows.every((_, index) =>
          Boolean(previous[`${post.postId}:${index}`]),
        );
        const next = { ...previous };
        rows.forEach((_, index) => {
          next[`${post.postId}:${index}`] = !allOpen;
        });
        return next;
      });
    },
    [],
  );

  const handleToggleReviewReveal = useCallback((postId: string) => {
    setReviewRevealed(previous => ({
      ...previous,
      [postId]: !previous[postId],
    }));
  }, []);

  const handleRefresh = useCallback(() => {
    resetAndGenerate(filter, navMode, selectedDeckId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [filter, navMode, selectedDeckId, resetAndGenerate]);

  /* 17. Empty State Copy */
  const emptyMessage = useMemo(() => {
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
    if (filter === 'quiz') {
      return {
        title: 'Chưa có bài Quiz trong nguồn đang chọn',
        desc: 'Chỉ Quiz tạo câu hỏi từ các thẻ trong nguồn này; đáp án nhiễu có thể lấy từ toàn bộ sổ từ.',
      };
    }
    if (navMode === 'review') {
      return {
        title: 'Chưa có từ nào cần ôn tập trong nguồn đang chọn',
        desc: 'Ôn tập hiển thị thẻ đã từng học hoặc có lịch sử ôn. Hãy quay lại Dành cho bạn hoặc Khám phá để học thẻ mới.',
      };
    }
    if (navMode === 'challenge') {
      return {
        title: 'Chưa có thử thách phù hợp trong nguồn đang chọn',
        desc: 'Thử thách tạo câu hỏi từ bài tập, ví dụ và lỗi sai của các thẻ trong nguồn này.',
      };
    }
    if (selectedDeckId !== 'all') {
      return {
        title: 'Chưa có bài đăng hợp lệ trong nguồn đang chọn',
        desc: 'Thử chọn một nguồn khác hoặc quay lại toàn bộ sổ từ. Thẻ ngữ pháp và thẻ tự tạo cũng được hiển thị nếu có nội dung.',
      };
    }
    if (navMode === 'discover') {
      return {
        title: 'Chưa có thẻ mới để khám phá',
        desc: 'Khám phá ưu tiên thẻ mới hoặc ít gặp trong nguồn đang chọn. Hãy thử Dành cho bạn nếu muốn trộn nội dung.',
      };
    }
    return {
      title: 'Chưa có bài đăng hợp lệ trong nguồn đang chọn',
      desc: 'Kiểm tra nội dung thẻ hoặc chọn lại nguồn. Thẻ ngữ pháp và thẻ tự tạo cũng được hỗ trợ.',
    };
  }, [filter, navMode, selectedDeckId]);

  /* 18. Render */
  return (
    <div className="feed-page">
      <FeedHeader
        navMode={navMode}
        filter={filter}
        availableCount={availableCount}
        visibleCount={posts.length}
        sessionReviewed={sessionReviewed}
        comboStreak={comboStreak}
        repeatActive={repeatActive}
        onNavChange={handleNavChange}
        onFilterChange={handleFilterChange}
        onRefresh={handleRefresh}
        onStopAudio={handleStopAudio}
      />

      <section
        className={`feed-session-progress${milestoneCelebration ? ' is-celebrating' : ''}`}
        aria-label={`Mục tiêu phiên: ${sessionCompleted}/${nextFeedSessionGoal(sessionCompleted)} bài`}
        aria-live="polite"
      >
        <div className="feed-session-copy">
          <span>🎯 Mục tiêu phiên</span>
          <b>
            {sessionCompleted}/{nextFeedSessionGoal(sessionCompleted)} bài
          </b>
        </div>
        <div
          className="feed-session-track"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={nextFeedSessionGoal(sessionCompleted)}
          aria-valuenow={sessionCompleted}
        >
          <span
            className="feed-session-fill"
            style={{
              transform: `scaleX(${Math.min(
                1,
                sessionCompleted / nextFeedSessionGoal(sessionCompleted),
              )})`,
            }}
          />
        </div>
        {milestoneCelebration && (
          <span className="feed-session-cheer">
            🎉 Mốc {sessionCompleted} bài hoàn thành!
            <span className="feed-session-confetti" aria-hidden="true">
              <i>✦</i>
              <i>✧</i>
              <i>✦</i>
              <i>✧</i>
            </span>
          </span>
        )}
      </section>

      {/* Thanh chọn Bộ từ / Thư mục đẩy thẳng lên Newsfeed */}
      {totalWords > 0 && (
        <section
          className="card"
          style={{
            padding: '10px 14px',
            marginBottom: 12,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 10,
            justifyContent: 'space-between',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              flexWrap: 'wrap',
              flex: 1,
            }}
          >
            <span className="small muted" style={{ fontWeight: 600 }}>
              📁 Nguồn từ trên Newsfeed:
            </span>
            <select
              value={selectedDeckId}
              onChange={e => handleSelectDeck(e.target.value, true)}
              style={{
                padding: '6px 10px',
                borderRadius: 8,
                border: '1px solid var(--line)',
                background: 'var(--bg)',
                color: 'var(--ink)',
                fontSize: 13,
                fontWeight: 600,
                maxWidth: 280,
              }}
            >
              <option value="all">
                🌐 Tất cả bộ từ ({totalWords} từ)
              </option>
              {availableDecks.map(d => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.count} từ)
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn small"
              aria-expanded={multiSelectOpen}
              onClick={() =>
                multiSelectOpen
                  ? setMultiSelectOpen(false)
                  : openMultiSourcePicker()
              }
            >
              ☑ Chọn nhiều mục
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {selectedDeckId !== 'all' && (
              <button
                type="button"
                className="btn small"
                onClick={() => handleSelectDeck('all', true)}
              >
                Hiện tất cả bộ
              </button>
            )}
            <button
              type="button"
              className="btn small primary"
              onClick={() => {
                handleFilterChange('all');
                handleNavChange('foryou');
                resetAndGenerate('all', 'foryou', selectedDeckId);
                toast(
                  selectedDeckId === 'all'
                    ? 'Đã nạp toàn bộ từ vựng (đã học & chưa học) lên Newsfeed!'
                    : 'Đã đẩy toàn bộ từ trong nguồn đang chọn lên Newsfeed!',
                  'ok',
                );
              }}
              title="Đưa tất cả từ (cả đã học lẫn chưa học) của bộ đang chọn lên Bảng tin"
            >
              🚀 Đẩy tất cả lên Newsfeed
            </button>
          </div>
          {multiSelectOpen && (
            <div
              className="card"
              style={{
                flexBasis: '100%',
                padding: 12,
                display: 'grid',
                gap: 10,
              }}
            >
              <div className="small muted">
                Chọn folder hoặc bộ cố định; Newsfeed sẽ gộp tất cả deck đã chọn.
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: 12,
                }}
              >
                <div>
                  <b className="small">📁 Folder</b>
                  {multiSourceGroups.folders.map(folder => {
                    const folderDeckIds = (S.profile.decks || [])
                      .filter(deck => deck.folder === folder.folderId)
                      .map(deck => `deck:${deck.id}`);
                    const checked =
                      pendingMultiSources.includes(folder.id) ||
                      (folderDeckIds.length > 0 &&
                        folderDeckIds.every(id =>
                          pendingMultiSources.includes(id),
                        ));
                    return (
                      <label
                        key={folder.id}
                        className="small"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 7,
                          padding: '4px 0',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={event => {
                            const isChecked = event.target.checked;
                            setPendingMultiSources(current => {
                              const withoutFolder = current.filter(
                                id =>
                                  id !== folder.id &&
                                  (isChecked || !folderDeckIds.includes(id)),
                              );
                              return isChecked
                                ? [...withoutFolder, folder.id]
                                : withoutFolder;
                            });
                          }}
                        />
                        <span>{folder.label} ({folder.count})</span>
                      </label>
                    );
                  })}
                </div>
                {[
                  {
                    title: '📚 Bộ từ vựng',
                    items: multiSourceGroups.vocabularyDecks,
                  },
                  {
                    title: '🧩 Chủ điểm Ngữ pháp',
                    items: multiSourceGroups.grammarDecks,
                  },
                ].map(group => (
                  <div key={group.title}>
                    <b className="small">{group.title}</b>
                    {group.items.map(deck => (
                      <label
                        key={deck.id}
                        className="small"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 7,
                          padding: '4px 0',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={pendingMultiSources.includes(deck.id)}
                          onChange={event => {
                            const isChecked = event.target.checked;
                            const sourceDeck = S.profile.decks.find(
                              item => `deck:${item.id}` === deck.id,
                            );
                            setPendingMultiSources(current => {
                              const folderScope = sourceDeck?.folder
                                ? `folder:${sourceDeck.folder}`
                                : '';
                              const expandedSelection =
                                folderScope && current.includes(folderScope)
                                  ? [
                                      ...current.filter(
                                        id => id !== folderScope,
                                      ),
                                      ...(S.profile.decks || [])
                                        .filter(
                                          item =>
                                            item.folder === sourceDeck?.folder,
                                        )
                                        .map(item => `deck:${item.id}`),
                                    ]
                                  : current;
                              return isChecked
                                ? expandedSelection.includes(deck.id)
                                  ? expandedSelection
                                  : [...expandedSelection, deck.id]
                                : expandedSelection.filter(
                                    id => id !== deck.id,
                                  );
                            });
                          }}
                        />
                        <span>{deck.label} ({deck.count})</span>
                      </label>
                    ))}
                    {!group.items.length && (
                      <div className="small muted">Chưa có mục nào.</div>
                    )}
                  </div>
                ))}
              </div>
              <div className="row">
                <button
                  type="button"
                  className="btn small primary"
                  onClick={applyMultiSources}
                >
                  Áp dụng lên Newsfeed
                </button>
                <button
                  type="button"
                  className="btn small"
                  onClick={() => setMultiSelectOpen(false)}
                >
                  Hủy
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {!totalWords ? (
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
            {selectedDeckId !== 'all' && (
              <button
                type="button"
                className="btn primary"
                onClick={() => handleSelectDeck('all', true)}
              >
                Xem tất cả bộ từ
              </button>
            )}
            {filter !== 'all' && (
              <button
                type="button"
                className="btn"
                onClick={() => handleFilterChange('all')}
              >
                Xem tất cả trạng thái
              </button>
            )}
            {navMode !== 'foryou' && (
              <button
                type="button"
                className="btn"
                onClick={() => handleNavChange('foryou')}
              >
                Sang tab Dành cho bạn
              </button>
            )}
          </div>
        </section>
      ) : (
        <div className="feed-stream">
          {posts.map(post => {
            const word = S.words.get(post.wordId);
            if (!word) return null;

            return (
              <FeedPostCard
                key={post.postId}
                post={post}
                word={word}
                starred={starredOverrides[post.wordId] ?? word.starred}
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
                isSpeakingThis={
                  repeatActive && activeAudioPostId === post.postId
                }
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
                onLookupText={onLookupText}
              />
            );
          })}

          <div ref={sentinelRef} className="feed-load-more">
            <button type="button" className="btn" onClick={loadMore}>
              {exhausted ? '↻ Tiếp tục vòng mới' : 'Tải thêm bài trên Bảng Tin'}
            </button>
          </div>
        </div>
      )}

      <AudioRepeatPopover anchor={popover} onClose={closePopover} />
      {floatingFeedback.map(item => (
        <span
          key={item.id}
          className={`feed-floating-feedback ${item.kind}`}
          style={{ left: item.x, top: item.y }}
          aria-hidden="true"
        >
          {item.label}
        </span>
      ))}
    </div>
  );
};