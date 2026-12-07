import type { CodeSnippet } from './snippets';

import {
  filterSnippets,
  importSnippets,
  normalizeSnippets,
  parseSnippetsFile,
  removeSnippet,
  saveSnippet,
  snippetsFileName,
  snippetsToJson,
} from './snippets';

const snippet = (id: string, name: string): CodeSnippet => ({ id, name, code: `<${name} />`, updatedAt: 1 });

describe('normalizeSnippets', () => {
  it('drops malformed entries and sorts by name, ignoring case', () => {
    const stored = [
      snippet('1', 'zebra'),
      { id: '2', name: 'broken' },
      null,
      snippet('3', 'Apple'),
      snippet('4', 'banana'),
    ];
    expect(normalizeSnippets(stored).map(item => item.name)).toEqual(['Apple', 'banana', 'zebra']);
  });

  it('treats anything but an array as no snippets', () => {
    expect(normalizeSnippets(undefined)).toEqual([]);
    expect(normalizeSnippets({ id: '1' })).toEqual([]);
  });
});

describe('saveSnippet', () => {
  it('adds a new snippet with a fresh id and a trimmed name, keeping the code as typed', () => {
    const next = saveSnippet([snippet('1', 'a')], { name: '  Signature  ', code: '  <Signature />\n' }, null, 5);
    expect(next).toHaveLength(2);
    expect(next[1]).toMatchObject({ name: 'Signature', code: '  <Signature />\n', updatedAt: 5 });
    expect(next[1]?.id).not.toBe('1');
  });

  it('replaces the snippet with the same id', () => {
    const next = saveSnippet([snippet('1', 'a'), snippet('2', 'b')], { name: 'B2', code: 'x' }, '2', 9);
    expect(next).toEqual([snippet('1', 'a'), { id: '2', name: 'B2', code: 'x', updatedAt: 9 }]);
  });
});

describe('removeSnippet', () => {
  it('removes only the snippet with that id', () => {
    expect(removeSnippet([snippet('1', 'a'), snippet('2', 'b')], '1')).toEqual([snippet('2', 'b')]);
  });
});

describe('export and import files', () => {
  const now = new Date('2026-12-04T10:00:00Z');

  it('exports names and code only, and reads its own export back', () => {
    const text = snippetsToJson([snippet('1', 'a'), snippet('2', 'b')], now);
    expect(JSON.parse(text)).toEqual({
      format: 'droplet-admin-snippets',
      version: 1,
      exportedAt: '2026-12-04T10:00:00.000Z',
      snippets: [
        { name: 'a', code: '<a />' },
        { name: 'b', code: '<b />' },
      ],
    });
    expect(parseSnippetsFile(text)).toEqual({
      ok: true,
      ignored: 0,
      drafts: [
        { name: 'a', code: '<a />' },
        { name: 'b', code: '<b />' },
      ],
    });
    expect(snippetsFileName(now)).toBe('droplet-snippets-2026-12-04.json');
  });

  it('accepts a bare array, trims names, and counts entries without a name or code', () => {
    const text = JSON.stringify([{ name: ' x ', code: '1' }, { name: '', code: '2' }, { name: 'y' }, 'z']);
    expect(parseSnippetsFile(text)).toEqual({ ok: true, ignored: 3, drafts: [{ name: 'x', code: '1' }] });
  });

  it.each([
    ['not JSON', '{', 'invalid'],
    ['another app’s JSON', JSON.stringify({ format: 'other', snippets: [{ name: 'a', code: 'b' }] }), 'invalid'],
    ['nothing usable', JSON.stringify([{ name: 'a' }]), 'invalid'],
    ['an empty export', JSON.stringify({ format: 'droplet-admin-snippets', snippets: [] }), 'empty'],
    ['too many', JSON.stringify(Array.from({ length: 501 }, () => ({ name: 'a', code: 'b' }))), 'tooMany'],
  ])('refuses %s', (_label, text, reason) => {
    expect(parseSnippetsFile(text)).toEqual({ ok: false, reason });
  });

  it('skips snippets already saved with the same name and code, including repeats in the file', () => {
    const result = importSnippets(
      [snippet('1', 'a')],
      [
        { name: 'a', code: '<a />' },
        { name: 'a', code: '<a variant />' },
        { name: 'c', code: 'c' },
        { name: 'c', code: 'c' },
      ],
      3,
    );
    expect(result.added).toBe(2);
    expect(result.skipped).toBe(2);
    expect(result.snippets.map(item => [item.name, item.code])).toEqual([
      ['a', '<a />'],
      ['a', '<a variant />'],
      ['c', 'c'],
    ]);
  });
});

describe('filterSnippets', () => {
  const list = [snippet('1', 'Signature'), { ...snippet('2', 'Address'), code: '<Field id="SIG2" />' }];

  it('matches name or code, ignoring case and surrounding spaces', () => {
    expect(filterSnippets(list, ' sig ').map(item => item.id)).toEqual(['1', '2']);
    expect(filterSnippets(list, 'addr').map(item => item.id)).toEqual(['2']);
    expect(filterSnippets(list, 'nope')).toEqual([]);
  });

  it('returns everything for an empty query', () => {
    expect(filterSnippets(list, '  ')).toBe(list);
  });
});
