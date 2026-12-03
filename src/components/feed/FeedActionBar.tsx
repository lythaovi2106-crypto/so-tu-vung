import React from 'react';
import type { FeedPost, WordItem } from '../../core/types';

export type PostRatingStatus = 'remembered' | 'fuzzy' | undefined;

interface FeedActionBarProps {
  post: FeedPost;
  word: WordItem;
  rate: 0.8 | 1.0;
  audioTarget: 'word' | 'example';
  isSpeakingThis: boolean;
  ratingStatus: PostRatingStatus;
  isRatingBusy: boolean;
  starred: boolean;
  canRevealExampleAudio: boolean;
  onPlayAudio: (post: FeedPost, target: 'word' | 'example', rate: 0.8 | 1.0) => void;
  onToggleRate: (postId: string) => void;
  onToggleAudioTarget: (postId: string) => void;
  onToggleStar: (word: WordItem) => void;
  onRemember: (post: FeedPost, word: WordItem, anchor?: HTMLElement) => void;
  onFuzzy: (post: FeedPost, word: WordItem, anchor?: HTMLElement) => void;
}

export const FeedActionBar: React.FC<FeedActionBarProps> = ({
  post,
  word,
  rate,
  audioTarget,
  isSpeakingThis,
  ratingStatus,
  isRatingBusy,
  starred,
  canRevealExampleAudio,
  onPlayAudio,
  onToggleRate,
  onToggleAudioTarget,
  onToggleStar,
  onRemember,
  onFuzzy,
}) => {
  const hasExampleAudio = Boolean(post.exampleAudioText && canRevealExampleAudio);
  const effectiveTarget: 'word' | 'example' = hasExampleAudio && audioTarget === 'example' ? 'example' : 'word';
  const rated = Boolean(ratingStatus);

  return (
    <div className="feed-action-wrap">
      <div className="feed-action-bar" role="group" aria-label="Thanh tương tác bài đăng">
        {/* 1. Nghe */}
        <div className="feed-listen-group">
          <button
            type="button"
            className={`feed-act-btn ${isSpeakingThis ? 'is-active' : ''}`}
            onClick={() => onPlayAudio(post, effectiveTarget, rate)}
            title={
              effectiveTarget === 'example'
                ? `Nghe câu ví dụ (${rate}x)`
                : `Nghe phát âm (${rate}x)`
            }
          >
            <span className="feed-act-ic" aria-hidden="true">
              {isSpeakingThis ? '🔊' : '🔈'}
            </span>
            <span className="feed-act-lbl">{isSpeakingThis ? 'Đang phát' : 'Nghe'}</span>
          </button>
          <div className="feed-audio-pills">
            <button
              type="button"
              className={`feed-mini-pill ${rate === 0.8 ? 'on' : ''}`}
              onClick={() => onToggleRate(post.postId)}
              title="Chuyển tốc độ phát 1x / 0.8x"
              aria-label={`Tốc độ hiện tại ${rate}x, bấm để đổi`}
            >
              {rate === 0.8 ? '0.8x' : '1x'}
            </button>
            {hasExampleAudio && (
              <button
                type="button"
                className={`feed-mini-pill ${effectiveTarget === 'example' ? 'on' : ''}`}
                onClick={() => onToggleAudioTarget(post.postId)}
                title="Đổi giữa nghe từ và nghe câu ví dụ"
              >
                {effectiveTarget === 'example' ? 'Câu' : 'Từ'}
              </button>
            )}
          </div>
        </div>

        {/* 2. Ghim */}
        <button
          type="button"
          className={`feed-act-btn ${starred ? 'is-starred' : ''}`}
          onClick={() => onToggleStar(word)}
          aria-pressed={starred}
          title={starred ? 'Bỏ ghim từ quan trọng' : 'Ghim từ quan trọng'}
        >
          <span className="feed-act-ic" aria-hidden="true">
            {starred ? '★' : '☆'}
          </span>
          <span className="feed-act-lbl">{starred ? 'Đã ghim' : 'Ghim'}</span>
        </button>

        {/* 3. Đã nhớ (FSRS Rating 3 - Good) */}
        <button
          type="button"
          className={`feed-act-btn ${ratingStatus === 'remembered' ? 'is-ok' : ''}`}
          disabled={rated || isRatingBusy}
          onClick={event => onRemember(post, word, event.currentTarget)}
          title="Đánh dấu đã nhớ (FSRS Good)"
        >
          <span className="feed-act-ic" aria-hidden="true">
            {ratingStatus === 'remembered' ? '✓' : '👍'}
          </span>
          <span className="feed-act-lbl">
            {isRatingBusy ? 'Đang lưu…' : ratingStatus === 'remembered' ? 'Đã nhớ' : 'Đã nhớ'}
          </span>
        </button>

        {/* 4. Nhắc lại (FSRS Rating 1 - Again + Fuzzy Queue) */}
        <button
          type="button"
          className={`feed-act-btn ${ratingStatus === 'fuzzy' ? 'is-warn' : ''}`}
          disabled={rated || isRatingBusy}
          onClick={event => onFuzzy(post, word, event.currentTarget)}
          title="Đưa vào hàng đợi nhắc lại sớm (FSRS Again)"
        >
          <span className="feed-act-ic" aria-hidden="true">
            🔁
          </span>
          <span className="feed-act-lbl">
            {ratingStatus === 'fuzzy' ? 'Sẽ nhắc' : 'Nhắc lại'}
          </span>
        </button>
      </div>
    </div>
  );
};
