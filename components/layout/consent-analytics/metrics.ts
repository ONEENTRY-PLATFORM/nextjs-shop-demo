/**
 * Storage helpers of the visit-consent banner.
 *
 * The key names and the value formats are shared with oneentry.cloud and the
 * Account Portal, which read the same `localStorage` entries on their own
 * origins and receive them through link parameters: do not rename them.
 *
 * Nothing here is called before the visitor's consent except
 * `rememberArrival` (keeps the arrival tags in memory only) and
 * `clearMetrics`.
 */

/** Visitor's choice: `'true'` (accepted) or `'false'` (rejected). */
export const CHOICE_KEY = 'cookies';

/** Random visit identifier (UUID). Never an e-mail, a phone or an account id. */
export const VISITOR_KEY = 'visitor_id';

/** Timestamp (ms) of the moment the tags and the identifier were stored. */
export const SAVED_AT_KEY = 'metrics_saved_at';

/** Campaign tags that are kept and passed on to our other sites. */
export const UTM_KEYS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
  'utm_creative',
  'utm_country',
];

/** The tags and the identifier are kept for 90 days. */
const MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;

/** Longest tag value that is stored or passed on. */
const MAX_LENGTH = 200;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Our own sites: links to them carry the campaign tags and the visit identifier. */
const OWN_HOSTS = /(^|\.)(oneentry\.cloud|1entry\.cloud|1entry\.app)$/;

/**
 * Tags and identifier from the address the visitor arrived with. Kept in
 * memory only until the visitor selects "Accept".
 */
let arrived: Record<string, string> | null = null;

/**
 * Tells whether the browser sends the Global Privacy Control signal.
 * @returns {boolean} `true` when the signal is on.
 */
export const isGpc = (): boolean =>
  (navigator as Navigator & { globalPrivacyControl?: boolean })
    .globalPrivacyControl === true;

/**
 * Reads a `localStorage` entry without throwing when storage is unavailable.
 * @param   {string}        key - Entry name.
 * @returns {string | null}     Stored value or `null`.
 */
export const readStored = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

/**
 * Remembers (in memory only) the campaign tags and the visit identifier of the
 * address the visitor arrived with, and removes `visitor_id` from the address
 * bar right away: the identifier must not stay in the page address.
 * @returns {void}
 */
export const rememberArrival = (): void => {
  if (arrived) return;

  const params = new URLSearchParams(window.location.search);
  const found: Record<string, string> = {};

  [...UTM_KEYS, VISITOR_KEY].forEach((key) => {
    const value = (params.get(key) || '').slice(0, MAX_LENGTH);

    if (value) found[key] = value;
  });
  arrived = found;

  if (params.has(VISITOR_KEY)) {
    const url = new URL(window.location.href);

    url.searchParams.delete(VISITOR_KEY);
    window.history.replaceState(
      window.history.state,
      '',
      url.pathname + url.search + url.hash,
    );
  }
};

/**
 * Removes the stored campaign tags, the visit identifier and their timestamp.
 * @returns {void}
 */
export const clearMetrics = (): void => {
  try {
    [...UTM_KEYS, VISITOR_KEY, SAVED_AT_KEY].forEach((key) =>
      window.localStorage.removeItem(key),
    );
  } catch {
    // storage is unavailable: nothing to clear
  }
};

/**
 * Creates a random (version 4) UUID. `crypto.randomUUID` exists in secure
 * contexts only, so a page opened over plain http builds the same value from
 * `crypto.getRandomValues`.
 * @returns {string} Random UUID.
 */
const newUuid = (): string => {
  if (typeof window.crypto.randomUUID === 'function') {
    return window.crypto.randomUUID();
  }

  const bytes = window.crypto.getRandomValues(new Uint8Array(16));
  const hex = Array.from(bytes, (byte, index) => {
    // version (4) and variant bits of a random UUID
    let value = byte;

    if (index === 6) value = (byte & 0x0f) | 0x40;
    if (index === 8) value = (byte & 0x3f) | 0x80;

    return value.toString(16).padStart(2, '0');
  });

  return [
    hex.slice(0, 4),
    hex.slice(4, 6),
    hex.slice(6, 8),
    hex.slice(8, 10),
    hex.slice(10, 16),
  ]
    .map((part) => part.join(''))
    .join('-');
};

/**
 * Stores the campaign tags and the visit identifier for 90 days.
 * Must be called only with the visitor's consent.
 * @returns {string | null} The visit identifier, or `null` when storage is unavailable.
 */
export const saveMetrics = (): string | null => {
  try {
    const storage = window.localStorage;
    const savedAt = Number(storage.getItem(SAVED_AT_KEY));

    if (savedAt && Date.now() - savedAt > MAX_AGE_MS) clearMetrics();

    // first tags win: two campaigns are never mixed
    if (!UTM_KEYS.some((key) => storage.getItem(key))) {
      UTM_KEYS.forEach((key) => {
        const value = arrived?.[key];

        if (value) storage.setItem(key, value);
      });
    }

    if (!UUID_RE.test(storage.getItem(VISITOR_KEY) || '')) {
      const fromUrl = arrived?.[VISITOR_KEY] || '';

      storage.setItem(VISITOR_KEY, UUID_RE.test(fromUrl) ? fromUrl : newUuid());
    }

    if (!Number(storage.getItem(SAVED_AT_KEY))) {
      storage.setItem(SAVED_AT_KEY, String(Date.now()));
    }

    return storage.getItem(VISITOR_KEY);
  } catch {
    return null;
  }
};

/**
 * Adds the stored campaign tags and the visit identifier to a link to one of
 * our other sites. Links to the current host and to foreign hosts are returned
 * unchanged.
 * @param   {string} href - Link address.
 * @returns {string}      Address with the tags, or the original one.
 */
export const withMetrics = (href: string): string => {
  try {
    const url = new URL(href, window.location.href);

    if (
      !OWN_HOSTS.test(url.hostname) ||
      url.hostname === window.location.hostname
    ) {
      return href;
    }

    UTM_KEYS.forEach((key) => {
      const value = (readStored(key) || '').slice(0, MAX_LENGTH);

      if (value) url.searchParams.set(key, value);
    });

    const visitorId = readStored(VISITOR_KEY) || '';

    if (UUID_RE.test(visitorId)) url.searchParams.set(VISITOR_KEY, visitorId);

    return url.toString();
  } catch {
    return href;
  }
};
