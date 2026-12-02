import React, { useState, useEffect } from 'react';
import { effectiveTheme } from '../core/store';
import { lookup, type DictionaryPayload } from '../core/dictionaryEngine';

/**
 * DictionaryDrawer – side drawer on Desktop, bottom sheet on Mobile.
 * Displays dictionary result fetched via Gemini API.
 */
export function DictionaryDrawer({
  open,
  selectedText,
  onClose,
}: {
  open: boolean;
  selectedText: string;
  onClose: () => void;
}) {
  const [data, setData] = useState<null | DictionaryPayload>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !selectedText) {
      setData(null);
      setError(null);
      return;
    }
    let isMounted = true;
    setLoading(true);
    setError(null);
    lookup({ selectedText })
      .then(res => {
        if (isMounted) {
          setData(res);
          setLoading(false);
        }
      })
      .catch(err => {
        if (isMounted) {
          setError(err?.message || 'Failed to lookup');
          setLoading(false);
        }
      });
    return () => {
      isMounted = false;
    };
  }, [open, selectedText]);

  const close = () => {
    setData(null);
    setError(null);
    onClose();
  };

  const themeCls = effectiveTheme() === 'dark'
    ? 'bg-gray-900 text-gray-100 border-gray-800'
    : 'bg-white text-gray-900 border-gray-200';

  if (!open) return null;

  return (
    <div
      className={`fixed right-0 bottom-0 w-full sm:w-96 max-h-[85vh] overflow-auto p-5 z-50 ${themeCls} shadow-2xl rounded-t-2xl sm:rounded-none border-t sm:border-l`}
      data-testid="dictionary-drawer"
    >
      <div className="flex items-center justify-between pb-3 border-b border-gray-200 dark:border-gray-800">
        <h2 className="text-xl font-bold">{selectedText || data?.headword || 'Dictionary'}</h2>
        <button
          type="button"
          className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 text-lg px-2 py-1"
          onClick={close}
        >
          ✕
        </button>
      </div>

      <div className="py-4 space-y-3">
        {loading ? (
          <div className="flex items-center justify-center py-8 text-sm text-gray-500">
            <span className="spin mr-2" /> Đang tra từ...
          </div>
        ) : error ? (
          <div className="p-3 bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-300 rounded text-sm">
            {error}
          </div>
        ) : data ? (
          <>
            <div className="flex items-center gap-2 flex-wrap">
              {data.ipa && <span className="text-sm font-mono text-blue-600 dark:text-blue-400">UK [{data.ipa}]</span>}
              {data.ipaUs && data.ipaUs !== data.ipa && <span className="text-sm font-mono text-blue-600 dark:text-blue-400">US [{data.ipaUs}]</span>}
              {data.posInContext && <span className="px-2 py-0.5 text-xs bg-gray-100 dark:bg-gray-800 rounded">{data.posInContext}</span>}
              {data.cefr && <span className="px-2 py-0.5 text-xs bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 rounded font-bold">{data.cefr}</span>}
            </div>

            <div>
              <div className="text-xs uppercase font-semibold text-gray-400 tracking-wider">Nghĩa trong ngữ cảnh</div>
              <div className="text-base font-semibold mt-0.5">{data.contextualMeaning}</div>
              {data.contextExplanation && <div className="text-sm text-gray-600 dark:text-gray-300 mt-1">{data.contextExplanation}</div>}
            </div>

            {data.viMeanings && data.viMeanings.length > 0 && (
              <div>
                <div className="text-xs uppercase font-semibold text-gray-400 tracking-wider mb-1">Các nét nghĩa</div>
                <ul className="space-y-1 text-sm">
                  {data.viMeanings.map((m, i) => (
                    <li key={i} className={`p-2 rounded ${m.isContextMatch ? 'bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800' : 'bg-gray-50 dark:bg-gray-800/50'}`}>
                      <span className="font-semibold">{m.meaning}</span> <span className="text-xs text-gray-400">({m.pos})</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {data.examples && data.examples.length > 0 && (
              <div>
                <div className="text-xs uppercase font-semibold text-gray-400 tracking-wider mb-1">Ví dụ thực chiến</div>
                <div className="space-y-2 text-sm">
                  {data.examples.map((ex, i) => (
                    <div key={i} className="p-2 bg-gray-50 dark:bg-gray-800/50 rounded">
                      <div className="font-medium">{ex.en}</div>
                      <div className="text-gray-500 dark:text-gray-400 text-xs mt-0.5">{ex.vi}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="text-sm text-gray-500 text-center py-4">Không tìm thấy thông tin từ vựng.</div>
        )}
      </div>

      <div className="pt-3 border-t border-gray-200 dark:border-gray-800 flex justify-end">
        <button
          type="button"
          className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-500 text-sm font-medium transition"
          onClick={close}
        >
          Đóng
        </button>
      </div>
    </div>
  );
}
