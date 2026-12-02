case 'micro_context': {
      const cp = w.contextPack;
      const term = wordTerm(w);
      const meaning = shortVi(w);
      const ipa = w.ipa || '';
      const pos = w.pos || '';
      const collocations = getValidCollocations(w).map(c => ({ en: c.en, vi: c.vi }));
      const grammarNote = w.grammar?.[0] ? `${w.grammar[0].pattern || ''}: ${w.grammar[0].vi || ''}` : undefined;

      if (cp && cp.text && cp.questions && cp.questions.length > 0) {
        const q0 = cp.questions[0];
        const splitSentences = cp.text.split(/(?<=[.!?])\s+/).filter(Boolean);
        return {
          ...buildBasePost(postId, type, w, false, cp.text),
          microContext: {
            word: w.word,
            ipa,
            ipaUs: w.ipa_us || '',
            pos,
            cefr: w.cefr || '',
            vi: cp.vi || meaning,
            text: cp.text,
            textVi: cp.vi || meaning,
            sentences: splitSentences.length >= 2 ? splitSentences : [cp.text],
            source: 'ai',
            variantIdx: 1,
            targetTerm: term,
            grammarNote: cp.grammarNote || grammarNote,
            quiz: q0
              ? {
                  q: q0.q,
                  options: (q0.options || []).map(optLabel => ({
                    label: optLabel,
                    isCorrect: optLabel === q0.answer,
                  })),
                  answer: q0.answer,
                  explain: q0.explain || '',
                }
              : undefined,
            collocations,
          },
        };
      }

      const pairs = collectWordExamplePairs(w, true);
      if (!pairs.length) return null;
      const selectedPairs = pairs.slice(0, 3);
      const combinedEn = selectedPairs.map(p => p.en).join(' ');
      const combinedVi = selectedPairs.map(p => p.vi).filter(Boolean).join(' ');
      const wrongs = pickRealDistractors(w, 2, 'vi', pool, rng);
      const quizOptions = seededShuffle(
        [
          { label: meaning, isCorrect: true },
          { label: wrongs[0] || 'ý nghĩa thay thế 1', isCorrect: false },
          { label: wrongs[1] || 'ý nghĩa thay thế 2', isCorrect: false },
        ],
        rng,
      );

      return {
        ...buildBasePost(postId, type, w, false, combinedEn),
        microContext: {
          word: w.word,
          ipa,
          ipaUs: w.ipa_us || '',
          pos,
          cefr: w.cefr || '',
          vi: combinedVi || meaning,
          text: combinedEn,
          textVi: combinedVi || meaning,
          sentences: selectedPairs.map(p => p.en),
          source: 'card',
          variantIdx: 0,
          targetTerm: term,
          grammarNote,
          quiz: {
            q: `Trong đoạn ngữ cảnh trên, từ mục tiêu “${term}” mang nghĩa gì?`,
            options: quizOptions,
            answer: meaning,
            explain: `“${term}” (${pos || 'từ vựng'}) mang nghĩa “${meaning}” trong ngữ cảnh này.`,
          },
          collocations,
        },
      };
    }