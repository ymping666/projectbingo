# Bingo Card Kit

An English word Bingo maker using Astro, React, TypeScript and pdf-lib. Generate 1–200 cards, download vector PDFs, and host/check the same stored card matrices. No accounts, database or business backend. Advertising is off.

## Run and verify

Node 22.12+ and npm:

```sh
npm ci
npm run dev
npm run check
npm test
npm run build:production
npm run qa:html
npm run build:preview
npm run qa:html:preview
npm run qa:pdf
python scripts/inspect-pdf.py
```

The Python check needs pdfplumber and pypdf. It verifies actual PDF cells/IDs, page sizes and a 10 pt minimum. Render with Poppler for visual inspection. DOM tests cover real PDF generation, both dirty-download branches, matching snapshots, hosting/undo/checking, old JSON import, restoration, first-call events and failed local storage. Browser viewport checks do not establish real-phone or physical-printer acceptance.

PDF code loads on export. Lato is embedded from `public/fonts/` (OFL license included). Long text wraps and adjusts to at least 10 pt; unsupported glyphs or overflow stop export with an explanation. Complex scripts and emoji are outside this edition. `npm run samples` rebuilds the committed example game packs using this same engine; their fixed example IDs match the corresponding template-page preview.

The free center displays the existing brand mark as vectors rather than the word FREE. It still starts marked; an ordinary custom word FREE remains a called entry. Every template and activity preset has a matching vector header motif. Theme colors selects its own occasion palette; ink saver stays monochrome, and sage and plum remain available. All styles keep word cells white. These are print-only changes: stored matrices, card IDs, free-space settings and calling rounds are preserved. Browser previews and PDFs share motifs, palettes and logo geometry. Fixed template samples use Theme colors; the maker starts with ink saver and restores the user's saved choice.

## Builds and publishing

| Target | Command | Output | Public address | Indexing |
|---|---|---|---|---|
| Formal | `npm run build:production` (also `npm run build`) | `dist/` | https://bingocardkit.com/ | Enabled by default |
| Preview | `npm run build:preview` | `dist-preview/` | https://ymping666.github.io/projectbingo/ | Always disabled |

Both commands explicitly set the deployment target, origin and base path. `INDEXABLE_BUILD=false` suppresses all canonical links, public sitemap entries and indexing even when the domain is supplied. An invalid indexable origin/target is rejected. `/host/` and 404 remain noindex; the formal robots file permits crawling `/host/` so crawlers can read that instruction. No CNAME is added to GitHub Pages.

The existing Cloudflare **projectbingo** static Worker builds `main` with `npm run build` and deploys with `npx wrangler deploy`. `wrangler.jsonc` serves only `dist/`, uses the real 404 page, and does not depend on the last preview build. The GitHub workflow separately tests, builds and publishes **dist-preview/** on pushes to `main`. Preserve the existing Cloudflare domain binding and unrelated DNS records. Host redirects belong in this domain’s Cloudflare Redirect Rules ([official guide](https://developers.cloudflare.com/fundamentals/manage-domains/redirect-domain/)); Workers asset `_redirects` does not support domain-level redirects.

For automatic pushes, the repository owner's **Cloudflare Workers and Pages** GitHub App installation must include `projectbingo` under selected repositories. A repository label in Cloudflare and a successful manual rebuild alone do not verify that access. Keep other repositories' existing authorizations intact. Source updates use ordinary `git push`; the deploy command above runs inside the existing Cloudflare build, so a local Wrangler login is not required.

Formal sitemap: https://bingocardkit.com/sitemap.xml . Submit that URL in the correctly verified Google Search Console and Bing Webmaster Tools properties; no verification tags are fabricated by this project.

## Activities and migration

Storage retains `bingo-print-kit:v1`; schema 1 / generator 1.0 remain compatible. Matrices and card IDs are preserved on import. An optional round `started` flag remembers the first call even after undo to zero; older JSON with progress is recognized as already started. Print changes keep cards and calls. Editing stays a draft until an explicit generation, which creates a new project ID and resets the round. Dirty downloads offer the saved set or a confirmed new set; exports use the returned snapshot.

The two public addresses have separate local storage. At the old preview, choose **Save project**, then **Import JSON** on the formal site. Save a copy before replacing an activity. Neither origin reads the other’s storage; no project data is put in URLs or uploaded. The old preview stays available with a migration notice. When saving is blocked, the inline host and downloads still use the current in-memory snapshot.

## Optional contact and GA4

An empty `PUBLIC_CONTACT_EMAIL` hides Contact. Do not invent an email address. Ads remain disabled; no AdSense ID or ads.txt is supplied.

Feedback is available from the footer and a small floating entry (hidden while hosting/calling). Its approved public responder URL is recorded in `config/feedback.production.json`; `PUBLIC_FEEDBACK_FORM_URL` can override it. It opens Google Forms in a new tab, including without JavaScript. The Google form has required feedback type and message, an optional reply email, no sign-in requirement, no automatic email collection, no respondent autosave, and no public response summary. New-response notifications are enabled for the private owner inbox. This site never includes that receiving address or mail credentials in source or HTML, attaches project content, or sends feedback to analytics. Only the public form URL belongs in the repository. Verify permissions and notification receipt again if replacing the form.

Public production defaults are recorded in `config/analytics.production.json` and applied by the build script. Cloudflare build variables or a local environment file can override them. `PUBLIC_GA4_ID` is a public Measurement ID, never a credential. `PUBLIC_GA4_MANUAL_ONLY=true` may be recorded only after Enhanced Measurement is disabled on that stream; it confirms the platform setting and cannot change it. Setting the flag to false disables this integration. Preview builds always force the ID empty and this flag false. Rebuild after any configuration change. Never put service credentials in public variables.

Only an indexable production build on exactly `https://bingocardkit.com` can request Google’s script, and defaults to enabled without an automatic prompt. A saved opt-out (including an earlier rejection) prevents Google script loading. Preview, localhost and automated browsers send nothing. The footer allows turning statistics off or on; failed statistics do not block the activity. Build-time CSP allows Google only when configured. Privacy follows the actual build configuration. A small allowlist maps recognized incoming search or social referrers to fixed public addresses; the original referrer, path, query and fragment are never sent. Unrecognized and missing sources remain unclassified.

### Verify the download funnel

The production default is opt-out. Initialization reads the saved preference without writing a new `allow` choice. Existing `allow` values can include defaults saved by earlier versions. They cannot establish explicit consent. Check opt-out before the tag loads, during loading, in a second tab and after restoring a page from history. A refusal clears queued events and the local landing path. Check that no new application events fire after withdrawal.

| Path | Expected events |
| --- | --- |
| Download a ready preview | `export_attempt` then `export_success` or `export_error` |
| Apply edits | `generation_attempt` then `generation_success` or `generation_error` |
| Create and download edits | `export_attempt`, then the generation sequence. A generation failure ends the attempt there. A successful generation proceeds to the export result. |
| Save the prepared PDF again | `export_save_click` only |
| Print a blank sheet | Export sequence with `export_type=blank` |
| Click a fixed sample or classroom file | `sample_download` or a classroom event, independent of browser generation |

Measure sessions with successful exports against sessions with attempts, segmented by `export_type`. Also report the raw counts. `template_used` can be skipped on a direct link and a ready preview can skip generation. A successful export means the browser download was triggered. File saving, opening and physical printing remain unverified. `host_start` marks the first call in each round. `project_import_success` marks a successful import.

After an approved release, verify Enhanced Measurement is still off and confirm event names and sanitized fields in GA4 Realtime or DebugView on the production origin. Local and preview tests cannot establish receipt. For breakdowns, register event-scoped custom dimensions for `landing_page_path`, `export_type`, `template_id` and `error_code` as needed. The first known path in a tab expires after 30 minutes of inactivity and excludes queries and fragments. Never send user words, titles, project IDs, file names or raw errors.

If the owner wants to count key events, use [Admin > Data display > Events](https://support.google.com/analytics/answer/13128484?hl=en) to mark the verified `export_success` and optionally `classroom_pack_download` separately. Avoid counting both attempts and successes as the same goal. Check event counts before interpreting zero key events.

Run `npm run samples:food` to rebuild the fixed A4 and US Letter Food Vocabulary Classroom Pack and its three separate activity PDFs. Both sizes use the same word list, pictures and Bingo layouts. The OpenMoji artwork attribution is in the source asset folder and on the PDF picture sheets. For the pack pilot, compare `classroom_pack_download` against `classroom_bingo_download`, `classroom_flashcards_download` and `classroom_matching_download` in GA4. Each measures a download-link click.

Blank sheets use a separate PDF model, never the project word pool or activity storage. Alphabet presets are separate cases on one template page. Cloudflare platform statistics are separate from GA4 preferences; Privacy describes both, without assuming beacon injection or receipt is uniform across responses.

### Printable packs and download measurement

The production zone uses Cloudflare Always Use HTTPS. Verify HTTP 301 responses retain paths and query strings. The build adds canonical Link headers for distinct HTTPS printables in dist/_headers, preserving explicit Christmas Music rules. Rebuild after adding files. Run npm run samples -- winter-bingo or npm run samples -- new-years-eve-bingo to regenerate a sample and both 30-card packs.

An export_attempt starts after the user chooses a set and confirms any replacement. A generation_error can occur on its own or during that attempt, before PDF rendering. export_error covers rendering and download initiation. export_success records a download trigger only. export_save_click can follow either success or an automatic download error. Count sessions separately to avoid double counting. Static full packs, including the 12-card Christmas Music downloads previously counted as samples, use classroom_pack_download. Filter by template_id, paper and page path. No event confirms a completed save or print.
