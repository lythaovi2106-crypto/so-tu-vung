import React from 'react';
import { POST_TYPE_META } from '../../core/feedEngine';
import type { FeedChoiceOption, FeedPost, WordItem } from '../../core/types';
import type { PopoverAnchor } from '../AudioRepeatPopover';
import { FeedActionBar, type PostRatingStatus } from './FeedActionBar';
import { FeedExploreFormats } from './FeedExploreFormats';
import { FeedQuizFormats } from './FeedQuizFormats';

interface FeedPostCardProps {
  post: FeedPost;
  word: WordItem;
  starred: boolean;
  spoilerOpen: boolean;
  contextViOpen: boolean;
  contextLoading: boolean;
  contextError?: string;
  expandedCollocs: Record<string, boolean>;
  reviewRevealed: boolean;
  pickedOption?: string;
  fillInputValue: string;
  fillSubmitted?: { value: string; isCorrect: boolean };
  mistakePickedIdx?: number;
  audioRate: 0.8 | 1.0;
  audioTarget: 'word' | 'example';
  isSpeakingThis: boolean;
  ratingStatus: PostRatingStatus;
  isRatingBusy: boolean;
  feedbackBanner?: string;
  onToggleSpoiler: (postId: string) => void;
  onToggleContextVi: (postId: string) => void;
  onRegenerateContext: (post: FeedPost, word: WordItem) => void;
  onToggleCollocRow: (postId: string, idx: number) => void;
  onToggleAllCollocs: (post: FeedPost) => void;
  onToggleReviewReveal: (postId: string) => void;
  onSelectChoice: (postId: string, opt: FeedChoiceOption) => void;
  onFillInputChange: (postId: string, val: string) => void;
  onFillSubmit: (post: FeedPost) => void;
  onSelectMistake: (postId: string, idx: number, isCorrect: boolean) => void;
  onPlayAudio: (post: FeedPost, target: 'word' | 'example', rate: 0.8 | 1.0) => void;
  onToggleRate: (postId: string) => void;
  onToggleAudioTarget: (postId: string) => void;
  onToggleStar: (word: WordItem) => void;
  onRemember: (post: FeedPost, word: WordItem) => void;
  onFuzzy: (post: FeedPost, word: WordItem) => void;
  onOpenWord: (wordId: string) => void;
  onOpenPopover: (anchor: PopoverAnchor) => void;
  onLookupText: (text: string, sentence: string) => void;
}

const EXPLORE_TYPES = new Set<FeedPost['type']>([
  'discovery',
  'micro_context',
  'collocation',
  'comparison',
  'smart_review',
]);

const FeedPostCardComponent: React.FC<FeedPostCardProps> = ({
  post,
  word,
  starred,
  spoilerOpen,
  contextViOpen,
  contextLoading,
  contextError,
  expandedCollocs,
  reviewRevealed,
  pickedOption,
  fillInputValue,
  fillSubmitted,
  mistakePickedIdx,
  audioRate,
  audioTarget,
  isSpeakingThis,
  ratingStatus,
  isRatingBusy,
  feedbackBanner,
  onToggleSpoiler,
  onToggleContextVi,
  onRegenerateContext,
  onToggleCollocRow,
  onToggleAllCollocs,
  onToggleReviewReveal,
  onSelectChoice,
  onFillInputChange,
  onFillSubmit,
  onSelectMistake,
  onPlayAudio,
  onToggleRate,
  onToggleAudioTarget,
  onToggleStar,
  onRemember,
  onFuzzy,
  onOpenWord,
  onOpenPopover,
  onLookupText,
}) => {
  const isQuizAnswered =
    Boolean(pickedOption) || Boolean(fillSubmitted) || typeof mistakePickedIdx === 'number';
  const hideClues = post.hideHeadwordBeforeAnswer && !isQuizAnswered;
  const typeMeta = POST_TYPE_META[post.type];
  const isExplore = EXPLORE_TYPES.has(post.type);

  const handleToggleStar = (targetWord: WordItem) => {
    const article = document.querySelector<HTMLElement>(`.feed-card[data-feed-post-id="${post.postId}"]`);
    const icon = article?.querySelector<HTMLElement>('.feed-action-bar > .feed-act-btn .feed-act-ic');
    if (icon) {
      icon.classList.remove('anim-pop');
      void icon.offsetWidth;
      icon.classList.add('anim-pop');
      icon.addEventListener('animationend', () => icon.classList.remove('anim-pop'), { once: true });
    }
    onToggleStar(targetWord);
  };

  return (
    <article
      className="feed-card"
      data-feed-type={post.type}
      data-feed-post-id={post.postId}
    >
      {/* Social Post Header */}
      <div className="feed-post-head">
        <div className="feed-post-author">
          <div className="feed-avatar" aria-hidden="true">
            {!hideClues && word.image ? (
              <img src={word.image} alt="" />
            ) : (
              <span>{!hideClues && word.emoji ? word.emoji : typeMeta.icon}</span>
            )}
          </div>
          <div className="feed-author-meta">
            <div className="feed-author-top">
              <span className="feed-deck-name">{post.deckName}</span>
              <span className="feed-status-tag">{post.statusLabel}</span>
            </div>
            <div className="feed-type-sub">
              <span>{typeMeta.icon}</span>
              <span>{post.typeLabel}</span>
            </div>
          </div>
        </div>

        {!hideClues && (
          <button
            type="button"
            className="feed-detail-link"
            onClick={() => onOpenWord(word.id)}
            title="Mở thẻ chi tiết"
          >
            Chi tiết ↗
          </button>
        )}
      </div>

      {/* Format-Specific Body */}
      <div className="feed-post-body">
        {isExplore ? (
          <FeedExploreFormats
            post={post}
            word={word}
            spoilerOpen={spoilerOpen}
            onToggleSpoiler={onToggleSpoiler}
            contextViOpen={contextViOpen}
            onToggleContextVi={onToggleContextVi}
            contextLoading={contextLoading}
            contextError={contextError}
            onRegenerateContext={onRegenerateContext}
            expandedCollocs={expandedCollocs}
            onToggleCollocRow={onToggleCollocRow}
            onToggleAllCollocs={onToggleAllCollocs}
            reviewRevealed={reviewRevealed}
            onToggleReviewReveal={onToggleReviewReveal}
            onOpenWord={onOpenWord}
            onOpenPopover={onOpenPopover}
            onLookupText={onLookupText}
          />
        ) : (
          <FeedQuizFormats
            post={post}
            word={word}
            pickedOption={pickedOption}
            fillInputValue={fillInputValue}
            fillSubmitted={fillSubmitted}
            mistakePickedIdx={mistakePickedIdx}
            listeningRate={audioRate}
            isSpeakingChallenge={isSpeakingThis}
            onSelectChoice={onSelectChoice}
            onFillInputChange={onFillInputChange}
            onFillSubmit={onFillSubmit}
            onSelectMistake={onSelectMistake}
            onPlayListening={(p, r) => onPlayAudio(p, 'word', r)}
            onToggleListeningRate={onToggleRate}
            onOpenWord={onOpenWord}
          />
        )}
      </div>

      {/* Inline FSRS Feedback */}
      {feedbackBanner && (
        <div className="feed-fsrs-banner" role="status">
          {feedbackBanner}
        </div>
      )}

      {/* Standardized 4-Action Social Bar */}
      <FeedActionBar
        post={post}
        word={word}
        rate={audioRate}
        audioTarget={audioTarget}
        isSpeakingThis={isSpeakingThis}
        ratingStatus={ratingStatus}
        isRatingBusy={isRatingBusy}
        starred={starred}
        canRevealExampleAudio={!hideClues}
        onPlayAudio={onPlayAudio}
        onToggleRate={onToggleRate}
        onToggleAudioTarget={onToggleAudioTarget}
        onToggleStar={handleToggleStar}
        onRemember={onRemember}
        onFuzzy={onFuzzy}
      />
    </article>
  );
};

export const FeedPostCard = React.memo(FeedPostCardComponent, (previous, next) => {
  const rows = previous.post.collocation?.rows || [];
  const collocationsUnchanged =
    rows.length === (next.post.collocation?.rows || []).length &&
    rows.every(
      (_, index) =>
        previous.expandedCollocs[`${previous.post.postId}:${index}`] ===
        next.expandedCollocs[`${next.post.postId}:${index}`],
    );
  if (!collocationsUnchanged) return false;

  const { expandedCollocs: _previousCollocs, ...previousProps } = previous;
  const { expandedCollocs: _nextCollocs, ...nextProps } = next;
  const keys = Object.keys(previousProps) as (keyof typeof previousProps)[];
  return (
    keys.length === Object.keys(nextProps).length &&
    keys.every(key => Object.is(previousProps[key], nextProps[key]))
  );
});
