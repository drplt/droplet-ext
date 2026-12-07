import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { snippetsItem } from '@/lib/snippets';

import { CodeSnippets } from './CodeSnippets';

const saved = [
  { id: 'a', name: 'Signature block', code: '<Signature id="sig" />', updatedAt: 1 },
  { id: 'b', name: 'Address', code: '<Address id="home" />', updatedAt: 1 },
];

describe('CodeSnippets', () => {
  it('says there are no snippets yet', async () => {
    render(<CodeSnippets />);
    expect(await screen.findByText(/No snippets yet/)).toBeInTheDocument();
  });

  it('saves a new snippet and lists it', async () => {
    const user = userEvent.setup();
    render(<CodeSnippets />);
    await user.click(screen.getByRole('button', { name: 'New snippet' }));
    const save = screen.getByRole('button', { name: 'Save snippet' });
    expect(save).toBeDisabled();

    await user.type(screen.getByLabelText('Name'), '  Note  ');
    // `{{` types a literal brace.
    await user.type(screen.getByLabelText('Code'), '<Note>{{"hi"}</Note>');
    await user.click(save);

    expect(await screen.findByRole('heading', { level: 3, name: 'Note' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Code')).not.toBeInTheDocument();
    expect(await snippetsItem.getValue()).toEqual([
      expect.objectContaining({ name: 'Note', code: '<Note>{"hi"}</Note>' }),
    ]);
  });

  it('lists saved snippets by name and copies one to the clipboard', async () => {
    const user = userEvent.setup();
    await snippetsItem.setValue(saved);
    render(<CodeSnippets />);

    const names = await screen.findAllByRole('heading', { level: 3 });
    expect(names.map(heading => heading.textContent)).toEqual(['Address', 'Signature block']);

    await user.click(screen.getByRole('button', { name: 'Copy: Signature block' }));
    expect(await navigator.clipboard.readText()).toBe('<Signature id="sig" />');
    expect(screen.getByRole('button', { name: 'Copy: Signature block' })).toHaveTextContent('Copied');
  });

  it('says so when the clipboard refuses', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    await snippetsItem.setValue(saved);
    render(<CodeSnippets />);
    await user.click(await screen.findByRole('button', { name: 'Copy: Address' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t copy to the clipboard');
  });

  it('edits a snippet in place', async () => {
    const user = userEvent.setup();
    await snippetsItem.setValue(saved);
    render(<CodeSnippets />);
    await user.click(await screen.findByRole('button', { name: 'Edit: Address' }));
    const name = screen.getByLabelText('Name');
    expect(name).toHaveFocus();
    await user.clear(name);
    await user.type(name, 'Mailing address');
    await user.click(screen.getByRole('button', { name: 'Save snippet' }));

    expect(await screen.findByRole('heading', { level: 3, name: 'Mailing address' })).toBeInTheDocument();
    const stored = await snippetsItem.getValue();
    expect(stored).toHaveLength(2);
    expect(stored.find(snippet => snippet.id === 'b')).toMatchObject({ name: 'Mailing address', code: saved[1]?.code });
  });

  it('asks before deleting, and Cancel keeps the snippet', async () => {
    const user = userEvent.setup();
    await snippetsItem.setValue(saved);
    render(<CodeSnippets />);

    await user.click(await screen.findByRole('button', { name: 'Delete: Address' }));
    const confirm = screen.getByRole('group', { name: 'Delete “Address”?' });
    await user.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('heading', { level: 3, name: 'Address' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Delete: Address' }));
    await user.click(
      within(screen.getByRole('group', { name: 'Delete “Address”?' })).getByRole('button', { name: 'Delete' }),
    );
    expect(await screen.findByRole('heading', { level: 3, name: 'Signature block' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 3, name: 'Address' })).not.toBeInTheDocument();
    expect((await snippetsItem.getValue()).map(snippet => snippet.id)).toEqual(['a']);
  });

  it('filters by name or code, and says when nothing matches', async () => {
    const user = userEvent.setup();
    await snippetsItem.setValue(saved);
    render(<CodeSnippets />);
    const filter = await screen.findByLabelText('Filter');

    await user.type(filter, 'SIG');
    expect(screen.getAllByRole('heading', { level: 3 }).map(heading => heading.textContent)).toEqual([
      'Signature block',
    ]);
    expect(screen.getByText('1 of 2 snippets')).toBeInTheDocument();

    await user.type(filter, 'zzz');
    expect(screen.getByText('No snippets match “SIGzzz”.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 3 })).not.toBeInTheDocument();
  });

  it('exports every snippet as a JSON download', async () => {
    const user = userEvent.setup();
    await snippetsItem.setValue(saved);
    const createObjectURL = vi.fn((_blob: Blob) => 'blob:snippets');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    render(<CodeSnippets />);

    await user.click(await screen.findByRole('button', { name: 'Export' }));
    expect(click).toHaveBeenCalledOnce();
    const blob = createObjectURL.mock.calls[0]?.[0];
    expect(blob?.type).toBe('application/json');
    expect(JSON.parse((await blob?.text()) ?? '')).toMatchObject({
      format: 'droplet-admin-snippets',
      snippets: [
        { name: 'Address', code: '<Address id="home" />' },
        { name: 'Signature block', code: '<Signature id="sig" />' },
      ],
    });
    vi.unstubAllGlobals();
  });

  it('can’t export when there is nothing saved', async () => {
    render(<CodeSnippets />);
    await screen.findByText(/No snippets yet/);
    expect(screen.getByRole('button', { name: 'Export' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('imports a file, skipping snippets already saved', async () => {
    const user = userEvent.setup();
    await snippetsItem.setValue(saved);
    const { container } = render(<CodeSnippets />);
    await screen.findByRole('heading', { level: 3, name: 'Address' });
    const file = new File(
      [
        JSON.stringify({
          format: 'droplet-admin-snippets',
          version: 1,
          snippets: [
            { name: 'Address', code: '<Address id="home" />' },
            { name: 'Grade picker', code: '<Select id="grade" />' },
            { name: '', code: 'x' },
          ],
        }),
      ],
      'snippets.json',
      { type: 'application/json' },
    );
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error('no file input');
    await user.upload(input, file);

    expect(await screen.findByText(/Imported 1 snippet\./)).toHaveTextContent(
      'Imported 1 snippet. Skipped 1 already saved. Ignored 1 without a name or code.',
    );
    expect(screen.getByRole('heading', { level: 3, name: 'Grade picker' })).toBeInTheDocument();
    expect(await snippetsItem.getValue()).toHaveLength(3);
  });

  it('refuses a file that isn’t a snippets export', async () => {
    const user = userEvent.setup();
    const { container } = render(<CodeSnippets />);
    await screen.findByText(/No snippets yet/);
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error('no file input');
    await user.upload(input, new File(['{"hello":1}'], 'other.json', { type: 'application/json' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('That file isn’t a snippets export.');
    expect(await snippetsItem.getValue()).toEqual([]);
  });
});
