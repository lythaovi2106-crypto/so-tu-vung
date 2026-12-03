import React, { useState, useEffect } from 'react';
import { effectiveTheme } from '../core/store';

function extractSelectionSentence(): string {
  const selection = window.getSelection();
  const node = selection?.anchorNode;
  const block =
    node?.parentElement?.closest(
      'p, blockquote, li, div.feed-fmt-context, div.card, td',
    ) || node?.parentElement;
  return (block?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 450);
}

interface DictionaryToolbarProps {
  onLookup?: (text: string, sentence?: string) => void;
  showQuickLookup?: boolean;
}

export function DictionaryToolbar({
  onLookup,
  showQuickLookup = false,
}: DictionaryToolbarProps) {
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState('');
  const [selectionSentence, setSelectionSentence] = useState('');
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickText, setQuickText] = useState('');

  useEffect(() => {
    const handleSelection = () => {
      const activeElement = document.activeElement;
      if (activeElement instanceof HTMLElement && activeElement.matches('input, textarea, select')) {
        return;
      }

      const sel = window.getSelection()?.toString().trim();
      if (sel && !sel.includes('<') && !sel.includes('>')) {
        setSelection(sel);
        setSelectionSentence(extractSelectionSentence());
        setOpen(true);
      } else {
        setOpen(false);
      }
    };

    document.addEventListener('selectionchange', handleSelection);
    window.addEventListener('mouseup', handleSelection);
    window.addEventListener('keyup', handleSelection);
    window.addEventListener('touchend', handleSelection);

    return () => {
      document.removeEventListener('selectionchange', handleSelection);
      window.removeEventListener('mouseup', handleSelection);
      window.removeEventListener('keyup', handleSelection);
      window.removeEventListener('touchend', handleSelection);
    };
  }, []);

  const themeCls =
    effectiveTheme() === 'dark'
      ? 'bg-gray-900 text-gray-100'
      : 'bg-gray-100 text-gray-800';

  return (
    <>
      {open && selection && (
        <div className={`dictionary-selection-toolbar fixed top-4 left-4 z-50 ${themeCls} rounded p-3 shadow-md max-w-xs`}>
          <span className="font-medium truncate">{selection}</span>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              className="flex-1 py-1 px-2 rounded bg-blue-600 text-white text-sm hover:bg-blue-500"
              onClick={() => {
                setOpen(false);
                onLookup?.(selection, selectionSentence);
              }}
            >
              🔍 Tra nghĩa AI
            </button>
            <button
              type="button"
              className="py-1 px-2 rounded bg-gray-200 text-gray-800 text-sm hover:bg-gray-300"
              onClick={() => {
                void navigator.clipboard?.writeText(selection);
                setOpen(false);
              }}
            >
              Copy
            </button>
          </div>
        </div>
      )}

      {showQuickLookup && (
        <div className="feed-dictionary-tool">
          {quickOpen ? (
            <form
              className="feed-quick-lookup"
              onSubmit={event => {
                event.preventDefault();
                const text = quickText.trim();
                if (!text) return;
                onLookup?.(text);
                setQuickText('');
                setQuickOpen(false);
              }}
            >
              <input
                autoFocus
                value={quickText}
                onChange={event => setQuickText(event.target.value)}
                placeholder="Nhập từ cần tra…"
                aria-label="Nhập từ cần tra bằng AI"
              />
              <button type="submit" disabled={!quickText.trim()}>
                Tra nghĩa
              </button>
              <button
                type="button"
                className="feed-quick-close"
                onClick={() => setQuickOpen(false)}
                aria-label="Đóng tra từ nhanh"
              >
                ×
              </button>
            </form>
          ) : (
            <button
              type="button"
              className="feed-dictionary-fab"
              onClick={() => setQuickOpen(true)}
            >
              🔍 Tra từ AI
            </button>
          )}
        </div>
      )}
    </>
  );
}
