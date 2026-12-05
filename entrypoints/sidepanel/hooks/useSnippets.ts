import { useCallback, useEffect, useState } from 'react';

import type { CodeSnippet, SnippetDraft } from '@/lib/snippets';

import { importSnippets, normalizeSnippets, removeSnippet, saveSnippet, snippetsItem } from '@/lib/snippets';

/**
 * The saved code snippets, kept in step with storage so panels in other windows see changes. `snippets` is null until
 * storage has been read. Writes re-read storage first, so two panels editing at once don't drop each other's changes.
 */
const useSnippets = () => {
  const [snippets, setSnippets] = useState<CodeSnippet[] | null>(null);

  useEffect(() => {
    let disposed = false;
    void snippetsItem.getValue().then(value => {
      if (!disposed) setSnippets(normalizeSnippets(value));
    });
    const unwatch = snippetsItem.watch(value => {
      setSnippets(normalizeSnippets(value));
    });
    return () => {
      disposed = true;
      unwatch();
    };
  }, []);

  const update = useCallback(async (change: (current: CodeSnippet[]) => CodeSnippet[]) => {
    const next = normalizeSnippets(change(normalizeSnippets(await snippetsItem.getValue())));
    await snippetsItem.setValue(next);
    setSnippets(next);
  }, []);

  /** Resolves to how many were added and how many were already saved. */
  const importDrafts = useCallback(
    async (drafts: SnippetDraft[]) => {
      let counts = { added: 0, skipped: 0 };
      await update(current => {
        const { added, skipped, snippets: next } = importSnippets(current, drafts, Date.now());
        counts = { added, skipped };
        return next;
      });
      return counts;
    },
    [update],
  );

  const save = useCallback(
    (draft: SnippetDraft, id: null | string) => update(current => saveSnippet(current, draft, id, Date.now())),
    [update],
  );
  const remove = useCallback((id: string) => update(current => removeSnippet(current, id)), [update]);

  return { importDrafts, remove, save, snippets };
};

export { useSnippets };
