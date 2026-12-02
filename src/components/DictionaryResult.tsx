import React from 'react';

/**
 * DictionaryResult – displays the 13-point contextual dictionary content:
 * Headword, IPA, Audio, POS, Meaning-in-context, Vietnamese explanation,
 * Grammar role, Collocations, Phrasal/idioms, Synonyms/Antonyms, Word family,
 * Bilingual examples, Common mistakes.
 */
export function DictionaryResult({ data }: { data: any }) {
  if (!data) return null;

  const sections = [
    { label: 'Headword', value: data.headword },
    { label: 'IPA', value: data.ipa },
    { label: 'POS', value: data.posInContext },
    { label: 'Meaning in context', value: data.contextualMeaning },
    { label: 'Vietnamese explanation', value: data.contextExplanation },
    { label: 'Grammar role', value: data.grammarRole },
    { label: 'Collocations', value: data.collocations },
    { label: 'Phrasal / Idioms', value: data.phrasalOrIdioms },
    { label: 'Synonyms / Antonyms', value: data.synonyms },
    { label: 'Word family', value: data.wordFamily },
    { label: 'Bilingual examples', value: data.examples },
    { label: 'Common mistakes', value: data.commonMistakes },
  ];

  return (
    <div className="p-4">
      <h2 className="text-xl font-bold">{data.headword}</h2>
      {data.ipa && <p className="text-sm text-gray-500">{data.ipa}</p>}
      {sections.map((s) => (
        <div key={s.label} className="mt-3">
          <h3 className="font-semibold text-sm uppercase">{s.label}</h3>
          <p className="text-sm">{Array.isArray(s.value) ? s.value.join(', ') : String(s.value || '—')}</p>
        </div>
      ))}
    </div>
  );
}