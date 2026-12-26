// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  render,
  screen,
  waitFor,
  cleanup,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PDFDocument } from 'pdf-lib';
import Editor from './Editor';
import { advance, generate, STORAGE_KEY, type Project } from '../lib/model';
import { allPresets, food, templateDraft } from '../lib/templates';
import { track, trackHostStart } from '../lib/analytics';
import Host from './Host';
import ConferenceBingo from './ConferenceBingo';
vi.mock('../lib/analytics', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/analytics')>()),
  track: vi.fn(),
  trackHostStart: vi.fn(),
}));
const font = readFileSync('public/fonts/Lato-Regular.ttf');
let blobs: Blob[] = [];
const blobText = (b: Blob) =>
  new Promise<string>((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.readAsText(b);
  });
const blobBytes = (b: Blob) =>
  new Promise<Uint8Array>((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(new Uint8Array(r.result as ArrayBuffer));
    r.readAsArrayBuffer(b);
  });
const initial = () =>
  generate(templateDraft(food), { paper: 'A4', perPage: 2, theme: 'ink' });
const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEY)!) as Project;
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
  // jsdom's Blob lacks the browser-standard text() method inherited by File.
  if (!Blob.prototype.text)
    Object.defineProperty(Blob.prototype, 'text', {
      configurable: true,
      value: function (this: Blob) {
        return blobText(this);
      },
    });
  localStorage.clear();
  sessionStorage.clear();
  history.replaceState(null, '', '/');
  blobs = [];
  vi.mocked(track).mockClear();
  vi.mocked(trackHostStart).mockClear();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  URL.createObjectURL = vi.fn((b: Blob) => {
    blobs.push(b);
    return 'blob:test';
  });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(font)),
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
it('exports Animals four-up, then restores the same cards and print settings', async () => {
  const user = userEvent.setup();
  history.replaceState(null, '', '/?template=animal-bingo');
  const view = render(<Editor initial={initial()} />);
  await screen.findByText('Ready-to-print preview');
  await user.click(screen.getByRole('button', { name: 'Theme colors' }));
  const perPage = screen.getByRole('group', { name: 'Cards per page' });
  await user.click(within(perPage).getByRole('button', { name: '4' }));
  await user.click(screen.getByRole('button', { name: 'Download game pack' }));
  await screen.findByText(/PDF ready:/, {}, { timeout: 15000 });
  const pdf = await PDFDocument.load(await blobBytes(blobs[0]));
  expect(pdf.getPageCount()).toBe(13);
  expect(vi.mocked(track).mock.calls.map(([name]) => name)).toEqual([
    'export_attempt', 'export_success',
  ]);
  const saved = stored();
  expect(saved.templateId).toBe('animal-bingo');
  expect(saved.print).toMatchObject({ perPage: 4, theme: 'themed' });
  await user.click(screen.getByRole('button', { name: 'Ink saver' }));
  expect(screen.queryByRole('link', { name: 'Save the prepared PDF' })).toBeNull();
  expect(screen.queryByText(/PDF ready:/)).toBeNull();
  view.unmount();
  history.replaceState(null, '', '/');
  render(<Editor initial={initial()} />);
  await screen.findByText('Restored from this browser');
  expect(screen.getByDisplayValue(saved.title)).toBeDefined();
  expect(screen.getByRole('button', { name: 'Ink saver' }).getAttribute('aria-pressed')).toBe('true');
  expect(stored().cards).toEqual(saved.cards);
}, 30000);
it('searches and filters templates, restores focus, and preserves saved cards until generation', async () => {
  const user = userEvent.setup();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(initial()));
  render(<Editor initial={initial()} />);
  await screen.findByText('Restored from this browser');
  const before = localStorage.getItem(STORAGE_KEY);
  const trigger = screen.getByRole('button', { name: /Start with a template/ });
  await user.click(trigger);
  const search = screen.getByRole('searchbox', { name: 'Search templates' });
  expect(document.activeElement).toBe(search);
  await user.click(
    within(
      screen.getByRole('group', { name: 'Template categories' }),
    ).getByRole('button', { name: 'Activities' }),
  );
  expect(
    within(screen.getByRole('dialog')).queryByRole('button', {
      name: 'Food Vocabulary',
    }),
  ).toBeNull();
  await user.type(search, 'no matching theme');
  expect(screen.getByText('No templates found')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Show all templates' }));
  await user.type(search, 'music');
  await user.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: 'Music',
    }),
  );
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(trigger);
  expect((screen.getByLabelText('Card title') as HTMLInputElement).value).toBe(
    'Music Bingo',
  );
  expect(localStorage.getItem(STORAGE_KEY)).toBe(before);
  expect(track).toHaveBeenCalledWith('template_used', {
    templateId: 'music-bingo',
    size: 5,
  });
  await user.click(trigger);
  await user.type(
    screen.getByRole('searchbox', { name: 'Search templates' }),
    'music',
  );
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(trigger);
});
it('completes 50 words → 40 cards → real A4 pack → hosting → undo → verify → JSON restore/import', async () => {
  const user = userEvent.setup();
  const old = initial();
  const view = render(<Editor initial={old} />);
  await screen.findByText('Ready-to-print preview');
  expect(
    (screen.getByLabelText('Your words') as HTMLTextAreaElement).value.split(
      '\n',
    ),
  ).toHaveLength(50);
  await user.click(screen.getByRole('button', { name: /^Generate cards$/ }));
  await screen.findByText(/Created 40 distinct card layouts/);
  const p = stored();
  expect(p.id).not.toBe(old.id);
  expect(p.cards).toHaveLength(40);
  expect(p.size).toBe(5);
  expect(p.free).toBe(true);
  const cards = JSON.stringify(p.cards),
    round = JSON.stringify(p.round);
  await user.click(
    within(screen.getByRole('group', { name: 'Cards per page' })).getByRole(
      'button',
      { name: '4' },
    ),
  );
  expect(JSON.stringify(stored().cards)).toBe(cards);
  expect(JSON.stringify(stored().round)).toBe(round);
  await user.click(
    within(screen.getByRole('group', { name: 'Cards per page' })).getByRole(
      'button',
      { name: '2' },
    ),
  );
  await user.click(screen.getByRole('button', { name: 'Next card' }));
  expect(screen.getByText(p.cards[1].id)).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Download game pack' }));
  await screen.findByText(
    /PDF ready: 20 card pages \+ 3 caller and rules pages/,
    {},
    { timeout: 15000 },
  );
  const pdf = await PDFDocument.load(await blobBytes(blobs.at(-1)!));
  expect(pdf.getPageCount()).toBe(23);
  expect(pdf.getPage(0).getWidth()).toBeCloseTo(595.28);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith('/fonts/Lato-Regular.ttf');
  await user.click(screen.getByRole('link', { name: /Start hosting/ }));
  await user.click(screen.getByRole('button', { name: /Call first word/ }));
  await user.click(screen.getByRole('button', { name: /Next word/ }));
  const second = p.words.find((w) => w.id === p.round.order[1])!.text;
  expect(screen.getAllByText(second).length).toBeGreaterThan(0);
  await user.click(screen.getByRole('button', { name: 'Undo' }));
  expect(stored().round.cursor).toBe(1);
  await user.click(screen.getByRole('button', { name: /Next word/ }));
  expect(stored().round.cursor).toBe(2);
  expect(JSON.stringify(stored().cards)).toBe(cards);
  await user.type(screen.getByLabelText('Full card ID'), p.cards[0].id);
  await user.click(screen.getByRole('button', { name: 'Check' }));
  expect(await screen.findByText(/No completed line yet/)).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Save project' }));
  const json = await blobText(blobs.at(-1)!);
  expect(JSON.parse(json).round.cursor).toBe(2);
  view.unmount();
  render(<Editor initial={initial()} />);
  await screen.findByText(p.cards[0].id);
  expect(stored().id).toBe(p.id);
  expect(stored().round.cursor).toBe(2);
  const resumed = JSON.parse(json);
  resumed.round.cursor = 5;
  await user.upload(
    screen.getByLabelText('Import project JSON'),
    new File([JSON.stringify(resumed)], 'activity.json', {
      type: 'application/json',
    }),
  );
  await screen.findByText('Project imported. Your cards and round are ready.');
  expect(stored().round.cursor).toBe(5);
  expect(JSON.stringify(stored().cards)).toBe(cards);
  const before = localStorage.getItem(STORAGE_KEY);
  await user.upload(
    screen.getByLabelText('Import project JSON'),
    new File(['{"schemaVersion":99}'], 'bad.json', {
      type: 'application/json',
    }),
  );
  await screen.findByText(/Unsupported project version/);
  expect(localStorage.getItem(STORAGE_KEY)).toBe(before);
  await user.click(screen.getByRole('link', { name: /Start hosting/ }));
  await user.click(screen.getByRole('button', { name: /Start a new round/ }));
  expect(stored().round.cursor).toBe(0);
  expect(stored().round.number).toBe(2);
  expect(JSON.stringify(stored().cards)).toBe(cards);
}, 30000);
it('keeps the current session playable and downloadable when local saving fails', async () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('Quota exceeded');
  });
  const user = userEvent.setup();
  render(<Editor initial={initial()} />);
  await user.click(screen.getByRole('link', { name: /Start hosting/ }));
  await screen.findByText(/Local saving failed/);
  await user.click(screen.getByRole('button', { name: /Call first word/ }));
  expect(screen.getByText('1 of 50 words called')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Save project' }));
  expect(JSON.parse(await blobText(blobs.at(-1)!)).round.cursor).toBe(1);
});
it('does not replace a corrupt saved project with the default example', async () => {
  localStorage.setItem(STORAGE_KEY, 'corrupt');
  render(<Editor initial={initial()} />);
  await screen.findByText(/Local restore unavailable/);
  expect(localStorage.getItem(STORAGE_KEY)).toBe('corrupt');
});
it('keeps printed card IDs on reprint and restores the previous project after a confirmed replacement', async () => {
  const user = userEvent.setup();
  const first = initial();
  const renderEditor = () => render(<Editor initial={initial()} />);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(first));
  let view = renderEditor();
  await user.click(screen.getByRole('button', { name: 'US Letter' }));
  await user.click(screen.getByRole('button', { name: 'Download cards only' }));
  await screen.findByText(/PDF ready:/, {}, { timeout: 15000 });
  expect(stored().cards).toEqual(first.cards);
  expect(stored().round).toEqual(first.round);
  vi.mocked(window.confirm).mockReturnValueOnce(false);
  await user.click(screen.getByRole('button', { name: 'Create a new card set' }));
  expect(stored().id).toBe(first.id);
  await user.click(screen.getByRole('button', { name: 'Create a new card set' }));
  await screen.findByText(/Created 40 distinct/);
  expect(stored().id).not.toBe(first.id);
  view.unmount();
  view = renderEditor();
  await user.click(screen.getByRole('button', { name: 'Restore previous activity' }));
  expect(stored().cards).toEqual(first.cards);
  expect(stored().round).toEqual(first.round);
  expect(stored().print.paper).toBe('Letter');
}, 25000);

it('keeps the last valid preview while editing a card number', async () => {
  const user = userEvent.setup();
  const first = initial();
  render(<Editor initial={first} />);
  await user.click(screen.getByRole('button', { name: 'Next card' }));
  const input = screen.getByLabelText('Preview card number') as HTMLInputElement;
  const title = screen.getByLabelText('Card title') as HTMLInputElement;
  await user.type(title, ' for school');
  for (const invalid of ['', '0', '1.5', '41']) {
    await user.clear(input);
    if (invalid) await user.type(input, invalid);
    expect(screen.getByText(first.cards[1].id)).toBeTruthy();
    await user.tab();
    expect(input.value).toBe('2');
  }
  await user.clear(input);
  await user.type(input, '3{Enter}');
  expect(screen.getByText(first.cards[2].id)).toBeTruthy();
  expect(title.value).toBe('Food Vocabulary Bingo for school');
});
it.each([
  ['christmas-bingo', undefined],
  ['winter-bingo', undefined],
  ['alphabet-bingo', 'lowercase'],
])('opens %s %s as a matching preview, PDF and host activity on first visit', async (id, preset) => {
  const user = userEvent.setup();
  const template = allPresets.find((item) => item.id === id)!;
  const expected = templateDraft(template, preset);
  history.replaceState(null, '', `/?template=${id}${preset ? `&preset=${preset}` : ''}`);
  const view = render(<Editor initial={initial()} />);
  await screen.findByText('Ready-to-print preview');
  expect((screen.getByLabelText('Card title') as HTMLInputElement).value).toBe(expected.title);
  expect((screen.getByLabelText('Your words') as HTMLTextAreaElement).value).toBe(expected.text);
  expect(view.container.querySelector('.card-title')?.textContent).toBe(expected.title);
  expect(view.container.querySelectorAll('.bingo-cell')).toHaveLength(expected.size ** 2);
  const cardId = view.container.querySelector('.card-footer span:last-child')?.textContent;
  expect(localStorage.getItem(STORAGE_KEY)).toBeNull();

  await user.click(screen.getByRole('button', { name: 'Download game pack' }));
  await screen.findByText(/PDF ready:/, {}, { timeout: 15000 });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(window.confirm).not.toHaveBeenCalled();
  const project = stored();
  expect(project.cards[0].id).toBe(cardId);
  expect(project.templateId).toBe(id);
  expect(location.search).toBe('');
  expect((await PDFDocument.load(await blobBytes(blobs[0]))).getTitle()).toBe(expected.title);
  expect(screen.getByRole('link', { name: 'Save the prepared PDF' }).getAttribute('download'))
    .toBe(`bingo-card-kit-${project.id}-game-pack.pdf`);

  await user.click(screen.getByRole('link', { name: /Start hosting/ }));
  await user.type(screen.getByLabelText('Full card ID'), project.cards[0].id);
  await user.click(screen.getByRole('button', { name: 'Check' }));
  expect(await screen.findByText(/No completed line yet/)).toBeTruthy();
  view.unmount();
  render(<Editor initial={initial()} />);
  await screen.findByText(project.cards[0].id);
  expect(screen.getByRole('button', { name: 'Download this set' })).toBeTruthy();
}, 25000);
it('switches the untouched home example without saving Food or requiring confirmation', async () => {
  const user = userEvent.setup();
  const view = render(<Editor initial={initial()} />);
  await screen.findByText('Ready-to-print preview');
  expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  await user.click(screen.getByRole('button', { name: /Start with a template/ }));
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Christmas Words' }));
  expect(view.container.querySelector('.card-title')?.textContent).toBe('Christmas Words Bingo');
  expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  expect(window.confirm).not.toHaveBeenCalled();
  await user.type(screen.getByLabelText('Card title'), ' for school');
  vi.mocked(window.confirm).mockReturnValueOnce(false);
  await user.click(screen.getByRole('button', { name: /Start with a template/ }));
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Weather' }));
  expect((screen.getByLabelText('Card title') as HTMLInputElement).value).toBe('Christmas Words Bingo for school');
  expect(view.container.querySelector('.card-title')?.textContent).toBe('Christmas Words Bingo');
});
it('offers both dirty download branches and exports the exact new snapshot, with repeated-click protection', async () => {
  const user = userEvent.setup(),
    old = advance(initial(), 1);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(old));
  render(<Editor initial={old} />);
  await screen.findByText('Restored from this browser');
  expect(track).not.toHaveBeenCalled();
  await user.click(
    screen.getByRole('button', { name: /Start with a template/ }),
  );
  await user.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: 'Weather',
    }),
  );
  expect(screen.getByText('EDITS NOT GENERATED')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Download cards only' }));
  expect(screen.getByRole('dialog')).toBeTruthy();
  await user.click(
    screen.getByRole('button', { name: 'Download saved activity “Food Vocabulary Bingo”' }),
  );
  await screen.findByText(/PDF ready:/, {}, { timeout: 15000 });
  expect(stored().id).toBe(old.id);
  expect(
    (await PDFDocument.load(await blobBytes(blobs.at(-1)!))).getTitle(),
  ).toBe(old.title);
  await user.click(screen.getByRole('button', { name: 'Download cards only' }));
  vi.mocked(window.confirm).mockReturnValueOnce(false);
  await user.click(screen.getByRole('button', { name: 'Create and download “Weather Bingo”' }));
  expect(stored().cards).toEqual(old.cards);
  expect(stored().round).toEqual(old.round);
  expect(blobs).toHaveLength(1);
  await user.dblClick(
    screen.getByRole('button', { name: 'Create and download “Weather Bingo”' }),
  );
  await waitFor(() => expect(blobs).toHaveLength(2), { timeout: 15000 });
  expect(vi.mocked(track).mock.calls.filter(([event]) => event === 'export_attempt')).toHaveLength(2);
  const next = stored();
  expect(next.id).not.toBe(old.id);
  expect(next.size).toBe(3);
  expect(next.round.cursor).toBe(0);
  const pdf = await PDFDocument.load(await blobBytes(blobs.at(-1)!));
  expect(pdf.getTitle()).toBe(next.title);
  expect(screen.getByText(next.cards[0].id)).toBeTruthy();
  expect(vi.mocked(track).mock.calls.filter(([name]) => name === 'generation_attempt')).toHaveLength(1);
  expect(
    vi.mocked(track).mock.calls.filter((c) => c[0] === 'generation_success'),
  ).toHaveLength(1);
  expect(
    vi.mocked(track).mock.calls.filter((c) => c[0] === 'export_success'),
  ).toHaveLength(2);
}, 30000);
it('shows invalid edits near the action and excludes them from PDF export errors', async () => {
  const user = userEvent.setup();
  const original = initial();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(original));
  render(<Editor initial={original} />);
  await screen.findByText('Restored from this browser');
  await user.clear(screen.getByLabelText('Card title'));

  await user.click(
    screen.getByRole('button', { name: 'Generate new card set' }),
  );
  const generationError = await screen.findByRole('alert');
  expect(generationError.closest('.editor-body')).toBeTruthy();
  expect(generationError.textContent).toContain(
    'Enter a title of 1–80 characters',
  );

  await user.click(screen.getByRole('button', { name: 'Download cards only' }));
  await user.click(
    screen.getByRole('button', { name: 'Create and download “Untitled Bingo”' }),
  );
  const downloadError = await screen.findByRole('alert');
  expect(downloadError.closest('.export-area')).toBeTruthy();
  expect(downloadError.textContent).toContain(
    'Enter a title of 1–80 characters',
  );
  expect(stored().id).toBe(original.id);
  expect(blobs).toHaveLength(0);
  expect(vi.mocked(track).mock.calls.map(([event]) => event)).toEqual([
    'generation_attempt', 'generation_error', 'export_attempt',
    'generation_attempt', 'generation_error',
  ]);
  expect(JSON.stringify(vi.mocked(track).mock.calls)).not.toContain('Enter a title');

  vi.mocked(fetch)
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }));
  await user.click(screen.getByRole('button', { name: 'Download cards only' }));
  await user.click(
    screen.getByRole('button', { name: 'Download saved activity “Food Vocabulary Bingo”' }),
  );
  const fontError = await screen.findByRole('alert');
  expect(fontError.closest('.export-area')).toBeTruthy();
  expect(fontError.textContent).toContain('PDF font could not load');
  expect(track).toHaveBeenCalledWith(
    'export_error',
    expect.objectContaining({ exportType: 'cards', errorCode: 'font_load' }),
  );
});
it('retries a transient font request and retains the PDF after the browser rejects auto-download', async () => {
  const user = userEvent.setup();
  const original = generate(
    { ...templateDraft(food), count: 4 },
    { paper: 'A4', perPage: 2, theme: 'ink' },
  );
  render(<Editor initial={original} />);
  await screen.findByText('Ready-to-print preview');
  vi.mocked(fetch).mockRejectedValueOnce(new TypeError('Network unavailable'));
  vi.mocked(HTMLAnchorElement.prototype.click).mockImplementationOnce(() => {
    throw new Error('Browser rejected automatic download');
  });

  await user.click(screen.getByRole('button', { name: 'Download cards only' }));
  const fallback = await screen.findByRole(
    'link',
    { name: 'Save the prepared PDF' },
    { timeout: 3000 },
  );
  expect(fallback.getAttribute('href')).toBe('blob:test');
  expect(fallback.getAttribute('download')).toBe(
    `bingo-card-kit-${original.id}-cards.pdf`,
  );
  fallback.addEventListener('click', (event) => event.preventDefault());
  await user.click(fallback);
  expect(vi.mocked(track).mock.calls.map(([event]) => event)).toEqual([
    'export_attempt', 'export_error', 'export_save_click',
  ]);
  expect(track).toHaveBeenCalledWith('export_save_click', expect.objectContaining({
    exportType: 'cards', count: 4, paper: 'A4',
  }));
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(blobs).toHaveLength(1);
  expect(
    (await PDFDocument.load(await blobBytes(blobs[0]))).getPageCount(),
  ).toBe(2);
  expect(track).toHaveBeenCalledWith(
    'export_error',
    expect.objectContaining({ errorCode: 'download_error' }),
  );
});
it('counts first actual call once across undo-to-zero, refresh and the independent host; imports old JSON without changing cards', async () => {
  const user = userEvent.setup();
  const legacy = JSON.parse(
    readFileSync('src/lib/fixtures/legacy-project-v1.json', 'utf8'),
  ) as Project;
  delete legacy.round.started;
  const view = render(<Editor initial={initial()} />);
  await screen.findByText('Ready-to-print preview');
  await user.upload(
    screen.getByLabelText('Import project JSON'),
    new File([JSON.stringify(legacy)], 'old-project.json', {
      type: 'application/json',
    }),
  );
  await screen.findByText('Project imported. Your cards and round are ready.');
  await waitFor(() => expect(stored().id).toBe(legacy.id));
  expect(stored().cards).toEqual(legacy.cards);
  expect(stored().print).toEqual(legacy.print);
  expect(stored().round.order).toEqual(legacy.round.order);
  expect(stored().round.cursor).toBe(legacy.round.cursor);
  await user.click(screen.getByRole('link', { name: /Start hosting/ }));
  expect(trackHostStart).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: /Start a new round/ }));
  await user.click(screen.getByRole('button', { name: /Call first word/ }));
  expect(trackHostStart).toHaveBeenCalledTimes(1);
  await user.click(screen.getByRole('button', { name: 'Undo' }));
  expect(stored().round.cursor).toBe(0);
  expect(stored().round.started).toBe(true);
  view.unmount();
  render(<Host />);
  await screen.findByText('0 of 50 words called');
  await user.click(screen.getByRole('button', { name: /Call first word/ }));
  expect(trackHostStart).toHaveBeenCalledTimes(1);
  await user.upload(
    screen.getByLabelText('Import project JSON'),
    new File([JSON.stringify(legacy)], 'old-project.json', {
      type: 'application/json',
    }),
  );
  await screen.findByText('Project imported. Your cards and round are ready.');
  expect(
    vi
      .mocked(track)
      .mock.calls.filter((c) => c[0] === 'project_import_success'),
  ).toHaveLength(2);
});
import BlankCards from './BlankCards';
it('keeps existing saved activity byte-for-byte through blank options and download', async () => {
  const user = userEvent.setup();
  const original = JSON.stringify(initial());
  localStorage.setItem(STORAGE_KEY, original);
  render(<BlankCards />);
  await user.click(
    within(screen.getByRole('group', { name: 'Grid size' })).getByRole(
      'button',
      { name: '5 × 5' },
    ),
  );
  await user.click(
    within(screen.getByRole('group', { name: 'Paper size' })).getByRole(
      'button',
      { name: 'US Letter' },
    ),
  );
  await user.click(screen.getByLabelText('Center FREE space'));
  await user.click(screen.getByRole('button', { name: 'Download 5 × 5 PDF' }));
  await screen.findByText(/Blank PDF ready/);
  expect(localStorage.getItem(STORAGE_KEY)).toBe(original);
  expect(blobs).toHaveLength(1);
  const doc = await PDFDocument.load(await blobBytes(blobs[0]));
  expect(doc.getPage(0).getWidth()).toBe(612);
  expect(track).toHaveBeenCalledWith(
    'export_success',
    expect.objectContaining({ exportType: 'blank' }),
  );
  expect(
    vi
      .mocked(track)
      .mock.calls.some(
        (c) => c[0] === 'generation_success' || c[0] === 'host_start',
      ),
  ).toBe(false);
});
it('loads lowercase as a draft, switches uppercase without touching printed cards, and protects replacement', async () => {
  const user = userEvent.setup();
  const original = initial();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(original));
  history.replaceState(null, '', '/?template=alphabet-bingo&preset=lowercase');
  render(<Editor initial={initial()} />);
  await waitFor(() =>
    expect(
      (screen.getByLabelText('Your words') as HTMLTextAreaElement).value,
    ).toBe(Array.from('abcdefghijklmnopqrstuvwxyz').join('\n')),
  );
  await user.click(screen.getByRole('button', { name: 'Uppercase A–Z' }));
  expect(
    (screen.getByLabelText('Your words') as HTMLTextAreaElement).value,
  ).toBe(Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ').join('\n'));
  expect(stored().cards).toEqual(original.cards);
  vi.mocked(window.confirm).mockReturnValue(false);
  await user.click(screen.getByRole('button', { name: 'Generate new card set' }));
  expect(window.confirm).toHaveBeenCalled();
  expect(stored().id).toBe(original.id);
});
import CallerTool from './Caller';
import { CALLER_KEY } from '../lib/caller';
it('runs and restores the independent caller without changing an existing card project', async () => {
  const user = userEvent.setup();
  const saved = JSON.stringify(initial());
  localStorage.setItem(STORAGE_KEY, saved);
  const view = render(<CallerTool />);
  await user.click(screen.getByLabelText('Caller word list'));
  await user.paste(
    Array.from({ length: 30 }, (_, i) => `Caller word ${i + 1}`).join('\n'),
  );
  await user.click(screen.getByRole('button', { name: 'Start' }));
  await user.click(screen.getByRole('button', { name: 'Next word' }));
  const first = JSON.parse(localStorage.getItem(CALLER_KEY)!).order[0];
  expect(
    screen.getByText(first, { selector: '.caller-display' }),
  ).toBeDefined();
  await user.click(screen.getByRole('button', { name: 'Undo' }));
  await user.click(screen.getByRole('button', { name: 'Next word' }));
  expect(
    screen.getByText(first, { selector: '.caller-display' }),
  ).toBeDefined();
  view.unmount();
  render(<CallerTool />);
  await screen.findByText('29 remaining · 1 of 30 called');
  expect((screen.getByLabelText('Caller word list') as HTMLTextAreaElement).value)
    .toBe(Array.from({ length: 30 }, (_, i) => `Caller word ${i + 1}`).join('\n'));
  expect(localStorage.getItem(STORAGE_KEY)).toBe(saved);
  await user.click(screen.getByRole('button', { name: 'Restart' }));
  await screen.findByText('30 remaining · 0 of 30 called');
  expect(localStorage.getItem(STORAGE_KEY)).toBe(saved);
  const legacy = readFileSync(
    'src/lib/fixtures/legacy-project-v1.json',
    'utf8',
  );
  await user.upload(
    screen.getByLabelText('Import project JSON'),
    new File([legacy], 'project.json', { type: 'application/json' }),
  );
  await screen.findByText('Project imported. Your cards and round are ready.');
  expect(localStorage.getItem(STORAGE_KEY)).toBe(saved);
  expect(screen.getByRole('button', { name: /Next word/ })).toBeDefined();
});
it.each(['office-icebreaker', 'conference-call-bingo'])('only shows manual checking for the imported %s project', async (id) => {
  const user = userEvent.setup();
  const template = allPresets.find((t) => t.id === id)!;
  const project = generate({ ...templateDraft(template), count: 2 }, initial().print);
  render(<CallerTool />);
  await user.upload(screen.getByLabelText('Import project JSON'),
    new File([JSON.stringify(project)], 'activity.json', { type: 'application/json' }));
  const showCard = await screen.findByRole('button', { name: 'Show card' });
  expect(screen.queryByRole('button', { name: /Call first word|Next word|Undo/ })).toBeNull();
  await user.type(screen.getByLabelText('Full card ID'), project.cards[0].id);
  await user.click(showCard);
  expect(screen.getByText(project.cards[0].id)).toBeTruthy();
  expect(screen.queryByText(/completed line/i)).toBeNull();
});

it('clears a checked card when its ID or calling progress changes', async () => {
  const user = userEvent.setup();
  const original = initial();
  const project = advance(original, original.words.length);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
  render(<Host />);
  const input = await screen.findByLabelText('Full card ID');
  const check = screen.getByRole('button', { name: 'Check' });
  await user.type(input, project.cards[0].id);
  await user.click(check);
  expect(screen.getByText(new RegExp(`Card ${project.cards[0].id} has`))).toBeTruthy();
  await user.clear(input);
  await user.type(input, project.cards[1].id);
  expect(screen.queryByText(/completed lines/)).toBeNull();
  await user.click(check);
  expect(screen.getByText(new RegExp(`Card ${project.cards[1].id} has`))).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Undo' }));
  expect(screen.queryByText(/completed lines/)).toBeNull();
  await user.click(check);
  expect(screen.getByText(/49 words called/)).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Start a new round' }));
  expect(screen.queryByText(/completed lines/)).toBeNull();
});

it('counts two distinct conference marks once and ignores repeated toggles', async () => {
  const user = userEvent.setup();
  const template = allPresets.find((t) => t.id === 'conference-call-bingo')!;
  history.replaceState(null, '', '/templates/conference-call-bingo/?from=conference-share');
  render(<ConferenceBingo words={template.words} printUrl="/sample.pdf" />);
  expect(track).toHaveBeenCalledWith('conference_share_visit', { templateId: template.id, source: 'conference-share' }, 'conference_share_visit');
  await user.click(screen.getByRole('button', { name: 'Share this game' }));
  await screen.findByText('Link copied.');
  expect(await navigator.clipboard.readText()).toBe(`${location.origin}/templates/conference-call-bingo/?from=conference-share`);
  await user.click(screen.getByRole('button', { name: 'Play on this phone' }));
  const [first, second] = within(screen.getByLabelText('Your Conference Call Bingo card')).getAllByRole('button');
  await user.click(first);
  await user.click(first);
  await user.click(first);
  expect(vi.mocked(track).mock.calls.filter(([event]) => event === 'conference_two_marks')).toHaveLength(0);
  await user.click(second);
  await user.click(second);
  await user.click(second);
  expect(vi.mocked(track).mock.calls.filter(([event]) => event === 'conference_two_marks')).toHaveLength(1);
});
it('generates observed and people presets with matching print flow and no primary host action', async () => {
  const user = userEvent.setup();
  for (const id of ['office-buzzword-bingo', 'office-icebreaker']) {
    localStorage.clear();
    const view = render(<Editor initial={initial()} />);
    await screen.findByText('Ready-to-print preview');
    await user.click(
      screen.getByRole('button', { name: /Start with a template/ }),
    );
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name:
          id === 'office-icebreaker' ? 'Office Icebreaker' : 'Office Buzzword',
      }),
    );
    const count = screen.getByLabelText('Number of cards');
    await user.clear(count);
    await user.type(count, '2');
    await user.click(
      screen.getByRole('button', { name: /Generate new card set/ }),
    );
    await screen.findByText(/Created 2 distinct card layouts/);
    expect(stored().mode).toBe(
      id === 'office-icebreaker' ? 'people' : 'observed',
    );
    expect(screen.queryByRole('link', { name: /Start hosting/ })).toBeNull();
    if (id === 'office-icebreaker') expect(stored().print.perPage).toBe(1);
    await user.click(
      screen.getByRole('button', { name: 'Download activity pack' }),
    );
    await screen.findByText(/PDF ready/);
    expect(
      (await PDFDocument.load(await blobBytes(blobs.at(-1)!))).getPageCount(),
    ).toBeGreaterThan(2);
    view.unmount();
  }
}, 20000);
