import type { ChangeEvent, SubmitEvent } from 'react';

import { useEffect, useId, useRef, useState } from 'react';

import type { MessageKey } from '@/lib/i18n';
import type { CodeSnippet, SnippetDraft } from '@/lib/snippets';

import { downloadText } from '@/lib/download';
import { t } from '@/lib/i18n';
import { filterSnippets, MAX_IMPORT_BYTES, parseSnippetsFile, snippetsFileName, snippetsToJson } from '@/lib/snippets';

import { useAnnounce } from '../hooks/useAnnouncement';
import { useSnippets } from '../hooks/useSnippets';
import { Notice } from './Notice';

/** How long a Copy button says "Copied". */
const COPIED_MS = 2000;

/** The editor is open for a new snippet (`id: null`) or for the saved one with this id. */
type Editing = { code: string; id: null | string; name: string };

type EditorProps = {
  editing: Editing;
  onCancel: () => void;
  onChange: (editing: Editing) => void;
  onSave: () => void;
};

const SnippetEditor = ({ editing, onCancel, onChange, onSave }: EditorProps) => {
  const ids = { name: useId(), code: useId() };
  const nameRef = useRef<HTMLInputElement>(null);
  const canSave = editing.name.trim() !== '' && editing.code.trim() !== '';

  // Opening the editor moves focus into it.
  useEffect(() => {
    nameRef.current?.focus();
  }, [editing.id]);

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (canSave) onSave();
  };

  return (
    <form
      className="stack snippet-editor"
      aria-label={t(editing.id ? 'snippetEditHeading' : 'snippetNewHeading')}
      onSubmit={submit}
    >
      <h2 className="results__heading">{t(editing.id ? 'snippetEditHeading' : 'snippetNewHeading')}</h2>
      <div className="field">
        <label htmlFor={ids.name}>{t('snippetNameLabel')}</label>
        <input
          ref={nameRef}
          id={ids.name}
          type="text"
          value={editing.name}
          placeholder={t('snippetNamePlaceholder')}
          autoComplete="off"
          onChange={event => {
            onChange({ ...editing, name: event.target.value });
          }}
        />
      </div>
      <div className="field">
        <label htmlFor={ids.code}>{t('snippetCodeLabel')}</label>
        <textarea
          id={ids.code}
          className="code-input"
          value={editing.code}
          rows={8}
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="off"
          onChange={event => {
            onChange({ ...editing, code: event.target.value });
          }}
        />
      </div>
      <div className="actions">
        <button type="submit" className="button" disabled={!canSave}>
          {t('snippetSave')}
        </button>
        <button type="button" className="button button--text" onClick={onCancel}>
          {t('snippetCancel')}
        </button>
      </div>
    </form>
  );
};

type ItemProps = {
  copied: boolean;
  onCopy: () => void;
  onDelete: () => void;
  onEdit: () => void;
  snippet: CodeSnippet;
};

const SnippetItem = ({ copied, onCopy, onDelete, onEdit, snippet }: ItemProps) => {
  const [confirming, setConfirming] = useState(false);
  const label = snippet.name;

  return (
    <li className="result">
      <div className="result__title">
        <h3 className="result__name">{snippet.name}</h3>
      </div>
      <pre className="code-snippet">{snippet.code}</pre>
      {confirming ? (
        <div className="actions" role="group" aria-label={t('snippetDeleteConfirm', [label])}>
          <span className="hint">{t('snippetDeleteConfirm', [label])}</span>
          <button type="button" className="button button--text button--danger" onClick={onDelete}>
            {t('snippetDelete')}
          </button>
          <button
            type="button"
            className="button button--text"
            onClick={() => {
              setConfirming(false);
            }}
          >
            {t('snippetCancel')}
          </button>
        </div>
      ) : (
        <div className="actions">
          <button
            type="button"
            className="button button--text"
            aria-label={`${t('snippetCopy')}: ${label}`}
            onClick={onCopy}
          >
            {copied ? t('snippetCopied') : t('snippetCopy')}
          </button>
          <button
            type="button"
            className="button button--text"
            aria-label={`${t('snippetEdit')}: ${label}`}
            onClick={onEdit}
          >
            {t('snippetEdit')}
          </button>
          <button
            type="button"
            className="button button--text"
            aria-label={`${t('snippetDelete')}: ${label}`}
            onClick={() => {
              setConfirming(true);
            }}
          >
            {t('snippetDelete')}
          </button>
        </div>
      )}
    </li>
  );
};

const IMPORT_REFUSED: Record<'empty' | 'invalid' | 'tooMany', MessageKey> = {
  empty: 'snippetImportEmpty',
  invalid: 'snippetImportInvalid',
  tooMany: 'snippetImportTooMany',
};

/** "Imported 3 snippets. Skipped 1 already saved. Ignored 2 entries without a name or code." */
const importSummary = (added: number, skipped: number, ignored: number) =>
  [
    added === 0 ? t('snippetImportNothingNew') : added === 1 ? t('snippetImportedOne') : t('snippetImported', [added]),
    skipped > 0 && added > 0 ? t('snippetImportSkipped', [skipped]) : null,
    ignored > 0 ? t('snippetImportIgnored', [ignored]) : null,
  ]
    .filter(Boolean)
    .join(' ');

/** Reads a chosen file as snippets, or says why it can't be imported. */
const readSnippetsFile = async (
  file: File,
): Promise<{ drafts: SnippetDraft[]; ignored: number; ok: true } | { message: string; ok: false }> => {
  if (file.size > MAX_IMPORT_BYTES) return { ok: false, message: t('snippetImportTooLarge') };
  const parsed = parseSnippetsFile(await file.text());
  return parsed.ok ? parsed : { ok: false, message: t(IMPORT_REFUSED[parsed.reason]) };
};

/** Saved code to copy into the form builder's code editor. Available on every Droplet page. */
const CodeSnippets = () => {
  const ids = { filter: useId(), filterCount: useId() };
  const { importDrafts, remove, save, snippets } = useSnippets();
  const announce = useAnnounce();
  const fileRef = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [copiedId, setCopiedId] = useState<null | string>(null);
  const [error, setError] = useState<null | string>(null);
  const [importNote, setImportNote] = useState<null | string>(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (copiedId === null) return;
    const timer = setTimeout(() => {
      setCopiedId(null);
    }, COPIED_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [copiedId]);

  const run = (action: Promise<void>, failure: string, after?: () => void) => {
    setError(null);
    setImportNote(null);
    action.then(
      () => after?.(),
      () => {
        setError(failure);
      },
    );
  };

  const copy = (snippet: CodeSnippet) => {
    run(navigator.clipboard.writeText(snippet.code), t('snippetCopyFailed'), () => {
      setCopiedId(snippet.id);
      announce(t('snippetCopiedAnnouncement', [snippet.name]));
    });
  };

  const saveEditing = () => {
    if (!editing) return;
    const { code, id, name } = editing;
    run(save({ code, name }, id), t('snippetSaveFailed'), () => {
      setEditing(null);
      announce(t('snippetSavedAnnouncement', [name.trim()]));
    });
  };

  const deleteSnippet = (snippet: CodeSnippet) => {
    run(remove(snippet.id), t('snippetSaveFailed'), () => {
      if (editing?.id === snippet.id) setEditing(null);
      announce(t('snippetDeletedAnnouncement', [snippet.name]));
    });
  };

  const exportAll = () => {
    if (!snippets?.length) return;
    const now = new Date();
    const fileName = snippetsFileName(now);
    downloadText(fileName, snippetsToJson(snippets, now), 'application/json');
    announce(t('snippetExported', [fileName]));
  };

  const importFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Clear the input so choosing the same file again still fires a change.
    event.target.value = '';
    if (!file) return;
    const action = async () => {
      const read = await readSnippetsFile(file);
      if (!read.ok) {
        setError(read.message);
        return;
      }
      const { added, skipped } = await importDrafts(read.drafts);
      const summary = importSummary(added, skipped, read.ignored);
      setImportNote(summary);
      announce(summary);
    };
    run(action(), t('snippetImportFailed'));
  };

  const shown = snippets ? filterSnippets(snippets, query) : [];
  const filtering = query.trim() !== '';

  return (
    <section className="stack">
      <p className="hint">{t('snippetsIntro')}</p>

      {error && (
        <Notice tone="error" role="alert">
          {error}
        </Notice>
      )}
      {importNote && (
        <Notice
          tone="info"
          actions={
            <button
              type="button"
              className="button button--text"
              onClick={() => {
                setImportNote(null);
              }}
            >
              {t('dismissButton')}
            </button>
          }
        >
          {importNote}
        </Notice>
      )}

      {editing ? (
        <SnippetEditor
          editing={editing}
          onChange={setEditing}
          onCancel={() => {
            setEditing(null);
          }}
          onSave={saveEditing}
        />
      ) : (
        <div className="actions snippet-toolbar">
          <button
            type="button"
            className="button"
            onClick={() => {
              setEditing({ id: null, name: '', code: '' });
            }}
          >
            {t('snippetNew')}
          </button>
          <button
            type="button"
            className="button button--text"
            onClick={() => {
              fileRef.current?.click();
            }}
          >
            {t('snippetImport')}
          </button>
          <button type="button" className="button button--text" aria-disabled={!snippets?.length} onClick={exportAll}>
            {t('snippetExport')}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            className="visually-hidden"
            tabIndex={-1}
            aria-hidden="true"
            onChange={importFile}
          />
        </div>
      )}

      {snippets && snippets.length === 0 && !editing && <Notice tone="info">{t('snippetsEmpty')}</Notice>}
      {snippets && snippets.length > 0 && (
        <div className="results">
          <h2 className="visually-hidden">{t('snippetsHeading')}</h2>
          <div className="field">
            <label htmlFor={ids.filter}>{t('snippetFilterLabel')}</label>
            <input
              id={ids.filter}
              type="search"
              value={query}
              placeholder={t('snippetFilterPlaceholder')}
              autoComplete="off"
              spellCheck={false}
              aria-describedby={filtering ? ids.filterCount : undefined}
              onChange={event => {
                setQuery(event.target.value);
              }}
            />
            {filtering && (
              <p id={ids.filterCount} className="hint">
                {t('snippetFilterCount', [shown.length, snippets.length])}
              </p>
            )}
          </div>
          {shown.length === 0 ? (
            <Notice tone="info">{t('snippetFilterNone', [query.trim()])}</Notice>
          ) : (
            <ul className="result-list">
              {shown.map(snippet => (
                <SnippetItem
                  key={snippet.id}
                  snippet={snippet}
                  copied={copiedId === snippet.id}
                  onCopy={() => {
                    copy(snippet);
                  }}
                  onEdit={() => {
                    setEditing({ id: snippet.id, name: snippet.name, code: snippet.code });
                  }}
                  onDelete={() => {
                    deleteSnippet(snippet);
                  }}
                />
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
};

export { CodeSnippets };
