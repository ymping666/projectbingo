import { generate, type Print } from './model';
import { expansionTemplates } from './expansion';
import { templates, templateDraft, type Template } from './templates';
import { christmasMusicCardCount, christmasMusicId } from './christmas-music';

export const featuredIds = [
  ...new Set([
    'food-vocabulary-bingo',
    'classroom-objects-bingo',
    'christmas-bingo',
    'sight-word-bingo',
    'alphabet-bingo',
    'numbers-1-20-bingo',
    'thanksgiving-bingo',
    ...expansionTemplates.map((t) => t.id),
    ...templates.map((t) => t.id),
  ]),
];
function sampleRandom(seed: number) {
  return () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
export function sampleProject(t: Template, variant?: string, paper: Print['paper'] = 'A4') {
  const christmasMusic = t.id === christmasMusicId;
  const id =
    variant === 'lowercase'
      ? 'ABC00002'
      : [
          'F00D0001',
          'C1A55001',
          'DEC25001',
          '51A70001',
          'ABC00001',
          '12300001',
          '7AA00001',
        ][featuredIds.indexOf(t.id)] ||
        [...t.id]
          .reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 173)
          .toString(16)
          .padStart(8, '0')
          .toUpperCase();
  const p = generate(
    {
      ...templateDraft(t, variant),
      title: christmasMusic ? 'Christmas Music Bingo' : `${t.name} Bingo${variant ? ` ${variant}` : ''} (Sample)`,
      count: christmasMusic ? christmasMusicCardCount : 2,
    },
    { paper, perPage: 2, theme: 'themed' },
    sampleRandom(173 + t.words.length),
    id,
  );
  p.createdAt = '2026-10-22T00:00:00.000Z';
  return p;
}
export const sampleFilename = (id: string) => `bingo-card-kit-${id}-sample.pdf`;

export const seasonalPacks = [
  { id: 'christmas-bingo', title: 'Christmas Bingo', seed: 2512, projectId: 'DEC25030' },
  { id: 'winter-bingo', title: 'Winter Bingo', seed: 1201, projectId: 'DEC21030' },
  { id: 'new-years-eve-bingo', title: 'New Year’s Eve Bingo', seed: 3112, projectId: 'DEC31030' },
] as const;
export const packFor = (id: string) => seasonalPacks.find(pack => pack.id === id);
export const packCardCount = 30;
export function packProject(t: Template, paper: Print['paper']) {
  const pack = packFor(t.id);
  if (!pack) throw new Error('Unknown seasonal pack');
  const project = generate(
    { ...templateDraft(t), title: pack.title, count: packCardCount },
    { paper, perPage: 2, theme: 'ink' },
    sampleRandom(pack.seed),
    pack.projectId,
  );
  project.createdAt = t.id === 'christmas-bingo' ? '2026-12-12T00:00:00.000Z' : '2026-12-20T00:00:00.000Z';
  return project;
}
export const packFilename = (id: string, paper: Print['paper']) =>
  `bingo-card-kit-${id}-${packCardCount}-cards-${paper.toLowerCase()}.pdf`;
