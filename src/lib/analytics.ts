import { presetIds, publicPaths } from './routes';
import { productionBuild, productionOrigin } from './deployment';
import type { Project } from './model';
import { classroomDownloadEvents } from './food-classroom';
export type AnalyticsEvent =
  | (typeof classroomDownloadEvents)[keyof typeof classroomDownloadEvents]
  | 'caller_start'
  | 'conference_share'
  | 'conference_share_visit'
  | 'conference_two_marks'
  | 'sample_download'
  | 'template_used'
  | 'generation_attempt'
  | 'generation_error'
  | 'export_attempt'
  | 'export_save_click'
  | 'generation_success'
  | 'export_success'
  | 'export_error'
  | 'host_start'
  | 'project_import_success';
export type EventInput = {
  templateId?: unknown;
  size?: unknown;
  count?: unknown;
  paper?: unknown;
  perPage?: unknown;
  exportType?: unknown;
  errorCode?: unknown;
  source?: unknown;
};
export type SafePayload = Record<string, string | number | boolean>;
const events = new Set<AnalyticsEvent>([
  ...Object.values(classroomDownloadEvents),
  'caller_start',
  'conference_share',
  'conference_share_visit',
  'conference_two_marks',
  'sample_download',
  'template_used',
  'generation_attempt',
  'generation_error',
  'export_attempt',
  'export_save_click',
  'generation_success',
  'export_success',
  'export_error',
  'host_start',
  'project_import_success',
]);
const knownTemplates = new Set(presetIds);
const errors = new Set([
  'font_load',
  'unsupported_glyph',
  'text_overflow',
  'download_error',
  'export_failed',
]);
const routes = new Set([...publicPaths, '/host/']);
export function safeParameters(input: EventInput = {}): SafePayload {
  const result: SafePayload = {};
  if (
    typeof input.templateId === 'string' &&
    knownTemplates.has(input.templateId)
  )
    result.template_id = input.templateId;
  if (input.size === 3 || input.size === 5) result.grid_size = input.size;
  if (
    typeof input.count === 'number' &&
    Number.isInteger(input.count) &&
    input.count >= 1 &&
    input.count <= 200
  )
    result.card_count = input.count;
  if (input.paper === 'A4' || input.paper === 'Letter')
    result.paper = input.paper;
  if (input.perPage === 1 || input.perPage === 2 || input.perPage === 4)
    result.cards_per_page = input.perPage;
  if (
    ['cards', 'game_pack', 'sample', 'blank'].includes(
      input.exportType as string,
    )
  )
    result.export_type = input.exportType as string;
  if (typeof input.errorCode === 'string' && errors.has(input.errorCode))
    result.error_code = input.errorCode;
  if (input.source === 'conference-share') result.source = input.source;
  return result;
}
export function safePageLocation(pathname: string) {
  return productionOrigin + safePath(pathname);
}
function safePath(pathname: string) {
  const path = pathname.split(/[?#]/)[0];
  return routes.has(path) ? path : '/404/';
}
const LANDING_KEY = 'bingo-card-kit:analytics-landing';
const LANDING_TIMEOUT = 30 * 60 * 1000;
type Landing = { path: string; lastSeen: number };
let landing: Landing | undefined;
function landingPagePath(): string {
  const now = Date.now();
  if (!landing) {
    try {
      const saved = JSON.parse(sessionStorage.getItem(LANDING_KEY) || 'null');
      if (
        typeof saved?.path === 'string' &&
        safePath(saved.path) === saved.path &&
        typeof saved.lastSeen === 'number'
      )
        landing = saved;
    } catch {}
  }
  const elapsed = landing ? now - landing.lastSeen : Infinity;
  const path =
    landing && elapsed >= 0 && elapsed < LANDING_TIMEOUT
      ? landing.path
      : safePath(location.pathname);
  landing = { path, lastSeen: now };
  try {
    sessionStorage.setItem(LANDING_KEY, JSON.stringify(landing));
  } catch {}
  return path;
}
// Only fixed public origins are reported; never transmit the original referrer.
export function safeReferrer(referrer: string): string {
  try {
    const url = new URL(referrer);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
    const host = url.hostname.toLowerCase();
    if (['google.com', 'www.google.com', 'google.co.uk', 'www.google.co.uk',
      'google.ca', 'www.google.ca', 'google.com.au', 'www.google.com.au'].includes(host)) {
      if (url.pathname === '/search') return 'https://www.google.com/search';
      return url.pathname === '/' ? 'https://www.google.com/' : '';
    }
    const sources: Record<string, string> = {
      'reddit.com': 'https://www.reddit.com/',
      'www.reddit.com': 'https://www.reddit.com/',
      'old.reddit.com': 'https://www.reddit.com/',
      'bing.com': 'https://www.bing.com/',
      'www.bing.com': 'https://www.bing.com/',
      'pinterest.com': 'https://www.pinterest.com/',
      'www.pinterest.com': 'https://www.pinterest.com/',
      't.co': 'https://t.co/',
    };
    return sources[host] ?? '';
  } catch {
    return '';
  }
}
export function createTracker(
  emit: (event: string, payload: SafePayload) => void,
  enabled: () => boolean,
  path: () => string,
) {
  const sent = new Set<string>();
  return (
    event: AnalyticsEvent,
    input: EventInput = {},
    localOnceKey?: string,
  ) => {
    try {
      if (
        !events.has(event) ||
        !enabled() ||
        (localOnceKey && sent.has(localOnceKey))
      )
        return;
      if (localOnceKey) sent.add(localOnceKey);
      emit(event, {
        ...safeParameters(input),
        page_location: safePageLocation(path()),
        page_title: 'Bingo Card Kit',
        page_referrer: '',
      });
    } catch {
      /* Usage measurement must never interrupt an activity. */
    }
  };
}
const env = import.meta.env || {};
export const measurementId = env.PUBLIC_GA4_ID || '';
// Enable only after the property owner has turned OFF every GA4 Enhanced Measurement option.
export const analyticsConfigured =
  productionBuild &&
  /^G-[A-Z0-9]{6,20}$/.test(measurementId) &&
  env.PUBLIC_GA4_MANUAL_ONLY === 'true';
export const CONSENT_KEY = 'bingo-card-kit:analytics-consent';
let consent = false,
  active = false,
  loaded = false,
  awaitingTag = false,
  loading: Promise<boolean> | undefined;
const pendingEvents: [string, SafePayload][] = [];
type GAWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
};
const eligible = () =>
  analyticsConfigured &&
  typeof window !== 'undefined' &&
  window.location.origin === productionOrigin &&
  !navigator.webdriver &&
  env.MODE !== 'test';
export function readConsent(): boolean | undefined {
  try {
    const v = localStorage.getItem(CONSENT_KEY);
    return v === 'allow' ? true : v === 'deny' ? false : undefined;
  } catch {
    return undefined;
  }
}
function disableCookies() {
  for (const part of document.cookie.split(';')) {
    const name = part.trim().split('=')[0];
    if (name.startsWith('bck_ga'))
      document.cookie = `${name}=; Max-Age=0; Path=/; SameSite=Lax; Secure`;
  }
}
export async function setAnalyticsConsent(
  allow: boolean,
  { persist = true } = {},
): Promise<boolean> {
  consent = allow;
  if (persist) {
    try {
      localStorage.setItem(CONSENT_KEY, allow ? 'allow' : 'deny');
    } catch {}
  }
  if (typeof window === 'undefined') return false;
  const w = window as GAWindow;
  (w as unknown as Record<string, unknown>)[`ga-disable-${measurementId}`] =
    !allow;
  if (!allow) {
    active = false;
    pendingEvents.length = 0;
    landing = undefined;
    try {
      sessionStorage.removeItem(LANDING_KEY);
    } catch {}
    disableCookies();
    return true;
  }
  if (!eligible()) return false;
  if (loaded) {
    active = true;
    return true;
  }
  if (loading) {
    await loading;
    return active;
  }
  w.dataLayer = w.dataLayer || [];
  const referrer = safeReferrer(document.referrer);
  w.gtag = function () {
    w.dataLayer!.push(arguments);
  };
  // Production defaults to enabled; a saved opt-out prevents script loading.
  w.gtag('consent', 'default', {
    analytics_storage: 'granted',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
  });
  w.gtag('set', {
    page_location: safePageLocation(location.pathname),
    page_title: 'Bingo Card Kit',
    page_referrer: referrer,
    ads_data_redaction: true,
    url_passthrough: false,
  });
  w.gtag('js', new Date());
  w.gtag('config', measurementId, {
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    page_location: safePageLocation(location.pathname),
    page_title: 'Bingo Card Kit',
    page_referrer: referrer,
    cookie_prefix: 'bck',
    cookie_domain: 'none',
    cookie_flags: 'SameSite=Lax;Secure',
  });
  landingPagePath();
  awaitingTag = true;
  loading = new Promise<boolean>((resolve) => {
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
    script.referrerPolicy = 'no-referrer';
    const timer = setTimeout(() => {
      active = false;
      awaitingTag = false;
      pendingEvents.length = 0;
      resolve(false);
    }, 8000);
    script.onload = () => {
      clearTimeout(timer);
      loaded = true;
      awaitingTag = false;
      active = consent;
      const queued = pendingEvents.splice(0);
      if (active) {
        w.gtag?.('event', 'page_view', {
          page_location: safePageLocation(location.pathname),
          page_title: 'Bingo Card Kit',
          page_referrer: referrer,
          landing_page_path: landingPagePath(),
        });
        for (const [event, payload] of queued)
          w.gtag?.('event', event, payload);
      }
      resolve(active);
    };
    script.onerror = () => {
      clearTimeout(timer);
      active = false;
      awaitingTag = false;
      pendingEvents.length = 0;
      resolve(false);
    };
    document.head.append(script);
  });
  return loading;
}
export const track = createTracker(
  (event, payload) => {
    const eventPayload = {
      ...payload,
      landing_page_path: landingPagePath(),
    };
    if (active) (window as GAWindow).gtag?.('event', event, eventPayload);
    else if (pendingEvents.length < 20) pendingEvents.push([event, eventPayload]);
  },
  () => eligible() && consent && (active || awaitingTag),
  () => location.pathname,
);
export function projectParameters(p: Project): EventInput {
  return {
    templateId: p.templateId,
    size: p.size,
    count: p.cards.length,
    paper: p.print.paper,
    perPage: p.print.perPage,
  };
}
export function trackHostStart(p: Project) {
  // Deduplication keys stay local and never enter the event payload.
  track('host_start', projectParameters(p), `host:${p.id}:${p.round.number}`);
}
export function exportErrorCode(error: unknown): string {
  const message = error instanceof Error ? error.message : '';
  if (/font could not load/i.test(message)) return 'font_load';
  if (/cannot display/i.test(message)) return 'unsupported_glyph';
  if (/10 pt|Cannot fit/i.test(message)) return 'text_overflow';
  return 'export_failed';
}
