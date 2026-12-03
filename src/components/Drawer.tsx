import React, { useEffect, useState } from 'react';
import { lookup, mergeIntoNotebook, type DictionaryPayload } from '../core/dictionaryEngine';
import { RepeatController } from '../core/speech';
import { effectiveTheme, findByWord, openWord } from '../core/store';

function extractSelectionSentence(): string {
  try {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return '';
    const node = sel.anchorNode;
    const block =
      node?.parentElement?.closest('p, blockquote, li, div.feed-fmt-context, div.card, td') ||
      node?.parentElement;
    const raw = (block?.textContent || '').replace(/\s+/g, ' ').trim();
    if (!raw || raw.length > 450) return raw.slice(0, 260);
    return raw;
  } catch {
    return '';
  }
}

/**
 * DictionaryDrawer – side drawer on Desktop, bottom sheet on Mobile.
 * Displays contextual dictionary results + direct Save to Notebook action.
 */
export function DictionaryDrawer({
  open,
  selectedText,
  sentence: suppliedSentence = '',
  sourceModule = '',
  onClose,
}: {
  open: boolean;
  selectedText: string;
  sentence?: string;
  sourceModule?: string;
  onClose: () => void;
}) {
  const [data, setData] = useState<null | DictionaryPayload>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !selectedText) {
      setData(null);
      setError(null);
      setSavedId(null);
      return;
    }
    let isMounted = true;
    const sentence = suppliedSentence || extractSelectionSentence();
    setLoading(true);
    setError(null);
    setSavedId(null);

    lookup({ selectedText, sentence, paragraph: sentence, sourceModule })
      .then(res => {
        if (isMounted) {
          setData(res);
          const existing = findByWord(res.headword) || findByWord(res.lemma);
          if (existing) setSavedId(existing.id);
          setLoading(false);
        }
      })
      .catch(err => {
        if (isMounted) {
          setError(err?.message || 'Không tra cứu được từ vựng.');
          setLoading(false);
        }
      });
    return () => {
      isMounted = false;
    };
  }, [open, selectedText, suppliedSentence, sourceModule]);

  const close = () => {
    setData(null);
    setError(null);
    onClose();
  };

  const handleSave = async () => {
    if (!data || saving) return;
    setSaving(true);
    try {
      const saved = await mergeIntoNotebook(data);
      if (saved?.id) setSavedId(saved.id);
    } finally {
      setSaving(false);
    }
  };

  const themeCls =
    effectiveTheme() === 'dark'
      ? 'bg-gray-900 text-gray-100 border-gray-800'
      : 'bg-white text-gray-900 border-gray-200';

  if (!open) return null;

  const displayTitle = data?.headword || selectedText || 'Từ điển';
  const showLemmaBadge =
    data?.headword &&
    selectedText &&
    data.headword.toLowerCase() !== selectedText.trim().toLowerCase();

  return (
    <div
      className={`fixed right-0 bottom-0 w-full sm:w-[420px] max-h-[86vh] flex flex-col z-50 ${themeCls} shadow-2xl rounded-t-2xl sm:rounded-none border-t sm:border-l`}
      data-testid="dictionary-drawer"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-200 dark:border-gray-800 shrink-0">
        <div className="flex items-center gap-2 flex-wrap">
          <h2 className="text-xl font-bold">{displayTitle}</h2>
          {showLemmaBadge && (
            <span className="text-xs px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-300">
              từ “{selectedText.trim()}”
            </span>
          )}
          <button
            type="button"
            className="px-2 py-1 text-xs rounded-lg bg-gray-100 dark:bg-gray-800 hover:bg-blue-50 dark:hover:bg-blue-900/30 transition"
            onClick={() => RepeatController.speakOnce(displayTitle, 1.0)}
            title="Nghe phát âm"
          >
            🔊
          </button>
        </div>
        <button
          type="button"
          className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 text-lg px-2 py-1"
          onClick={close}
        >
          ✕
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="p-5 overflow-auto flex-1 space-y-4">
        {loading ? (
          <div className="flex items-center justify-center py-10 text-sm text-gray-500">
            <span className="spin mr-2" /> Đang tra từ & phân tích ngữ cảnh...
          </div>
        ) : error ? (
          <div className="p-3 bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-300 rounded-xl text-sm">
            {error}
          </div>
        ) : data ? (
          <>
            {(data.ipa || data.ipaUs || data.posInContext || data.cefr) && (
              <div className="flex items-center gap-2 flex-wrap">
                {data.ipa && (
                  <span className="text-sm font-mono text-blue-600 dark:text-blue-400">
                    UK {data.ipa}
                  </span>
                )}
                {data.ipaUs && data.ipaUs !== data.ipa && (
                  <span className="text-sm font-mono text-blue-600 dark:text-blue-400">
                    US {data.ipaUs}
                  </span>
                )}
                {data.posInContext && (
                  <span className="px-2 py-0.5 text-xs bg-gray-100 dark:bg-gray-800 rounded font-medium">
                    {data.posInContext}
                  </span>
                )}
                {data.cefr && (
                  <span className="px-2 py-0.5 text-xs bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 rounded font-bold">
                    {data.cefr}
                  </span>
                )}
              </div>
            )}

            {data.phraseSuggestion && (
              <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-xs">
                💡 Cụm từ đầy đủ trong câu: <b>{data.phraseSuggestion}</b>
              </div>
            )}

            {/* Contextual Meaning */}
            <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-900/20 border border-blue-200/80 dark:border-blue-800/70">
              <div className="text-xs uppercase font-semibold text-blue-600 dark:text-blue-400 tracking-wider">
                Nghĩa trong ngữ cảnh
              </div>
              <div className="text-base font-bold mt-1">
                {data.contextualMeaning || 'Chưa có dữ liệu nghĩa cho từ này'}
              </div>
              {data.grammarRole && (
                <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  Vai trò ngữ pháp: {data.grammarRole}
                </div>
              )}
              {data.contextExplanation && (
                <div className="text-sm text-gray-600 dark:text-gray-300 mt-1.5 leading-relaxed">
                  {data.contextExplanation}
                </div>
              )}
            </div>

            {data.defEn && (
              <div>
                <div className="text-xs uppercase font-semibold text-gray-400 tracking-wider mb-1">
                  Định nghĩa tiếng Anh
                </div>
                <p className="text-sm text-gray-700 dark:text-gray-300 italic">{data.defEn}</p>
              </div>
            )}

            {data.viMeanings && data.viMeanings.length > 0 && (
              <div>
                <div className="text-xs uppercase font-semibold text-gray-400 tracking-wider mb-1.5">
                  Các nét nghĩa
                </div>
                <ul className="space-y-1.5 text-sm">
                  {data.viMeanings.map((m, i) => (
                    <li
                      key={i}
                      className={`p-2.5 rounded-lg ${
                        m.isContextMatch
                          ? 'bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800'
                          : 'bg-gray-50 dark:bg-gray-800/50'
                      }`}
                    >
                      <span className="font-semibold">{m.meaning}</span>{' '}
                      {m.pos && <span className="text-xs text-gray-400">({m.pos})</span>}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {data.collocations && data.collocations.length > 0 && (
              <div>
                <div className="text-xs uppercase font-semibold text-gray-400 tracking-wider mb-1.5">
                  Cụm từ đi kèm (Collocations)
                </div>
                <div className="space-y-1 text-sm">
                  {data.collocations.map((c, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between gap-2 p-2 bg-gray-50 dark:bg-gray-800/50 rounded-lg"
                    >
                      <span className="font-medium text-blue-600 dark:text-blue-400">{c.en}</span>
                      <span className="text-xs text-gray-500 dark:text-gray-400 text-right">{c.vi}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {data.examples && data.examples.length > 0 && (
              <div>
                <div className="text-xs uppercase font-semibold text-gray-400 tracking-wider mb-1.5">
                  Ví dụ thực chiến
                </div>
                <div className="space-y-2 text-sm">
                  {data.examples.map((ex, i) => (
                    <div key={i} className="p-2.5 bg-gray-50 dark:bg-gray-800/50 rounded-lg">
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-medium">{ex.en}</div>
                        <button
                          type="button"
                          className="text-xs text-gray-400 hover:text-blue-500 shrink-0"
                          onClick={() => RepeatController.speakOnce(ex.en, 1.0)}
                          title="Nghe câu ví dụ"
                        >
                          🔊
                        </button>
                      </div>
                      {ex.vi && (
                        <div className="text-gray-500 dark:text-gray-400 text-xs mt-1">{ex.vi}</div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(data.synonyms?.length || data.antonyms?.length) ? (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {(data.synonyms || []).map(s => (
                  <span
                    key={s}
                    className="px-2 py-0.5 text-xs rounded-full bg-green-50 dark:bg-green-900/30 text-green-700 dark:text-green-300"
                  >
                    ≈ {s}
                  </span>
                ))}
                {(data.antonyms || []).map(a => (
                  <span
                    key={a}
                    className="px-2 py-0.5 text-xs rounded-full bg-rose-50 dark:bg-rose-900/30 text-rose-700 dark:text-rose-300"
                  >
                    ≠ {a}
                  </span>
                ))}
              </div>
            ) : null}
          </>
        ) : (
          <div className="text-sm text-gray-500 text-center py-6">
            Không tìm thấy thông tin từ vựng.
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="px-5 py-3 border-t border-gray-200 dark:border-gray-800 flex items-center justify-between gap-2 shrink-0">
        {data && (data.contextualMeaning || data.viMeanings?.length > 0) ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-sm font-semibold transition shadow-sm"
              onClick={handleSave}
            >
              {saving ? 'Đang lưu...' : savedId ? '↻ Cập nhật thẻ' : '＋ Lưu vào sổ'}
            </button>
            {savedId && (
              <button
                type="button"
                className="px-3 py-2 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg text-xs font-medium transition"
                onClick={() => {
                  const id = savedId;
                  close();
                  openWord(id);
                }}
              >
                Mở thẻ ↗
              </button>
            )}
          </div>
        ) : (
          <span />
        )}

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