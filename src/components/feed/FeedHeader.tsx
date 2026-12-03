import React from 'react';
import type { FeedFilter, FeedNavMode } from '../../core/types';

export const NAV_OPTIONS: { id: FeedNavMode; label: string; icon: string }[] = [
  { id: 'discover', label: 'Khám phá', icon: '🧭' },
  { id: 'foryou', label: 'Dành cho bạn', icon: '✨' },
  { id: 'review', label: 'Ôn tập', icon: '🔄' },
  { id: 'challenge', label: 'Thử thách', icon: '🎯' },
];

export const FILTER_OPTIONS: { id: FeedFilter; label: string }[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'starred', label: '⭐ Quan trọng' },
  { id: 'hard', label: '🔥 Hay quên' },
  { id: 'due', label: '⏰ Đến hạn' },
  { id: 'quiz', label: '🎯 Chỉ Quiz' },
];

interface FeedHeaderProps {
  navMode: FeedNavMode;
  filter: FeedFilter;
  availableCount: number;
  visibleCount: number;
  sessionReviewed: number;
  comboStreak: number;
  repeatActive: boolean;
  onNavChange: (mode: FeedNavMode) => void;
  onFilterChange: (filter: FeedFilter) => void;
  onRefresh: () => void;
  onStopAudio: () => void;
}

const FeedHeaderComponent: React.FC<FeedHeaderProps> = ({
  navMode,
  filter,
  availableCount,
  visibleCount,
  sessionReviewed,
  comboStreak,
  repeatActive,
  onNavChange,
  onFilterChange,
  onRefresh,
  onStopAudio,
}) => {
  return (
    <header className="feed-sticky-bar">
      <div className="feed-head-top">
        <div className="feed-title-wrap">
          <h1 className="feed-title">Bảng Tin Từ Vựng</h1>
          <p className="feed-subtitle num">
            <span>
              <b>{availableCount}</b> bài
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Hiển thị <b>{visibleCount}</b>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Đã học <b>{sessionReviewed}</b> từ
            </span>
            {comboStreak >= 2 && (
              <span className="feed-combo-badge" aria-live="polite">
                🔥 {comboStreak}x Combo
              </span>
            )}
          </p>
        </div>

        <div className="feed-head-actions">
          {repeatActive && (
            <button
              type="button"
              className="btn sm danger"
              onClick={onStopAudio}
              title="Dừng phát âm thanh"
            >
              ■ Dừng đọc
            </button>
          )}
          <button
            type="button"
            className="btn sm feed-refresh-btn"
            onClick={onRefresh}
            title="Làm mới bảng tin với thứ tự ngẫu nhiên mới"
          >
            ↻ Làm mới
          </button>
        </div>
      </div>

      {/* Smart Feed Navigation */}
      <nav className="feed-nav-tabs" role="tablist" aria-label="Chế độ bảng tin">
        {NAV_OPTIONS.map(opt => {
          const active = navMode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`feed-nav-tab ${active ? 'active' : ''}`}
              onClick={() =>
                React.startTransition(() => onNavChange(opt.id))
              }
            >
              <span aria-hidden="true">{opt.icon}</span>
              <span>{opt.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Filter Bar */}
      <div className="feed-filters-row" role="tablist" aria-label="Bộ lọc nội dung">
        {FILTER_OPTIONS.map(opt => {
          const active = filter === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`feed-filter-chip ${active ? 'active' : ''}`}
              onClick={() =>
                React.startTransition(() => onFilterChange(opt.id))
              }
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </header>
  );
};

export const FeedHeader = React.memo(FeedHeaderComponent);
