import { spawnSync } from 'node:child_process';
import { appendFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { loadEnv } from 'vite';
// Public deployment values only; never put tokens or credentials in this file.
const analyticsDefaults = JSON.parse(
  readFileSync(
    new URL('../config/analytics.production.json', import.meta.url),
    'utf8',
  ),
);
const feedbackDefaults = JSON.parse(
  readFileSync(
    new URL('../config/feedback.production.json', import.meta.url),
    'utf8',
  ),
);
const supplied = {
  ...analyticsDefaults,
  ...feedbackDefaults,
  ...loadEnv('production', process.cwd(), ''),
  ...process.env,
};
const target = process.argv[2] || 'production';
if (!['production', 'preview'].includes(target))
  throw new Error('Unknown build target.');
const preview = target === 'preview';
const env = {
  ...supplied,
  ASTRO_TELEMETRY_DISABLED: '1',
  PUBLIC_DEPLOYMENT: target,
  PUBLIC_SITE_URL: preview
    ? 'https://ymping666.github.io'
    : 'https://bingocardkit.com',
  PUBLIC_BASE_PATH: preview ? '/projectbingo/' : '/',
  INDEXABLE_BUILD: preview ? 'false' : (supplied.INDEXABLE_BUILD ?? 'true'),
  ...(preview ? { PUBLIC_GA4_ID: '', PUBLIC_GA4_MANUAL_ONLY: 'false' } : {}),
};
const result = spawnSync(
  process.execPath,
  ['node_modules/astro/astro.js', 'build'],
  { env, stdio: 'inherit' },
);
if (
  result.status === 0 &&
  !preview &&
  env.INDEXABLE_BUILD === 'true' &&
  /^G-[A-Z0-9]{6,20}$/.test(env.PUBLIC_GA4_ID || '') &&
  env.PUBLIC_GA4_MANUAL_ONLY === 'true'
) {
  const headers = readFileSync('dist/_headers', 'utf8')
    .replace(
      "script-src 'self' 'unsafe-inline'",
      "script-src 'self' 'unsafe-inline' https://www.googletagmanager.com",
    )
    .replace(
      "connect-src 'self'",
      "connect-src 'self' https://www.google-analytics.com https://region1.google-analytics.com https://www.googletagmanager.com",
    );
  writeFileSync('dist/_headers', headers);
}
// Keep distinct printables separate. The two music PDFs already declare
// their landing page in public/_headers. Never emit production rules in preview.
if (result.status === 0 && !preview && env.INDEXABLE_BUILD === 'true') {
  const existing = readFileSync('dist/_headers', 'utf8');
  const rules = [];
  for (const file of readdirSync('dist/samples').sort()) {
    if (!file.endsWith('.pdf')) continue;
    if (!/^[a-z0-9-]+\.pdf$/.test(file)) throw new Error('Invalid sample filename');
    const url = `${env.PUBLIC_SITE_URL}/samples/${file}`;
    if (!existing.includes(url)) rules.push(`${url}\n  Link: <${url}>; rel="canonical"\n`);
  }
  appendFileSync('dist/_headers', '\n' + rules.join('\n'));
}
process.exit(result.status ?? 1);
