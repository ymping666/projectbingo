import { useEffect, useState } from 'react';
import {
  parseProject,
  STORAGE_KEY,
  MAX_FILE,
  type Project,
  type Card,
} from '../lib/model';
import { Download, Upload, Check, AlertCircle } from 'lucide-react';
import { config } from '../lib/config';
import { track, projectParameters } from '../lib/analytics';
import { longestWordEm } from '../lib/card-text';
import { BrandMark, BingoHeading } from './BrandMark';
import { cardStyle } from '../lib/card-art';
export function download(data: BlobPart, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  try {
    triggerDownload(url, name);
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}

export function triggerDownload(url: string, name: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  try {
    a.click();
  } finally {
    a.remove();
  }
}
const PREVIOUS_PROJECT_KEY = `${STORAGE_KEY}:previous`;
export function useProject(initial?: Project) {
  const [project, setP] = useState<Project | undefined>(initial),
    [previousProject, setPreviousProject] = useState<Project>(),
    [ready, setReady] = useState(false),
    [save, setSave] = useState(''),
    [isExample, setIsExample] = useState(true);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        setP(parseProject(raw));
        setIsExample(false);
        setSave('Restored from this browser');
      }
    } catch (e) {
      setSave(
        `Local restore unavailable: ${(e as Error).message} Download JSON to keep your work.`,
      );
    }
    try {
      const previous = localStorage.getItem(PREVIOUS_PROJECT_KEY);
      if (previous) setPreviousProject(parseProject(previous));
    } catch {
      // An unreadable backup does not prevent the current project from loading.
    }
    setReady(true);
  }, []);
  useEffect(() => {
    const listener = (e: StorageEvent) => {
      if (e.key === PREVIOUS_PROJECT_KEY) {
        try {
          setPreviousProject(e.newValue ? parseProject(e.newValue) : undefined);
        } catch {}
      }
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          setP(parseProject(e.newValue));
          setIsExample(false);
          setSave('Restored from this browser');
        } catch {
          setSave(
            'Another tab supplied an invalid project. Your current project is unchanged.',
          );
        }
      }
    };
    window.addEventListener('storage', listener);
    return () => window.removeEventListener('storage', listener);
  }, []);
  const setProject = (p: Project) => {
    const replaced = !isExample && project?.id !== p.id ? project : undefined;
    if (replaced) setPreviousProject(replaced);
    setP(p);
    setIsExample(false);
    try {
      if (replaced)
        localStorage.setItem(PREVIOUS_PROJECT_KEY, JSON.stringify(replaced));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
      setSave('Saved on this browser');
    } catch {
      setSave('Local saving failed. Download project JSON to keep your work.');
    }
  };
  return {
    project,
    previousProject,
    setProject,
    setExample: setP,
    isExample,
    ready,
    save,
  };
}
export function ProjectTools({
  project,
  onImport,
  onMessage,
  onSave,
  confirmImport = !!project,
}: {
  project?: Project;
  onImport: (p: Project) => void;
  onMessage: (s: string) => void;
  onSave?: () => void;
  confirmImport?: boolean;
}) {
  async function load(file?: File) {
    if (!file) return;
    try {
      if (file.size > MAX_FILE)
        throw new Error('Project files must be at most 2 MB.');
      const next = parseProject(await file.text());
      if (
        confirmImport &&
        !window.confirm(
          'Replace the current activity with this imported project? Download your current JSON first if you need it.',
        )
      )
        return;
      onImport(next);
      track('project_import_success', projectParameters(next));
      onMessage('Project imported. Your cards and round are ready.');
    } catch (e) {
      onMessage((e as Error).message);
    }
  }
  return (
    <div className="project-tools">
      <button
        className="text-button"
        disabled={!project}
        onClick={() => {
          if (!project) return;
          download(
            JSON.stringify(project, null, 2),
            `bingo-card-kit-${project.id}.json`,
            // Force a file download in embedded browsers that preview JSON MIME types.
            'application/octet-stream',
          );
          onSave?.();
        }}
      >
        <Download size={15} /> Save project
      </button>
      <label className="text-button file-label">
        <Upload size={15} /> Import JSON
        <input
          aria-label="Import project JSON"
          type="file"
          accept=".json,application/json"
          onChange={(e) => {
            void load(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </label>
    </div>
  );
}
export function CardView({
  project,
  card,
  hits,
  winning,
}: {
  project: Project;
  card: Card;
  hits?: boolean[];
  winning?: Set<number>;
}) {
  const words = new Map(project.words.map((w) => [w.id, w.text]));
  const { palette } = cardStyle(project.print.theme, project.templateId);
  return (
    <div
      className={`bingo-card theme-${project.print.theme} mode-${project.mode || 'called'}`}
      style={
        {
          '--card-dark': palette.dark,
          '--card-light': palette.light,
          '--card-line': palette.line,
          '--card-accent': palette.accent,
        } as React.CSSProperties
      }
    >
      <div className="card-title">{project.title}</div>
      <BingoHeading
        theme={project.print.theme}
        templateId={project.templateId}
      />
      <div
        className="bingo-grid"
        style={
          {
            gridTemplateColumns: `repeat(${project.size},minmax(0,1fr))`,
            '--grid-size': project.size,
            '--cell-max-font': project.size === 3 ? '20px' : '14px',
          } as React.CSSProperties
        }
      >
        {card.cells.map((c, i) => (
          <div
            key={i}
            className={`bingo-cell ${c.kind === 'free' ? 'free' : ''} ${hits?.[i] ? 'hit' : ''} ${winning?.has(i) ? 'winning' : ''}`}
          >
            {c.kind === 'free' ? (
              <span
                className="center-logo"
                role="img"
                aria-label="Bingo Card Kit logo: free center space, already marked"
              >
                <BrandMark mono={project.print.theme === 'ink'} />
              </span>
            ) : (
              <span
                className="cell-word"
                style={
                  {
                    '--word-em': longestWordEm(words.get(c.wordId)!),
                  } as React.CSSProperties
                }
              >
                {words.get(c.wordId)}
                {project.mode === 'people' && (
                  <small className="name-line">Name: __________</small>
                )}
              </span>
            )}
            {hits?.[i] && c.kind !== 'free' && (
              <span className="hit-check" aria-label="Called">
                ✓
              </span>
            )}
          </div>
        ))}
      </div>
      {project.free && (
        <div className="card-center-note">
          Center logo = free space, already marked.
        </div>
      )}
      <div className="card-footer">
        <span>{config.name}</span>
        <span>{card.id}</span>
      </div>
    </div>
  );
}
export function Notice({
  children,
  error = false,
}: {
  children: React.ReactNode;
  error?: boolean;
}) {
  return (
    <div
      className={`notice ${error ? 'error' : ''}`}
      role={error ? 'alert' : 'status'}
    >
      {error ? <AlertCircle size={17} /> : <Check size={17} />}
      <span>{children}</span>
    </div>
  );
}
