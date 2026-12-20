import { readFile, mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { generate, type Print } from '../src/lib/model';
import { food, templateDraft, allPresets } from '../src/lib/templates';
import { cardThemes } from '../src/lib/card-themes';
import { exportPdf } from '../src/lib/pdf';
import { packFilename, packProject, seasonalPacks } from '../src/lib/samples';
const font = new Uint8Array(await readFile('public/fonts/Lato-Regular.ttf'));
await mkdir('output/pdf', { recursive: true });
for (const paper of ['A4', 'Letter'] as const)
  for (const perPage of [1, 2, 4] as const) {
    const print: Print = { paper, perPage, theme: 'ink' };
    const p = generate({ ...templateDraft(food), count: 5 }, print);
    const result = await exportPdf(p, false, font);
    const pdf = await PDFDocument.load(result.bytes);
    assert.equal(pdf.getPageCount(), Math.ceil(5 / perPage));
    assert(
      Math.abs(pdf.getPage(0).getWidth() - (paper === 'A4' ? 595.28 : 612)) <
        0.01,
    );
    await writeFile(`output/pdf/${paper}-${perPage}-cards.pdf`, result.bytes);
    await writeFile(
      `output/pdf/${paper}-${perPage}-project.json`,
      JSON.stringify(p, null, 2),
    );
    console.log(
      `${paper} / ${perPage}: ${result.cardPages} pages for 5 cards; dimensions verified`,
    );
  }
const large = generate(
  { ...templateDraft(food), count: 200 },
  { paper: 'A4', perPage: 4, theme: 'ink' },
);
const big = await exportPdf(large, false, font);
assert.equal((await PDFDocument.load(big.bytes)).getPageCount(), 50);
await writeFile('output/pdf/200-cards.pdf', big.bytes);
console.log('200 cards / 4 per page: exactly 50 player pages');
const p = generate(templateDraft(food), {
  paper: 'A4',
  perPage: 2,
  theme: 'ink',
});
const pack = await exportPdf(p, true, font);
assert.equal(pack.cardPages, 20);
assert(pack.extraPages >= 2);
await writeFile('output/pdf/bingo-test-game-pack.pdf', pack.bytes);
await writeFile(
  'output/pdf/bingo-test-project.json',
  JSON.stringify(p, null, 2),
);
const latin = generate(
  {
    ...templateDraft(food),
    title: 'Café “Bingo” — crème brûlée',
    text: [
      'Café',
      'Crème brûlée',
      'Jalapeño',
      'Piñata',
      'Ångström',
      'Œuvre',
      'Straße',
      'It’s fun',
      'A short phrase',
      ...food.words,
    ].join('\n'),
    count: 5,
  },
  { paper: 'Letter', perPage: 4, theme: 'plum' },
);
await writeFile(
  'output/pdf/latin-and-phrases.pdf',
  (await exportPdf(latin, true, font)).bytes,
);
const missing = structuredClone(latin);
missing.words[0].text = 'Smile 😀';
await assert.rejects(() => exportPdf(missing, true, font), /cannot display/);
const oneCard = structuredClone(latin);
oneCard.cards = oneCard.cards.slice(0, 1);
const unused = oneCard.words.find((word) =>
  !oneCard.cards[0].cells.some((cell) => cell.kind === 'word' && cell.wordId === word.id),
);
assert(unused);
unused.text = 'Smile 😀';
assert.equal((await exportPdf(oneCard, false, font)).cardPages, 1);
await assert.rejects(() => exportPdf(oneCard, true, font), /cannot display/);
const overflow = structuredClone(latin);
overflow.words.forEach((w) => (w.text = 'W'.repeat(80)));
await assert.rejects(() => exportPdf(overflow, false, font), /10 pt/);
// The printed logo must not replace an ordinary custom word called FREE.
for (const free of [true, false]) {
  const project = generate(
    {
      ...templateDraft(food),
      size: 3,
      free,
      count: 1,
      text:
        'FREE\nApple\nBanana\nPear\nGrape\nPeach\nPlum\nKiwi' +
        (free ? '' : '\nMango'),
    },
    { paper: 'A4', perPage: 1, theme: 'ink' },
  );
  const name = `literal-free-${free ? 'logo' : 'no-logo'}`;
  await writeFile(
    `output/pdf/${name}.pdf`,
    (await exportPdf(project, false, font)).bytes,
  );
  await writeFile(`output/pdf/${name}.json`, JSON.stringify(project));
}
console.log(
  `40-card A4 game pack: ${pack.cardPages} player + ${pack.extraPages} extra pages. Latin punctuation exports; missing glyphs and overflow reject clearly.`,
);
for (const pack of seasonalPacks) {
  const template = allPresets.find(t => t.id === pack.id)!;
  const a4 = packProject(template, 'A4');
  assert.deepEqual(packProject(template, 'Letter').cards, a4.cards);
  assert.equal(new Set(a4.cards.map(card => JSON.stringify(card.cells))).size, 30);
  for (const paper of ['A4', 'Letter'] as const) {
    const pdf = await PDFDocument.load(await readFile(`public/samples/${packFilename(pack.id, paper)}`));
    assert.equal(pdf.getTitle(), pack.title);
    assert.equal(pdf.getSubject(), `Project ${pack.projectId} • 30 cards`);
    assert(pdf.getPageCount() >= 17, 'Expected caller list and rules after 15 player pages');
    assert(Math.abs(pdf.getPage(0).getWidth() - (paper === 'A4' ? 595.28 : 612)) < 0.01);
  }
}
const music = allPresets.find((template) => template.id === 'music-bingo')!;
const musicProject = generate(templateDraft(music), {
  paper: 'A4', perPage: 2, theme: 'ink',
});
const longestSong = musicProject.words.find((word) => word.text === 'I Wanna Dance with Somebody')!;
assert(musicProject.cards.some(({ cells }) => cells.some((cell) => cell.kind === 'word' && cell.wordId === longestSong.id)));
for (const paper of ['A4', 'Letter'] as const) {
  for (const perPage of [1, 2, 4] as const) {
    const project = { ...musicProject, print: { ...musicProject.print, paper, perPage } };
    const exported = await exportPdf(project, true, font);
    const pdf = await PDFDocument.load(exported.bytes);
    assert.equal(exported.cardPages, Math.ceil(40 / perPage));
    assert.equal(pdf.getSubject(), `Project ${musicProject.id} • 40 cards`);
  }
}
console.log('Music Bingo: one 40-card project exports in all six paper and layout combinations.');
// Exercise every preset's artwork through the real exporter, including image paths,
// names to write for icebreakers, and the widest four-up header arrangement.
await mkdir('output/pdf/themes', { recursive: true });
for (const t of allPresets) {
  assert(t.id in cardThemes, `Missing card design for ${t.id}`);
  const project = generate(
    { ...templateDraft(t), count: 1 },
    {
      paper: 'A4',
      perPage: 1,
      theme: 'themed',
    },
  );
  const result = await exportPdf(project, false, font);
  assert.equal((await PDFDocument.load(result.bytes)).getPageCount(), 1);
  await writeFile(`output/pdf/themes/${t.id}.pdf`, result.bytes);
  await writeFile(`output/pdf/themes/${t.id}.json`, JSON.stringify(project));
}
for (const templateId of [
  'christmas-bingo',
  'halloween-bingo',
  'winter-bingo',
  'alphabet-bingo',
]) {
  const t = allPresets.find((t) => t.id === templateId)!;
  for (const paper of ['A4', 'Letter'] as const) {
    const project = generate(
      { ...templateDraft(t), count: 4 },
      { paper, perPage: 4, theme: 'themed' },
    );
    assert.equal(
      (
        await PDFDocument.load((await exportPdf(project, false, font)).bytes)
      ).getPageCount(),
      1,
    );
  }
}
console.log(
  `All ${allPresets.length} template and activity designs export, plus dense seasonal A4/Letter layouts.`,
);
