import React, { useEffect, useRef, useState } from 'react';
import { RepeatController } from '../core/speech';
import { openWord } from '../core/store';
import type { RepeatSessionState } from '../core/types';

export interface PopoverAnchor {
  text: string;
  wordId?: string;
  wordLabel?: string;
  rect: { top: number; bottom: number; left: number; right: number; width: number };
  fromInlineWord?: boolean;
}

interface AudioRepeatPopoverProps {
  anchor: PopoverAnchor | null;
  onClose: () => void;
}

export const AudioRepeatPopover: React.FC<AudioRepeatPopoverProps> = ({ anchor, onClose }) => {
  const [times, setTimes] = useState<number>(3);
  const [pauseMs, setPauseMs] = useState<number>(1500);
  const [alternate, setAlternate] = useState<boolean>(true);
  const [repeatSt, setRepeatSt] = useState<RepeatSessionState>(() => RepeatController.getState());
  const boxRef = useRef<HTMLDivElement | null>(null);
  const openScrollY = useRef<number>(0);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    return RepeatController.subscribe(setRepeatSt);
  }, []);

  useEffect(() => {
    if (!anchor) return;
    openScrollY.current = window.scrollY;
    // Speak once only when anchor identity changes, never on parent re-renders
    RepeatController.speakOnce(anchor.text, 1.0, anchor.wordId);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        RepeatController.stop();
        onCloseRef.current();
      }
    };
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        const target = e.target as HTMLElement;
        if (target.closest('[data-popover-trigger="1"]')) return;
        onCloseRef.current();
      }
    };
    const onScroll = () => {
      if (Math.abs(window.scrollY - openScrollY.current) > 100) {
        RepeatController.stop();
        onCloseRef.current();
      }
    };

    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      window.removeEventListener('scroll', onScroll);
    };
  }, [anchor]);

  if (!anchor) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
  const popW = Math.min(312, vw - 24);
  const popH = 268;
  const preferBelow = anchor.rect.bottom + popH + 16 < vh;
  const top = preferBelow
    ? Math.min(vh - popH - 12, anchor.rect.bottom + 8)
    : Math.max(12, anchor.rect.top - popH - 8);
  const left = Math.max(12, Math.min(vw - popW - 12, anchor.rect.left));

  const isRunningThis = repeatSt.active && repeatSt.text === anchor.text;
  const maxLabel = repeatSt.times === Infinity ? '∞' : `${repeatSt.times}`;

  const handleTogglePlay = () => {
    if (isRunningThis) {
      RepeatController.stop();
    } else {
      RepeatController.start({
        text: anchor.text,
        wordId: anchor.wordId,
        times,
        pauseMs,
        alternate,
      });
    }
  };

  return (
    <div
      ref={boxRef}
      className="audio-popover"
      style={{ top: `${top}px`, left: `${left}px` }}
      role="dialog"
      aria-label="Điều khiển lặp âm thanh"
    >
      <div className="audio-popover-head">
        <span className="audio-popover-word" title={anchor.text}>
          🔊 {anchor.wordLabel || anchor.text}
        </span>
        <button
          type="button"
          className="icon-btn"
          style={{ width: 28, height: 28, fontSize: 13 }}
          onClick={() => {
            RepeatController.stop();
            onClose();
          }}
          aria-label="Đóng bộ điều khiển lặp"
        >
          ✕
        </button>
      </div>

      <div className="stack" style={{ gap: 6 }}>
        <div className="small muted">Số lần lặp</div>
        <div className="audio-seg">
          {[
            [1, '1x'],
            [3, '3x'],
            [5, '5x'],
            [Infinity, '∞'],
          ].map(([v, lbl]) => (
            <button
              key={String(lbl)}
              type="button"
              className={times === v ? 'on' : ''}
              onClick={() => setTimes(Number(v))}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      <div className="stack" style={{ gap: 6 }}>
        <div className="small muted">Khoảng nghỉ giữa các lần</div>
        <div className="audio-seg">
          {[
            [1000, '1.0s'],
            [1500, '1.5s'],
            [2000, '2.0s'],
          ].map(([ms, lbl]) => (
            <button
              key={String(lbl)}
              type="button"
              className={pauseMs === ms ? 'on' : ''}
              onClick={() => setPauseMs(Number(ms))}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      <label className="row small" style={{ cursor: 'pointer', gap: 8 }}>
        <input
          type="checkbox"
          checked={alternate}
          onChange={e => setAlternate(e.target.checked)}
        />
        <span>Xen kẽ tốc độ (1.0x → 0.8x → 1.0x)</span>
      </label>

      <div className="row between" style={{ gap: 8 }}>
        <span className="small muted num">
          {isRunningThis
            ? repeatSt.phase === 'pausing'
              ? `Đang nghỉ… (${repeatSt.currentIter}/${maxLabel})`
              : `Đang đọc ${repeatSt.currentRate}x (${repeatSt.currentIter}/${maxLabel})`
            : 'Sẵn sàng phát'}
        </span>
        <button
          type="button"
          className={`btn sm ${isRunningThis ? 'danger' : 'primary'}`}
          onClick={handleTogglePlay}
        >
          {isRunningThis ? '■ Dừng' : '▶ Phát'}
        </button>
      </div>

      {anchor.fromInlineWord && anchor.wordId && (
        <button
          type="button"
          className="btn sm ghost"
          style={{ justifyContent: 'flex-start', paddingLeft: 0 }}
          onClick={() => {
            RepeatController.stop();
            onClose();
            openWord(anchor.wordId!);
          }}
        >
          Xem chi tiết thẻ →
        </button>
      )}
    </div>
  );
};
