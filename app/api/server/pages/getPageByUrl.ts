import { unstable_cache } from 'next/cache';
import type { IError, IPagesEntity } from 'oneentry/types';
import { cache } from 'react';

import { getApi, isError } from '@/app/api/api/api';
import { toLangCode } from '@/app/types/enum';

/** Total attempts (first try plus retries) for one page read. */
const PAGE_FETCH_ATTEMPTS = 3;

/** Base backoff between page read attempts; multiplied by the attempt number. */
const PAGE_RETRY_DELAY_MS = 250;

/**
 * Cross-request Data Cache layer: stores the page in the Next.js Data Cache
 * with a TTL and tags so repeat requests skip the OneEntry round-trip.
 *
 * A transient CMS failure (the platform intermittently answers `200` with an
 * HTML page instead of JSON under the prerender burst, CMS-957) is retried
 * before it is returned: the home page calls `notFound()` on any error, and
 * one such answer during `next build` baked `/en` and `/fr` as 404 until the
 * first ISR revalidation.
 * @param   {string}          url  - Page URL.
 * @param   {string}          lang - Current language shortcode.
 * @returns {Promise<object>}      Envelope with PageEntity object.
 */
const fetchPageByUrl = unstable_cache(
  async (
    url: string,
    lang: string,
  ): Promise<{
    isError: boolean;
    error?: IError;
    page?: IPagesEntity;
  }> => {
    const langCode = toLangCode(lang);

    let lastError: IError | undefined;
    for (let attempt = 0; attempt < PAGE_FETCH_ATTEMPTS; attempt++) {
      const data = await getApi().Pages.getPageByUrl(url, langCode);

      if (!isError(data)) {
        return { isError: false, page: data };
      }

      /** 404/403 are facts about the page, not a CMS hiccup — no retry. */
      if (data.statusCode === 404 || data.statusCode === 403) {
        return { isError: true, error: data };
      }

      lastError = data;
      if (attempt < PAGE_FETCH_ATTEMPTS - 1) {
        await new Promise((resolve) =>
          setTimeout(resolve, PAGE_RETRY_DELAY_MS * (attempt + 1)),
        );
      }
    }

    return lastError ? { isError: true, error: lastError } : { isError: true };
  },
  ['oneentry-getPageByUrl'],
  { revalidate: 60, tags: ['oneentry', 'oneentry-pages'] },
);

/**
 * Get page object with information about forms, blocks, menus, linked to the page by URL.
 * React cache() deduplicates within a single render; the inner unstable_cache
 * layer deduplicates between requests (performance rule).
 * @async
 * @param   {string}          url  - Page URL.
 * @param   {string}          lang - Current language shortcode.
 * @returns {Promise<object>}      Returns PageEntity object
 * @see {@link https://oneentry.cloud/instructions/npm OneEntry SDK docs}
 * @see {@link https://doc.oneentry.cloud/docs/pages OneEntry CMS docs}
 */
export const getPageByUrl = cache(
  async (
    url: string,
    lang: string,
  ): Promise<{
    isError: boolean;
    error?: IError;
    page?: IPagesEntity;
  }> => fetchPageByUrl(url, lang),
);
