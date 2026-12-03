const availableDecks = useMemo(() => {
    const counts = new Map<string, number>();
    for (const w of S.words.values()) {
      const dId = w.deck || 'Chung';
      counts.set(dId, (counts.get(dId) || 0) + 1);
    }

    const list: { id: string; name: string; count: number }[] = [];

    for (const f of S.profile.folders || []) {
      const folderCount = wordsInDeck('f:' + f.id).length;
      if (folderCount > 0 || selectedDeckId === 'f:' + f.id) {
        list.push({
          id: 'f:' + f.id,
          name: `📁 Folder: ${f.name}`,
          count: folderCount,
        });
      }
    }

    for (const d of S.profile.decks || []) {
      const count = counts.get(d.id) || 0;
      if (count > 0 || d.id === selectedDeckId) {
        list.push({ id: d.id, name: `${d.icon || '📘'} ${d.name}`, count });
      }
      counts.delete(d.id);
    }

    for (const [id, count] of counts.entries()) {
      list.push({ id, name: id, count });
    }

    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [S.words.size, S.profile.decks.length, S.profile.folders.length, selectedDeckId]);