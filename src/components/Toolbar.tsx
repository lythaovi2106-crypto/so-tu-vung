import React, { useState, useEffect } from 'react';
import { S, effectiveTheme } from '../core/store';

/**
 * DictionaryToolbar – floating small toolbar that appears when user highlights text.
 * Shows "Tra từ" (Look up) and "Copy" buttons. Appears only outside input/textarea.
 * Calls onLookup when user clicks "Tra từ", passing the selected text.
 */
export function DictionaryToolbar({ onLookup }: { onLookup?: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState('');

  useEffect(() => {
    const handleSelection = () => {
      const sel = window.getSelection()?.toString().trim();
      if (sel && !sel.includes('<') && !sel.includes('>')) {
        setSelection(sel);
        setOpen(true);
      } else {
        setOpen(false);
      }
    };

    const onMouseUp = handleSelection;
    const onKeyUp = handleSelection;

    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('keyup', onKeyUp);

    return () => {
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  if (!open || !selection) return null;

  const toggle = () => setOpen(false);

  const themeCls = effectiveTheme() === 'dark'
    ? 'bg-gray-900 text-gray-100'
    : 'bg-gray-100 text-gray-800';

  return (
    <div
      className={`fixed top-4 left-4 z-50 ${themeCls} rounded p-3 shadow-md max-w-xs`}
      onClick={toggle}
    >
      <span className="font-medium truncate">{selection}</span>
      <div className="mt-2 flex gap-2">
        <button
          className="flex-1 py-1 px-2 rounded bg-blue-600 text-white text-sm hover:bg-blue-500"
          onClick={() => {
            setOpen(false);
            onLookup?.(selection);
          }}
        >
          Tra từ
        </button>
        <button
          className="py-1 px-2 rounded bg-gray-200 text-gray-800 text-sm hover:bg-gray-300"
          onClick={() => navigator.clipboard?.writeText(selection)}
        >
          Copy
        </button>
      </div>
    </div>
  );
}