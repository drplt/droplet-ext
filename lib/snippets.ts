// Code snippets the user saves to paste into the form builder's code editor. Kept only in this browser's extension
// storage (storage.local): never synced, never sent anywhere.

type CodeSnippet = {
  code: string;
  id: string;
  name: string;
  /** ms since epoch; the last time it was saved. */
  updatedAt: number;
};

type SnippetDraft = Pick<CodeSnippet, 'code' | 'name'>;

const snippetsItem = storage.defineItem<CodeSnippet[]>('local:codeSnippets', { fallback: [] });

const isSnippet = (value: unknown): value is CodeSnippet => {
  if (!value || typeof value !== 'object') return false;
  const { code, id, name, updatedAt } = value as Record<string, unknown>;
  return (
    typeof id === 'string' && typeof name === 'string' && typeof code === 'string' && typeof updatedAt === 'number'
  );
};

/** Drops anything malformed (storage is ours, but a bad write shouldn't break the panel), sorted by name. */
const normalizeSnippets = (value: unknown): CodeSnippet[] =>
  (Array.isArray(value) ? value.filter(isSnippet) : []).toSorted(
    (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || a.id.localeCompare(b.id),
  );

/** Adds a snippet (no `id`) or replaces the one with this `id`. */
const saveSnippet = (snippets: CodeSnippet[], draft: SnippetDraft, id: null | string, now: number): CodeSnippet[] => {
  const saved: CodeSnippet = {
    id: id ?? crypto.randomUUID(),
    name: draft.name.trim(),
    code: draft.code,
    updatedAt: now,
  };
  return id === null ? [...snippets, saved] : snippets.map(snippet => (snippet.id === id ? saved : snippet));
};

/** Identifies an exported snippets file. */
const SNIPPETS_FILE_FORMAT = 'droplet-admin-snippets';
const SNIPPETS_FILE_VERSION = 1;
/** Larger files are refused before they're read. */
const MAX_IMPORT_BYTES = 1024 * 1024;
const MAX_IMPORT_SNIPPETS = 500;

/** The export file: names and code only. Ids and timestamps belong to one browser. */
const snippetsToJson = (snippets: CodeSnippet[], now: Date) =>
  `${JSON.stringify(
    {
      format: SNIPPETS_FILE_FORMAT,
      version: SNIPPETS_FILE_VERSION,
      exportedAt: now.toISOString(),
      snippets: snippets.map(({ code, name }) => ({ name, code })),
    },
    null,
    2,
  )}\n`;

const snippetsFileName = (now: Date) => `droplet-snippets-${now.toISOString().slice(0, 10)}.json`;

type ParsedSnippetsFile =
  | { drafts: SnippetDraft[]; ignored: number; ok: true }
  | { ok: false; reason: 'empty' | 'invalid' | 'tooMany' };

const isDraft = (value: unknown): value is SnippetDraft => {
  if (!value || typeof value !== 'object') return false;
  const { code, name } = value as Record<string, unknown>;
  return typeof name === 'string' && typeof code === 'string' && name.trim() !== '' && code.trim() !== '';
};

/**
 * Reads an export file. Also accepts a bare array of `{ name, code }`, so a hand-written list works. Entries without a
 * name or code are ignored and counted; anything else about the file being wrong refuses it as a whole.
 */
const parseSnippetsFile = (text: string): ParsedSnippetsFile => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  const entries: unknown = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && (parsed as Record<string, unknown>).format === SNIPPETS_FILE_FORMAT
      ? (parsed as Record<string, unknown>).snippets
      : null;
  if (!Array.isArray(entries)) return { ok: false, reason: 'invalid' };
  if (entries.length > MAX_IMPORT_SNIPPETS) return { ok: false, reason: 'tooMany' };
  const drafts = entries.filter(isDraft).map(({ code, name }) => ({ name: name.trim(), code }));
  if (drafts.length === 0) return { ok: false, reason: entries.length === 0 ? 'empty' : 'invalid' };
  return { ok: true, drafts, ignored: entries.length - drafts.length };
};

const sameSnippet = (a: SnippetDraft, b: SnippetDraft) => a.name.trim() === b.name.trim() && a.code === b.code;

type ImportResult = { added: number; skipped: number; snippets: CodeSnippet[] };

/**
 * Adds imported snippets alongside the saved ones. One already saved with the same name and code is skipped, so
 * importing the same file twice changes nothing. A same-named snippet with different code is added next to it.
 */
const importSnippets = (snippets: CodeSnippet[], drafts: SnippetDraft[], now: number): ImportResult => {
  let next = snippets;
  let added = 0;
  for (const draft of drafts) {
    if (next.some(snippet => sameSnippet(snippet, draft))) continue;
    next = saveSnippet(next, draft, null, now);
    added += 1;
  }
  return { snippets: next, added, skipped: drafts.length - added };
};

/** Snippets whose name or code contains `query`, ignoring case. */
const filterSnippets = (snippets: CodeSnippet[], query: string) => {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return snippets;
  return snippets.filter(
    ({ code, name }) => name.toLocaleLowerCase().includes(needle) || code.toLocaleLowerCase().includes(needle),
  );
};

const removeSnippet = (snippets: CodeSnippet[], id: string): CodeSnippet[] =>
  snippets.filter(snippet => snippet.id !== id);

export {
  type CodeSnippet,
  filterSnippets,
  type ImportResult,
  importSnippets,
  MAX_IMPORT_BYTES,
  normalizeSnippets,
  parseSnippetsFile,
  removeSnippet,
  saveSnippet,
  type SnippetDraft,
  snippetsFileName,
  snippetsItem,
  snippetsToJson,
};
