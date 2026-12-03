import React, { useState } from 'react';
import type { FeedChoiceOption, FeedPost, WordItem } from '../../core/types';
import { looseEq, norm } from '../../core/utils';

interface QuizProps {
  post: FeedPost;
  word: WordItem;
  pickedOption?: string;
  fillInputValue: string;
  fillSubmitted?: { value: string; isCorrect: boolean };
  mistakePickedIdx?: number;
  listeningRate: 0.8 | 1.0;
  isSpeakingChallenge: boolean;
  onSelectChoice: (postId: string, opt: FeedChoiceOption, anchor?: HTMLElement) => void;
  onFillInputChange: (postId: string, val: string) => void;
  onFillSubmit: (post: FeedPost, anchor?: HTMLElement) => void;
  onSelectMistake: (postId: string, idx: number, isCorrect: boolean, anchor?: HTMLElement) => void;
  onPlayListening: (post: FeedPost, rate: 0.8 | 1.0) => void;
  onToggleListeningRate: (postId: string) => void;
  onOpenWord: (wordId: string) => void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

export const FeedQuizFormats: React.FC<QuizProps> = ({
  post,
  word,
  pickedOption,
  fillInputValue,
  fillSubmitted,
  mistakePickedIdx,
  listeningRate,
  isSpeakingChallenge,
  onSelectChoice,
  onFillInputChange,
  onFillSubmit,
  onSelectMistake,
  onPlayListening,
  onToggleListeningRate,
  onOpenWord,
}) => {
  const [showFillHint, setShowFillHint] = useState(false);

  /* ---- FORMAT 2: GUESS THE MEANING ---- */
  if (post.type === 'guess_meaning' && post.guessMeaning) {
    const gm = post.guessMeaning;
    const isCorrect = pickedOption
      ? gm.options.some(o => o.label === pickedOption && o.isCorrect)
      : false;

    return (
      <div className="feed-fmt-quiz">
        <div className="feed-quiz-headword">
          <button type="button" className="feed-spotlight-word" onClick={() => onOpenWord(word.id)}>
            {gm.word}
          </button>
          <div className="feed-ipa-line">
            {gm.ipa && <span>{gm.ipa}</span>}
            {gm.pos && <span>· {gm.pos}</span>}
          </div>
        </div>

        <p className="feed-quiz-prompt">
          {gm.prompt || 'Chọn nghĩa tiếng Việt đúng nhất:'}
        </p>

        <div className="feed-choice-list">
          {gm.options.map((opt, idx) => {
            const chosen = pickedOption === opt.label;
            let cls = 'feed-choice-btn';
            if (pickedOption) {
              if (opt.isCorrect) cls += ' correct';
              else if (chosen) cls += ' wrong';
            }
            return (
              <button
                key={opt.label}
                type="button"
                className={cls}
                disabled={Boolean(pickedOption)}
                onClick={event => onSelectChoice(post.postId, opt, event.currentTarget)}
              >
                <span className="feed-choice-key">{OPTION_LETTERS[idx]}</span>
                <span className="feed-choice-label">{opt.label}</span>
                {pickedOption && opt.isCorrect && <span className="feed-choice-mark">✓</span>}
                {pickedOption && chosen && !opt.isCorrect && <span className="feed-choice-mark">✗</span>}
              </button>
            );
          })}
        </div>

        {pickedOption && (
          <div className={`feed-quiz-feedback ${isCorrect ? 'ok' : 'bad'}`}>
            <div className="feed-quiz-feedback-title">
              {isCorrect ? '✓ Chính xác!' : `✗ Chưa đúng — Đáp án: “${gm.correctAnswer}”`}
            </div>
            <p className="small">{gm.explain}</p>
            {gm.example && (
              <p className="feed-quiz-ex">
                “{gm.example}”{gm.exampleVi ? ` — ${gm.exampleVi}` : ''}
              </p>
            )}
          </div>
        )}
      </div>
    );
  }

  /* ---- FORMAT 3: SOCIAL POLL (No fake percentages, no spoiled headword) ---- */
  if (post.type === 'social_poll' && post.socialPoll) {
    const sp = post.socialPoll;
    const isCorrect = pickedOption ? norm(pickedOption) === norm(sp.expectedWord) : false;

    return (
      <div className="feed-fmt-poll">
        <p className="feed-quiz-prompt">Chọn từ phù hợp điền vào chỗ trống:</p>

        <p className="feed-cloze-sentence">
          {sp.before}
          <span className={`feed-blank-slot ${pickedOption ? (isCorrect ? 'ok' : 'reveal') : ''}`}>
            {pickedOption ? sp.expectedWord : '_____'}
          </span>
          {sp.after}
        </p>

        <div className="feed-choice-list">
          {sp.options.map((opt, idx) => {
            const chosen = pickedOption === opt.label;
            let cls = 'feed-choice-btn';
            if (pickedOption) {
              if (opt.isCorrect) cls += ' correct';
              else if (chosen) cls += ' wrong';
            }
            return (
              <button
                key={opt.label}
                type="button"
                className={cls}
                disabled={Boolean(pickedOption)}
                onClick={event => onSelectChoice(post.postId, opt, event.currentTarget)}
              >
                <span className="feed-choice-key">{OPTION_LETTERS[idx]}</span>
                <span className="feed-choice-label en">{opt.label}</span>
                {pickedOption && opt.isCorrect && <span className="feed-choice-mark">✓</span>}
                {pickedOption && chosen && !opt.isCorrect && <span className="feed-choice-mark">✗</span>}
              </button>
            );
          })}
        </div>

        {pickedOption && (
          <div className={`feed-quiz-feedback ${isCorrect ? 'ok' : 'bad'}`}>
            <div className="feed-quiz-feedback-title">
              {isCorrect ? '✓ Chuẩn xác!' : `✗ Đáp án đúng là “${sp.expectedWord}”`}
            </div>
            <p className="small">{sp.explain}</p>
            <p className="small muted">Dịch câu: {sp.sentenceVi}</p>
          </div>
        )}
      </div>
    );
  }

  /* ---- FORMAT 7: LISTENING CHALLENGE (Zero spoiler before answer) ---- */
  if (post.type === 'listening' && post.listening) {
    const ls = post.listening;
    const isCorrect = pickedOption ? norm(pickedOption) === norm(ls.targetWord) || ls.options.some(o => o.label === pickedOption && o.isCorrect) : false;

    return (
      <div className="feed-fmt-listening">
        <p className="feed-quiz-prompt">Nghe phát âm và chọn từ đúng:</p>

        <div className="feed-listen-stage">
          <button
            type="button"
            className={`btn ${isSpeakingChallenge ? 'primary' : ''}`}
            onClick={() => onPlayListening(post, listeningRate)}
          >
            {isSpeakingChallenge ? '🔊 Đang phát âm…' : '▶ Phát âm thanh'}
          </button>
          <button
            type="button"
            className={`feed-mini-pill ${listeningRate === 0.8 ? 'on' : ''}`}
            onClick={() => onToggleListeningRate(post.postId)}
            title="Chuyển tốc độ nghe 1x / 0.8x"
          >
            Tốc độ {listeningRate === 0.8 ? '0.8x' : '1x'}
          </button>
        </div>

        <div className="feed-choice-list">
          {ls.options.map((opt, idx) => {
            const chosen = pickedOption === opt.label;
            let cls = 'feed-choice-btn';
            if (pickedOption) {
              if (opt.isCorrect) cls += ' correct';
              else if (chosen) cls += ' wrong';
            }
            return (
              <button
                key={opt.label}
                type="button"
                className={cls}
                disabled={Boolean(pickedOption)}
                onClick={event => onSelectChoice(post.postId, opt, event.currentTarget)}
              >
                <span className="feed-choice-key">{OPTION_LETTERS[idx]}</span>
                <span className="feed-choice-label en">{opt.label}</span>
                {pickedOption && opt.isCorrect && <span className="feed-choice-mark">✓</span>}
                {pickedOption && chosen && !opt.isCorrect && <span className="feed-choice-mark">✗</span>}
              </button>
            );
          })}
        </div>

        {pickedOption && (
          <div className={`feed-quiz-feedback ${isCorrect ? 'ok' : 'bad'}`}>
            <div className="feed-quiz-feedback-title">
              <button type="button" className="feed-inline-title-btn" onClick={() => onOpenWord(word.id)}>
                {ls.targetWord}
              </button>
              {ls.targetIpa && <span className="feed-ipa-inline"> {ls.targetIpa}</span>}
              {ls.targetPos && <span className="muted small"> · {ls.targetPos}</span>}
            </div>
            <p className="small">
              Nghĩa: <b>{ls.targetVi}</b>
            </p>
            {ls.example && (
              <p className="feed-quiz-ex">
                “{ls.example}”{ls.exampleVi ? ` — ${ls.exampleVi}` : ''}
              </p>
            )}
          </div>
        )}
      </div>
    );
  }

  /* ---- FORMAT 8: FILL IN THE BLANK (Active recall input, zero spoiler) ---- */
  if (post.type === 'fill_blank' && post.fillBlank) {
    const fb = post.fillBlank;
    const done = Boolean(fillSubmitted);

    return (
      <div className="feed-fmt-fill">
        <div className="feed-fill-hints">
          <span className="feed-quiz-prompt">Điền từ đúng vào chỗ trống:</span>
          <div className="feed-fill-hint-tags">
            {fb.hintPos && <span className="feed-chip-tag">{fb.hintPos}</span>}
            {!done && fb.hintFirstLetter && (
              <span className="feed-chip-tag">Bắt đầu bằng “{fb.hintFirstLetter}…”</span>
            )}
            {!done && (
              <button
                type="button"
                className="feed-mini-pill"
                onClick={() => setShowFillHint(s => !s)}
              >
                {showFillHint ? 'Ẩn gợi ý nghĩa' : '💡 Gợi ý nghĩa'}
              </button>
            )}
          </div>
        </div>

        {showFillHint && !done && (
          <div className="feed-fill-meaning-hint">Gợi ý nghĩa: {fb.hintMeaning}</div>
        )}

        <p className="feed-cloze-sentence">
          {fb.before}
          <span className={`feed-blank-slot ${done ? (fillSubmitted?.isCorrect ? 'ok' : 'reveal') : ''}`}>
            {done ? fb.expectedWord : '_____'}
          </span>
          {fb.after}
        </p>

        {!done ? (
          <form
            className="feed-fill-form"
            onSubmit={e => {
              e.preventDefault();
              if (!fillInputValue.trim()) return;
              onFillSubmit(
                post,
                e.currentTarget.querySelector<HTMLButtonElement>('button[type="submit"]') ||
                  undefined,
              );
            }}
          >
            <input
              type="text"
              className="feed-fill-input"
              value={fillInputValue}
              onChange={e => onFillInputChange(post.postId, e.target.value)}
              placeholder="Nhập từ tiếng Anh…"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
            />
            <button type="submit" className="btn sm primary" disabled={!fillInputValue.trim()}>
              Kiểm tra
            </button>
          </form>
        ) : (
          <div className={`feed-quiz-feedback ${fillSubmitted?.isCorrect ? 'ok' : 'bad'}`}>
            <div className="feed-quiz-feedback-title">
              {fillSubmitted?.isCorrect
                ? `✓ Chính xác: “${fb.expectedWord}”`
                : `✗ Bạn nhập “${fillSubmitted?.value}” — Đáp án đúng: “${fb.expectedWord}”`}
            </div>
            <p className="small">{fb.explain}</p>
            <p className="small muted">Dịch câu: {fb.sentenceVi}</p>
          </div>
        )}
      </div>
    );
  }

  /* ---- FORMAT 9: COMMON MISTAKES ---- */
  if (post.type === 'common_mistakes' && post.commonMistakes) {
    const cm = post.commonMistakes;
    const answered = typeof mistakePickedIdx === 'number';
    const pickedOpt = answered ? cm.options[mistakePickedIdx!] : undefined;

    return (
      <div className="feed-fmt-mistakes">
        <p className="feed-quiz-prompt">
          {cm.prompt || (
            <>
              Chọn cách viết <b>đúng</b> cho từ{' '}
              <button
                type="button"
                className="feed-inline-word-link"
                onClick={() => onOpenWord(word.id)}
              >
                {cm.targetWord}
              </button>
              :
            </>
          )}
        </p>

        <div className="feed-choice-list">
          {cm.options.map((opt, idx) => {
            const chosen = mistakePickedIdx === idx;
            let cls = 'feed-choice-btn';
            if (answered) {
              if (opt.isCorrect) cls += ' correct';
              else if (chosen) cls += ' wrong';
            }
            return (
              <button
                key={idx}
                type="button"
                className={cls}
                disabled={answered}
                onClick={event =>
                  onSelectMistake(post.postId, idx, opt.isCorrect, event.currentTarget)
                }
              >
                <span className="feed-choice-key">{OPTION_LETTERS[idx]}</span>
                <span className="feed-choice-label en">{opt.text}</span>
                {answered && opt.isCorrect && <span className="feed-choice-mark">✓</span>}
                {answered && chosen && !opt.isCorrect && <span className="feed-choice-mark">✗</span>}
              </button>
            );
          })}
        </div>

        {answered && (
          <div className={`feed-quiz-feedback ${pickedOpt?.isCorrect ? 'ok' : 'bad'}`}>
            <div className="feed-quiz-feedback-title">
              {pickedOpt?.isCorrect ? '✓ Đúng rồi!' : '✗ Cẩn thận lỗi người Việt hay mắc nhé'}
            </div>
            <p className="small">{cm.why}</p>
          </div>
        )}
      </div>
    );
  }

  return null;
};

export function checkFillBlankAnswer(post: FeedPost, input: string): boolean {
  const fb = post.fillBlank;
  if (!fb) return false;
  return fb.acceptedAnswers.some(ans => looseEq(input, ans));
}
