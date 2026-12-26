import { readFile, readdir, access } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { publicPaths } from '../src/lib/routes';
import { templates } from '../src/lib/templates';
import { christmasMusicId } from '../src/lib/christmas-music';
import { packFor, packFilename, featuredIds, sampleFilename } from '../src/lib/samples';
import {
  classroomDownloadEvents,
  classroomFilename,
  classroomPapers,
  foodClassroomTemplate,
  type ClassroomDownload,
} from '../src/lib/food-classroom';
const preview = process.argv[2] === 'preview';
const directory = preview ? 'dist-preview' : 'dist';
const base = preview ? '/projectbingo/' : '/';
const indexable = !preview && process.env.INDEXABLE_BUILD !== 'false';
const origin = 'https://bingocardkit.com';
const feedbackSettings = JSON.parse(
  await readFile('config/feedback.production.json', 'utf8'),
);
let pages = 0;
const canonicalUrls = new Set<string>();
async function inspect(dir: string) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await inspect(file);
      continue;
    }
    if (!file.endsWith('.html')) continue;
    const html = await readFile(file, 'utf8');
    pages++;
    assert(html.includes('Bingo Card Kit'));
    assert(!html.includes('Bingo Print Kit'));
    assert(
      html.includes(`href="${feedbackSettings.PUBLIC_FEEDBACK_FORM_URL}"`),
      `Missing feedback responder link: ${file}`,
    );
    assert(
      html.includes('data-feedback-open'),
      `Missing feedback entry: ${file}`,
    );
    assert(
      !html.includes('data-recipient='),
      `Public feedback receiving address: ${file}`,
    );
    assert.equal((html.match(/<h1[ >]/g) || []).length, 1, file);
    const relative = path.relative(directory, file).replaceAll('\\', '/');
    const blocked =
      !indexable || relative === 'host/index.html' || relative === '404.html';
    assert(
      html.includes(
        `content="${blocked ? 'noindex, nofollow' : 'index, follow'}"`,
      ),
      `Index rule: ${file}`,
    );
    const canonicals = [
      ...html.matchAll(/<link rel="canonical" href="([^"]+)"/g),
    ];
    assert.equal(canonicals.length, blocked ? 0 : 1, file);
    if (!blocked) {
      canonicalUrls.add(canonicals[0][1]);
      assert.equal(
        canonicals[0][1],
        origin + '/' + relative.replace(/index\.html$/, ''),
      );
    }
    if (preview) {
      assert(html.includes('Our main site is now'));
      assert(!html.includes('Statistics preferences'));
    }
    for (const match of html.matchAll(/(?:href|src)="(\/[^"]*)"/g)) {
      const pathname = match[1].split(/[?#]/)[0];
      assert(pathname.startsWith(base), `Outside base: ${file} ${pathname}`);
      const target = path.join(
        directory,
        pathname.slice(base.length),
        pathname.endsWith('/') ? 'index.html' : '',
      );
      await access(target).catch(() => {
        throw new Error(`Broken local link ${match[1]} in ${file}`);
      });
    }
  }
}
await inspect(directory);
if (indexable) {
  const headers = (await readFile('dist/_headers', 'utf8')).replaceAll('\r', '');
  for (const file of await readdir('dist/samples')) {
    if (!file.endsWith('.pdf')) continue;
    const url = `${origin}/samples/${file}`;
    const canonical = file.startsWith(`bingo-card-kit-${christmasMusicId}-`)
      ? `${origin}/templates/${christmasMusicId}/` : url;
    assert.equal(headers.split(`\n${url}\n  Link: <${canonical}>; rel="canonical"`).length, 2, file);
  }
}
const homeHtml = await readFile(`${directory}/index.html`, 'utf8');
assert.match(homeHtml, /class="editor-panel" inert/);
assert.match(homeHtml, /class="preview-panel"[^>]* inert/);
const lesson = await readFile(`${directory}/esl-bingo/index.html`, 'utf8');
for (const paper of classroomPapers) {
  const pdf = classroomFilename('pack', paper);
  assert(lesson.includes(`href="${base}samples/${pdf}" download data-classroom-download="pack" data-classroom-paper="${paper.id}" data-classroom-template="${foodClassroomTemplate}"`));
}
const printOptions = homeHtml.match(/<nav[^>]*aria-label="Ready-to-print options"[^>]*>(.*?)<\/nav>/s)?.[1];
assert(printOptions?.includes(`href="${base}holiday-bingo/"`));
for (const id of ['christmas-bingo', christmasMusicId, 'winter-bingo', 'new-years-eve-bingo']) {
  assert(homeHtml.includes(`href="${base}templates/${id}/"`));
  assert.equal(homeHtml.split(`data-classroom-template="${id}"`).length, 3);
}
const holidayHtml = await readFile(`${directory}/holiday-bingo/index.html`, 'utf8');
assert(holidayHtml.includes('Free Printable Holiday Bingo Cards'));
assert(holidayHtml.includes('Christmas, winter and New Year’s Eve Bingo</h2>'));
assert(holidayHtml.includes(`href="${base}templates/${christmasMusicId}/"`));
const catalogHtml = await readFile(`${directory}/templates/index.html`, 'utf8');
assert(catalogHtml.includes('aria-label="Search templates"'));
assert.equal([...catalogHtml.matchAll(/\sdata-catalog-card\b/g)].length, templates.length);
assert(!catalogHtml.includes('class="bingo-grid"'));
for (const t of templates) {
  const html = await readFile(
    `${directory}/templates/${t.id}/index.html`,
    'utf8',
  );
  if (t.id === foodClassroomTemplate) {
    assert(html.includes('Free ESL Food Bingo PDF – 24 Cards'));
    assert(html.includes('Print 24 different 3×3 Bingo cards for 16 food words'));
  } else if (packFor(t.id)) {
    assert(html.includes(`Free ${packFor(t.id)!.title} PDF – 30 Printable Cards`));
    for (const paper of classroomPapers) {
      assert(html.includes(`href="${base}samples/${packFilename(t.id, paper.id)}" download data-classroom-download="pack" data-classroom-paper="${paper.id}" data-classroom-template="${t.id}"`));
    }
  } else {
    assert(html.includes(t.description));
  }
  for (const w of t.words) assert(html.includes(w), `Missing SSR word ${w}`);
  assert(html.includes(`${base}?template=${t.id}`));
  assert(html.includes(`data-template-use="${t.id}"`));
  if (featuredIds.includes(t.id))
    assert(html.includes(`${base}samples/${sampleFilename(t.id)}`));
  if (t.id === christmasMusicId) {
    assert(html.includes('Free Printable Christmas Music Bingo Cards'));
    assert(html.includes('How to play Christmas Music Bingo'));
    assert.equal(html.includes('"@type":"BreadcrumbList"'), indexable);
    assert(html.includes('data-classroom-paper="A4"'));
    assert(html.includes('data-classroom-paper="Letter"'));
    assert(html.includes(`${base}samples/${sampleFilename(`${t.id}-letter`)}`));
  }
  if (t.id === foodClassroomTemplate) {
    for (const label of ['Classroom Bingo', 'Picture flashcards', 'Matching game'])
      assert(html.includes(`>${label}</h3>`), `Missing activity title: ${label}`);
    for (const part of Object.keys(classroomDownloadEvents) as ClassroomDownload[]) {
      for (const paper of classroomPapers) {
        const href = `${base}samples/${classroomFilename(part, paper)}`;
        assert(
          html.includes(`href="${href}" download data-classroom-download="${part}" data-classroom-paper="${paper.id}"`),
          `Missing classroom download or event attributes for ${href}`,
        );
      }
    }
  } else if (!packFor(t.id) && t.id !== christmasMusicId) {
    assert(!html.includes('data-classroom-download='), t.id);
  }
}
const sitemap = await readFile(`${directory}/sitemap.xml`, 'utf8');
assert(!sitemap.includes('/host/'));
assert(!sitemap.includes('github.io'));
const locations = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
  (m) => m[1],
);
assert.equal(locations.length, indexable ? publicPaths.length : 0);
assert.equal(new Set(locations).size, locations.length);
assert.deepEqual(new Set(locations), canonicalUrls);
assert.deepEqual(canonicalUrls, new Set(indexable ? publicPaths.map(p => origin + p) : []));
assert(publicPaths.length >= 50);
const allHtml = await Promise.all(
  publicPaths.map(async (route) => ({
    route,
    html: await readFile(path.join(directory, route, 'index.html'), 'utf8'),
  })),
);
for (const field of [
  /<title>(.*?)<\/title>/s,
  /<meta name="description" content="([^"]*)"/,
  /<h1\b[^>]*>(.*?)<\/h1>/s,
]) {
  const seen = new Map<string, string>();
  for (const { route, html } of allHtml) {
    const value = html.match(field)?.[1].replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
    assert(value, `Missing ${field} on ${route}`);
    assert(!seen.has(value), `Duplicate ${field} on ${route} and ${seen.get(value)}`);
    seen.set(value, route);
  }
}
// Only static anchors reachable from the homepage count. Isolated cycles,
// canonical tags and links inside scripts do not provide a crawl path.
const links = new Map<string, string[]>(allHtml.map(({ route, html }) => [
  route,
  [...html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').matchAll(/<a\s[^>]*?\bhref="([^"]+)"/g)]
    .map(([, href]) => href.split(/[?#]/)[0])
    .filter(path => path.startsWith(base))
    .map(path => '/' + path.slice(base.length)),
]));
const reached = new Set(['/']);
for (const route of reached)
  for (const target of links.get(route) ?? [])
    if (links.has(target)) reached.add(target);
for (const route of publicPaths) assert(reached.has(route), `Unreachable page ${route}`);
for (const url of locations) {
  assert(url.startsWith(origin + '/'));
  await access(path.join(directory, new URL(url).pathname, 'index.html'));
}
const robots = await readFile(`${directory}/robots.txt`, 'utf8');
assert(
  indexable
    ? robots.includes(`Sitemap: ${origin}/sitemap.xml`) &&
        !robots.includes('Disallow: /host')
    : robots.includes('Disallow: /'),
);
await access(`${directory}/CNAME`).then(
  () => {
    throw new Error('Unexpected CNAME');
  },
  () => {},
);
console.log(
  `${preview ? 'Preview' : 'Production'}: ${pages} static pages; correct indexing, canonical, sitemap, template content and all local assets/links verified.`,
);
