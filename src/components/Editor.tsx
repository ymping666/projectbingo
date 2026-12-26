import { withBase } from '../lib/url';
import { useEffect, useState, useRef } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Download,
  SlidersHorizontal,
  Shuffle,
  ShieldCheck,
  ExternalLink,
  Eye,
} from 'lucide-react';
import {
  normalize,
  generate,
  draftOf,
  type Project,
  type Draft,
  type Print,
} from '../lib/model';
import {
  allPresets as templates,
  templateDraft,
  type Template,
} from '../lib/templates';
import {
  track,
  projectParameters,
  exportErrorCode,
  type EventInput,
} from '../lib/analytics';
import {
  CardView,
  ProjectTools,
  Notice,
  useProject,
  triggerDownload,
} from './shared';
import { HostSession } from './Host';
import TemplatePicker from './TemplatePicker';
import { ChoiceGroup } from './ChoiceGroup';
import { cardStyle } from '../lib/card-art';

type EditorNotice = {
  area: 'generation' | 'download' | 'project';
  text: string;
  error?: boolean;
  layoutError?: boolean;
};

function clearTemplateSelection() {
  const url = new URL(location.href);
  if (!url.searchParams.has('template')) return;
  url.searchParams.delete('template');
  url.searchParams.delete('preset');
  history.replaceState(history.state, '', url);
}

export default function Editor({ initial }: { initial: Project }) {
  const {
    project,
    previousProject,
    setProject,
    setExample,
    isExample,
    ready,
    save,
  } = useProject(initial);
  const p = project!;
  const [draft, setDraft] = useState<Draft>(draftOf(initial)),
    [initialized, setInitialized] = useState(false),
    [index, setIndex] = useState(0),
    [previewInput, setPreviewInput] = useState<string | null>(null),
    [notice, setNotice] = useState<EditorNotice | null>(null),
    [busy, setBusy] = useState(''),
    [progress, setProgress] = useState(0),
    [hosting, setHosting] = useState(false),
    [downloadChoice, setDownloadChoice] = useState<boolean | null>(null),
    [preparedPdf, setPreparedPdf] = useState<{
      url: string;
      name: string;
      parameters: EventInput;
    } | null>(null);
  const operation = useRef(false),
    draftEdited = useRef(false),
    choiceButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (downloadChoice !== null) choiceButton.current?.focus();
  }, [downloadChoice]);
  useEffect(() => {
    if (preparedPdf) return () => URL.revokeObjectURL(preparedPdf.url);
  }, [preparedPdf]);
  useEffect(() => {
    if (!ready) return;
    const params = new URLSearchParams(location.search);
    const template = templates.find(
      (item) => item.id === params.get('template'),
    );
    if (template) selectTemplate(template, params.get('preset') || undefined);
    else setDraft(draftOf(p));
    setInitialized(true);
  }, [ready]);
  const imported = (next: Project) => {
    setProject(next);
    clearTemplateSelection();
    setDraft(draftOf(next));
    draftEdited.current = false;
    setIndex(0);
    setPreviewInput(null);
    setDownloadChoice(null);
  };
  let count = 0,
    duplicates = 0,
    wordError = '';
  try {
    const n = normalize(draft.text);
    count = n.texts.length;
    duplicates = n.removed;
  } catch (e) {
    wordError = (e as Error).message;
  }
  const dirty = JSON.stringify(draft) !== JSON.stringify(draftOf(p));
  const activeTemplate = templates.find((item) => item.id === draft.templateId);
  function invalidateDownload() {
    setPreparedPdf(null);
    setNotice((current) => (current?.area === 'download' ? null : current));
    setDownloadChoice(null);
  }
  const update = <K extends keyof Draft>(k: K, v: Draft[K]) => {
    invalidateDownload();
    draftEdited.current = true;
    setDraft((d) => ({ ...d, [k]: v }));
  };
  function generateFrom(nextDraft: Draft) {
    return generate(
      nextDraft,
      nextDraft.mode === 'people' && p.mode !== 'people'
        ? { ...p.print, perPage: 1 }
        : p.print,
    );
  }
  function selectTemplate(template: Template, preset?: string) {
    if (operation.current) return false;
    if (
      draftEdited.current &&
      dirty &&
      !window.confirm('Replace your unsaved edits with this template?')
    )
      return false;
    const nextDraft = templateDraft(template, preset);
    if (isExample) {
      const example = generateFrom(nextDraft);
      setExample(example);
      setDraft(draftOf(example));
      setIndex(0);
      setPreviewInput(null);
      setPreparedPdf(null);
    } else {
      setDraft(nextDraft);
    }
    draftEdited.current = false;
    setDownloadChoice(null);
    setNotice(null);
    return true;
  }
  const keepExample = () => {
    if (isExample) {
      setProject(p);
      clearTemplateSelection();
    }
  };
  const confirmNew = () =>
    isExample ||
    window.confirm(
      `Create a new activity? “${p.title}” (${p.id}) will be kept as the previous activity. Save its JSON if you want to keep more than one previous activity.`,
    );
  const cardIndex = Math.min(index, p.cards.length - 1);
  function commitPreviewNumber() {
    if (previewInput !== null && /^\d+$/.test(previewInput)) {
      const number = Number(previewInput);
      if (number >= 1 && number <= p.cards.length) setIndex(number - 1);
    }
    setPreviewInput(null);
  }
  function draftParameters(): EventInput {
    return {
      templateId: draft.templateId,
      size: draft.size,
      count: draft.count,
      paper: p.print.paper,
      perPage:
        draft.mode === 'people' && p.mode !== 'people' ? 1 : p.print.perPage,
    };
  }
  function createDraftSnapshot() {
    let next: Project;
    track('generation_attempt', draftParameters());
    try {
      next = generateFrom(draft);
    } catch (error) {
      track('generation_error', draftParameters());
      throw error;
    }
    imported(next);
    track('generation_success', projectParameters(next));
    return next;
  }
  useEffect(() => {
    if (notice?.error && notice.area === 'generation')
      document
        .getElementById('generation-result')
        ?.scrollIntoView?.({ block: 'nearest' });
  }, [notice]);
  async function make(showPreview = false) {
    if (operation.current || !ready) return;
    setNotice(null);
    try {
      if (!confirmNew()) return;
      operation.current = true;
      setBusy('Generating cards');
      await new Promise((r) => setTimeout(r, 20));
      const next = createDraftSnapshot();
      if (showPreview)
        document.getElementById('card-preview')?.scrollIntoView?.();
      setNotice({
        area: 'generation',
        text: `Created ${next.cards.length} distinct card layouts. Project ${next.id}.`,
      });
    } catch (e) {
      setNotice({
        area: 'generation',
        text:
          e instanceof Error
            ? e.message
            : 'Could not generate cards. Try again.',
        error: true,
      });
    } finally {
      setBusy('');
      operation.current = false;
    }
  }
  function pdf(pack: boolean) {
    if (operation.current || !ready) return;
    if (dirty) {
      setNotice(null);
      setDownloadChoice(pack);
      return;
    }
    void downloadSet(pack, false);
  }
  async function downloadSet(pack: boolean, fresh: boolean) {
    if (operation.current || !ready) return;
    if (fresh && !confirmNew()) return;
    operation.current = true;
    setDownloadChoice(null);
    setPreparedPdf(null);
    const exportType = pack ? 'game_pack' : 'cards';
    track('export_attempt', {
      ...(fresh ? draftParameters() : projectParameters(p)),
      exportType,
    });
    let snapshot = p,
      stage: 'generation' | 'export' | 'download' = fresh
        ? 'generation'
        : 'export';
    setNotice(null);
    setBusy(pack ? 'Making game pack' : 'Making card PDF');
    setProgress(0);
    try {
      if (fresh) {
        setBusy('Generating cards');
        await new Promise((r) => setTimeout(r, 20));
        snapshot = createDraftSnapshot();
        stage = 'export';
        setBusy(pack ? 'Making game pack' : 'Making card PDF');
      } else keepExample();
      const { exportPdf } = await import('../lib/pdf');
      const result = await exportPdf(snapshot, pack, undefined, setProgress);
      stage = 'download';
      const name = `bingo-card-kit-${snapshot.id}-${pack ? 'game-pack' : 'cards'}.pdf`;
      const url = URL.createObjectURL(
        new Blob([result.bytes as BlobPart], { type: 'application/pdf' }),
      );
      const parameters = { ...projectParameters(snapshot), exportType };
      setPreparedPdf({ url, name, parameters });
      triggerDownload(url, name);
      setNotice({
        area: 'download',
        text: `PDF ready: ${result.cardPages} card pages${pack ? ` + ${result.extraPages} caller and rules pages` : ''}. Print at Actual size / 100%.`,
      });
      track('export_success', parameters);
    } catch (e) {
      const code = stage === 'download' ? 'download_error' : exportErrorCode(e);
      setNotice({
        area: 'download',
        text:
          stage === 'download'
            ? 'The automatic download could not start. Use the save link if it appears below, or try again.'
            : e instanceof Error
              ? e.message
              : 'Could not prepare the PDF. Try again.',
        error: true,
        layoutError: code === 'text_overflow',
      });
      if (stage !== 'generation')
        track('export_error', {
          ...projectParameters(snapshot),
          exportType,
          errorCode: code,
        });
    } finally {
      setBusy('');
      operation.current = false;
    }
  }
  const print = <K extends keyof Print>(key: K, value: Print[K]) => {
    if (operation.current) return;
    if (p.print[key] === value) return;
    invalidateDownload();
    const next = { ...p, print: { ...p.print, [key]: value } };
    if (isExample) setExample(next);
    else setProject(next);
  };
  if (hosting)
    return (
      <div className="inline-host">
        <div className="inline-host-heading">
          <button className="text-button" onClick={() => setHosting(false)}>
            <ChevronLeft size={16} /> Back to card maker
          </button>
          <h2>Host this activity</h2>
        </div>
        <HostSession project={p} setProject={setProject} save={save} />
      </div>
    );
  return (
    <section
      className="workspace"
      aria-label="Bingo card generator"
      aria-busy={!initialized || !!busy}
    >
      {/* Reserve the real responsive layout without exposing the example
          while a saved activity or template link is still being resolved. */}
      {!initialized && (
        <div className="maker-loading" role="status">
          Loading the card maker… <a href="#printables">Browse printable PDFs</a>
        </div>
      )}
      <div className="editor-panel" inert={!initialized}>
        <div className="editor-body">
          <div className="edit-head">
            <label htmlFor="template" id="template-label">
              Start with a template
            </label>
            <a className="preview-jump" href="#card-preview">
              <Eye size={15} /> Preview
            </a>
          </div>
          <TemplatePicker
            value={draft.templateId}
            onChange={(t) => {
              if (!t) update('templateId', undefined);
              else if (selectTemplate(t)) {
                track('template_used', { templateId: t.id, size: t.size });
              }
            }}
          />
          {activeTemplate?.variants && (
            <fieldset>
              <legend>Alphabet preset</legend>
              <div className="segmented">
                {activeTemplate.variants.map((v) => (
                  <button
                    key={v.id}
                    onClick={() => selectTemplate(activeTemplate, v.id)}
                  >
                    {v.name}
                  </button>
                ))}
              </div>
            </fieldset>
          )}
          <label htmlFor="title">Card title</label>
          <div className="title-input-shell">
            <input
              id="title"
              maxLength={80}
              value={draft.title}
              placeholder="Give your game a name"
              onChange={(e) => update('title', e.target.value)}
            />
            <span className="title-input-count" aria-hidden="true">
              {draft.title.length}
              <span> / 80</span>
            </span>
          </div>
          <div className="edit-head">
            <label htmlFor="words">Your words</label>
            <span id="word-help">{count} / 500 · One per line</span>
          </div>
          <div className="word-editor">
            <textarea
              id="words"
              rows={5}
              value={draft.text}
              placeholder={'Apple\nBanana\nOrange\nAdd your own words…'}
              onChange={(e) => {
                update('text', e.target.value);
                update('templateId', undefined);
              }}
              spellCheck={false}
              aria-describedby="word-help word-format"
            />
          </div>
          <p className="field-help word-editor-help" id="word-format">
            <span className="sr-only">Up to 80 characters per entry.</span>
            {duplicates > 0 &&
              ` ${duplicates} duplicate ${duplicates === 1 ? 'entry' : 'entries'} will be removed.`}
          </p>
          {wordError && <Notice error>{wordError}</Notice>}
          {count < draft.size ** 2 - Number(draft.free) && (
            <Notice error>
              This {draft.size} × {draft.size} grid needs{' '}
              {draft.size ** 2 - Number(draft.free)} distinct entries; you have{' '}
              {count} after removing duplicates. Choose a smaller grid or add
              entries. Your selected grid has not changed.
            </Notice>
          )}
          <div className="form-row">
            <fieldset>
              <legend>Grid size</legend>
              <div className="segmented">
                {([3, 5] as const).map((size) => (
                  <button
                    key={size}
                    aria-pressed={draft.size === size}
                    onClick={() => update('size', size)}
                  >
                    {size} × {size}
                  </button>
                ))}
              </div>
            </fieldset>
            <div>
              <label htmlFor="count">Number of cards</label>
              <input
                id="count"
                type="number"
                min={1}
                max={200}
                step={1}
                value={Number.isNaN(draft.count) ? '' : draft.count}
                onChange={(e) => update('count', e.target.valueAsNumber)}
              />
            </div>
          </div>
          <fieldset className="style-picker" disabled={!ready || !!busy}>
            <legend>Print style</legend>
            <div>
              {(
                [
                  ['themed', 'Theme colors'],
                  ['ink', 'Ink saver'],
                  ['sage', 'Sage green'],
                  ['plum', 'Soft plum'],
                ] as const
              ).map(([theme, label]) => {
                const { fills, palette } = cardStyle(theme, p.templateId);
                return (
                  <button
                    key={theme}
                    aria-pressed={p.print.theme === theme}
                    onClick={() => print('theme', theme)}
                  >
                    <span aria-hidden="true">
                      {fills.map((fill, i) => (
                        <i
                          key={i}
                          style={{
                            background: fill,
                            borderColor: palette.line,
                          }}
                        />
                      ))}
                    </span>
                    {label}
                  </button>
                );
              })}
            </div>
          </fieldset>
          <label className="check-label">
            <input
              type="checkbox"
              checked={draft.free}
              onChange={(e) => update('free', e.target.checked)}
            />
            <span>Free space in the center</span>
            <span className="optional">Already marked</span>
          </label>
          <div className="print-settings" id="print-setup">
            <div className="form-row">
              <ChoiceGroup
                label="Paper size"
                value={p.print.paper}
                disabled={!ready}
                onChange={(paper) => print('paper', paper as Print['paper'])}
                options={[
                  { value: 'A4', label: 'A4' },
                  { value: 'Letter', label: 'US Letter' },
                ]}
              />
              <ChoiceGroup
                label="Cards per page"
                value={p.print.perPage}
                disabled={!ready}
                onChange={(perPage) =>
                  print('perPage', perPage as Print['perPage'])
                }
                options={([1, 2, 4] as const).map((value) => ({
                  value,
                  label: String(value),
                }))}
              />
            </div>
          </div>
          <button
            className="button primary generate"
            disabled={!!busy || !ready}
            onClick={() => void make()}
          >
            <Shuffle size={16} />
            {busy === 'Generating cards'
              ? 'Generating…'
              : dirty
                ? 'Generate new card set'
                : isExample
                  ? 'Generate cards'
                  : 'Create a new card set'}
            <ArrowRight size={18} />
          </button>
          <p className="under-button">
            {dirty
              ? 'Content changed. Generate to apply it to a new project.'
              : 'Generating again changes the layouts and card IDs.'}
          </p>
          {notice?.area === 'generation' && (
            <div id="generation-result">
              <Notice error={notice.error}>{notice.text}</Notice>
            </div>
          )}
          <details
            className="rule-options"
            key={draft.mode}
            open={!!draft.mode && draft.mode !== 'called'}
          >
            <summary>
              <SlidersHorizontal size={15} /> Game rules ·{' '}
              {draft.mode === 'people'
                ? 'Find people'
                : draft.mode === 'observed'
                  ? 'Observed events'
                  : 'Called words'}
            </summary>
            <ChoiceGroup
              label="Activity rules"
              value={draft.mode || 'called'}
              onChange={(mode) => update('mode', mode as Draft['mode'])}
              detailed
              options={[
                {
                  value: 'called',
                  label: 'Called words',
                  detail: 'Listen & mark',
                },
                {
                  value: 'observed',
                  label: 'Observed events',
                  detail: 'Spot & mark',
                },
                {
                  value: 'people',
                  label: 'Find people',
                  detail: 'Meet & write',
                },
              ]}
            />
            <p className="field-help">
              {draft.mode === 'people'
                ? 'Print cards with name lines. Meet people and confirm wins manually; no names are entered here. New people activities start with one card per sheet for handwriting; change Cards per page after generating if needed.'
                : draft.mode === 'observed'
                  ? 'Print and mark events as they happen. The website cannot detect or verify real-world events.'
                  : 'Call words from the saved activity and check card IDs.'}
            </p>
          </details>
        </div>
        <div className="mobile-card-action">
          <span>
            <strong>{dirty ? draft.title || 'Untitled Bingo' : p.title}</strong>
            <small>
              {dirty && !Number.isInteger(draft.count)
                ? 'Draft'
                : `${dirty ? draft.count : p.cards.length} cards`}
            </small>
          </span>
          <button
            className="button primary"
            disabled={!!busy || !ready}
            onClick={() => {
              if (dirty) void make(true);
              else {
                document.getElementById('card-downloads')?.scrollIntoView?.();
                pdf(true);
              }
            }}
          >
            {busy
              ? 'Working…'
              : dirty
                ? 'Generate and preview'
                : 'Download this set'}
          </button>
        </div>
      </div>
      <div className="preview-panel" id="card-preview" inert={!initialized}>
        <div
          className={`snapshot-banner ${dirty ? 'has-edits' : ''}`}
          role={dirty ? 'status' : undefined}
        >
          {dirty && <b className="draft-flag">EDITS NOT GENERATED</b>}
          <strong>
            {dirty
              ? 'Your edits are not in this card set yet.'
              : isExample
                ? 'Ready-to-print preview'
                : 'Current generated activity'}
          </strong>
          <span>
            {p.title} · {p.size} × {p.size} · {p.cards.length} cards
          </span>
          {dirty && (
            <p>
              Apply edits to generate new cards, or choose which set to
              download.
            </p>
          )}
        </div>
        <div className="export-area" id="card-downloads">
          <div className="export-summary">
            <h2>Card preview</h2>
            <span>
              {p.cards.length} cards ·{' '}
              {p.print.paper === 'Letter' ? 'US Letter' : 'A4'} ·{' '}
              {p.print.perPage} per page
            </span>
          </div>
          {dirty && (
            <button
              className="apply-edits"
              disabled={!!busy}
              onClick={() => void make(true)}
            >
              Apply edits
            </button>
          )}
          <button
            className="button dark"
            disabled={!!busy || !ready}
            onClick={() => void pdf(true)}
          >
            <Download size={18} />
            {busy && busy !== 'Generating cards'
              ? `${busy}… ${progress}%`
              : p.mode && p.mode !== 'called'
                ? 'Download activity pack'
                : 'Download game pack'}
          </button>
          {p.mode && p.mode !== 'called' && (
            <p className="pack-description">
              Includes cards, an activity checklist and manual rules.
            </p>
          )}
          {downloadChoice !== null && (
            <section
              className="download-choice"
              role="dialog"
              aria-labelledby="download-choice-title"
            >
              <h3 id="download-choice-title">Which card set would you like?</h3>
              <p>
                Current set: <strong>{p.title}</strong> · {p.size} × {p.size} ·{' '}
                {p.cards.length} cards. Your form contains changes that have not
                been generated.
              </p>
              <button
                ref={choiceButton}
                className="button outline"
                disabled={!!busy}
                onClick={() => void downloadSet(downloadChoice!, false)}
              >
                Download {isExample ? 'preview' : 'saved activity'} “{p.title}”
              </button>
              <button
                className="button primary"
                disabled={!!busy}
                onClick={() => void downloadSet(downloadChoice!, true)}
              >
                Create and download “{draft.title.trim() || 'Untitled Bingo'}”
              </button>
              <button
                className="text-button"
                onClick={() => setDownloadChoice(null)}
              >
                Cancel
              </button>
            </section>
          )}
          {notice?.area === 'download' && (
            <>
              <Notice error={notice.error}>{notice.text}</Notice>
              {notice.layoutError && (
                <a className="text-button" href="#print-setup">
                  Try fewer cards per page
                </a>
              )}
              {preparedPdf && (
                <a
                  className="text-button"
                  href={preparedPdf.url}
                  download={preparedPdf.name}
                  onClick={() =>
                    track('export_save_click', preparedPdf.parameters)
                  }
                >
                  Save the prepared PDF
                </a>
              )}
            </>
          )}
        </div>
        <div className="preview-stage">
          <div className="desk-art" aria-hidden="true" />
          <div className="paper-stack">
            <CardView project={p} card={p.cards[cardIndex]} />
          </div>
          <div className="preview-pagination">
            <button
              aria-label="Previous card"
              disabled={cardIndex === 0}
              onClick={() => setIndex(cardIndex - 1)}
            >
              <ChevronLeft size={18} />
            </button>
            <label>
              Card{' '}
              <input
                aria-label="Preview card number"
                type="text"
                inputMode="numeric"
                value={previewInput ?? String(cardIndex + 1)}
                onChange={(e) => setPreviewInput(e.target.value)}
                onBlur={commitPreviewNumber}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
              />{' '}
              of {p.cards.length}
            </label>
            <button
              aria-label="Next card"
              disabled={cardIndex === p.cards.length - 1}
              onClick={() => setIndex(cardIndex + 1)}
            >
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
        <div className="other-exports">
          <div className="secondary-actions">
            <button disabled={!!busy || !ready} onClick={() => void pdf(false)}>
              Download cards only <Download size={14} />
            </button>
            {(!p.mode || p.mode === 'called') && (
              <a
                href={withBase('/host/')}
                onClick={(e) => {
                  e.preventDefault();
                  if (operation.current) return;
                  keepExample();
                  setHosting(true);
                }}
              >
                Start hosting <ExternalLink size={14} />
              </a>
            )}
          </div>
          <p className="print-tip">
            Print at Actual size (100%).{' '}
            <a href={withBase('/printing-guide/')}>Printing tips ↗</a>
          </p>
        </div>
        <div className="local-bar">
          <ShieldCheck size={15} />
          <span>
            {save || 'Saved when you generate, download, or host cards'}
          </span>
          <ProjectTools
            project={p}
            onImport={imported}
            onMessage={(text) => setNotice({ area: 'project', text })}
            onSave={keepExample}
            confirmImport={!isExample || dirty}
          />
          {previousProject && previousProject.id !== p.id && (
            <button
              className="text-button"
              disabled={!!busy}
              onClick={() => {
                if (
                  !window.confirm(
                    `Restore “${previousProject.title}” (${previousProject.id})? The current saved activity will take its place as the previous activity. Unsaved edits will be cleared.`,
                  )
                )
                  return;
                imported(previousProject);
                setPreparedPdf(null);
                setNotice({
                  area: 'project',
                  text: 'Previous activity restored with its original cards and calling round.',
                });
              }}
            >
              Restore previous activity
            </button>
          )}
        </div>
        {notice?.area === 'project' && <Notice>{notice.text}</Notice>}
      </div>
    </section>
  );
}
