'use client';

import { usePathname } from 'next/navigation';
import type { JSX, ReactNode } from 'react';
import { useCallback, useEffect, useState } from 'react';

import {
  CHOICE_KEY,
  clearMetrics,
  isGpc,
  readStored,
  rememberArrival,
  saveMetrics,
  withMetrics,
} from './metrics';

/** Path of the sign-in callback pages: their address carries a one-time code. */
const AUTH_CALLBACK_PATH = '/auth/callback/';

/** The variant of the script that sends the `event-*` attributes with every page view. */
const SCRIPT_SRC = 'https://visits.oneentry.cloud/js/script.pageview-props.js';
const SCRIPT_ID = 'oneentry-visits';

/** Every OneEntry site also reports to this combined counter. */
const ROLLUP_SITE = 'all.oneentry.cloud';

/** Texts of the banner and of the "Your Privacy Choices" control. */
export type ConsentTexts = {
  text: string;
  gpc: string;
  accept: string;
  reject: string;
  close: string;
  choices: string;
  policy: string;
};

const EN: ConsentTexts = {
  text: 'With your consent, OneEntry counts visits to this page with its own analytics. Rejecting keeps it disabled.',
  gpc: 'Your browser sends the Global Privacy Control signal, so optional analytics stays off on this page.',
  accept: 'Accept',
  reject: 'Reject',
  close: 'Close',
  choices: 'Your Privacy Choices',
  policy: 'Privacy Policy',
};

/**
 * Visit-consent banner and visit counter.
 *
 * The visit counter (OneEntry's own Plausible server) is loaded only after the
 * visitor selects "Accept". With no choice, with "Reject" and with the Global
 * Privacy Control browser signal nothing is loaded, stored or sent.
 *
 * After "Accept" the page also keeps the campaign tags (`utm_*`) and a random
 * visit identifier in `localStorage` for 90 days, sends the identifier to the
 * counter as the `visitor_id` property and adds both to links to other
 * OneEntry sites, so the visitor's path across them can be followed.
 * No e-mail, phone or account id is ever sent to the counter.
 *
 * This repository is a public template: with `onlyOnHost` set, the component
 * renders nothing but its children and does nothing on any other host name
 * (localhost, a clone deployed on another domain).
 *
 * The `data-consent` attributes are relied on by the external check script.
 * @param   {object}       props              - Component props.
 * @param   {string}       props.site         - Site name on the counter server; events with an unknown name are dropped there.
 * @param   {string}       [props.onlyOnHost] - When set, the banner and the counter work on this host name only.
 * @param   {string}       [props.policyUrl]  - Address of the privacy policy.
 * @param   {ConsentTexts} [props.texts]      - Texts of the banner; English by default.
 * @param   {ReactNode}    props.children     - Page content; the "Your Privacy Choices" strip is rendered after it.
 * @returns {JSX.Element}                     Children, the choices strip and the banner.
 */
export default function ConsentAnalytics({
  site,
  onlyOnHost,
  policyUrl = 'https://oneentry.cloud/assets/docs/CONFIDENTIALITY_POLICY_en.pdf',
  texts = EN,
  children,
}: {
  site: string;
  onlyOnHost?: string;
  policyUrl?: string;
  texts?: ConsentTexts;
  children: ReactNode;
}): JSX.Element {
  const pathname = usePathname();
  const [ready, setReady] = useState(false);
  const [gpc, setGpc] = useState(false);
  const [allowed, setAllowed] = useState(false);
  const [visitorId, setVisitorId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  /** The choice lives in the browser, so it is read right after the first render */
  useEffect(() => {
    /**
     * Reads the saved choice and the privacy signal.
     * @returns {void}
     */
    const init = (): void => {
      if (onlyOnHost && window.location.hostname !== onlyOnHost) return;

      rememberArrival();

      const signal = isGpc();
      const choice = readStored(CHOICE_KEY);
      const consent = choice === 'true' && !signal;

      if (consent) setVisitorId(saveMetrics());
      else clearMetrics();

      setGpc(signal);
      setAllowed(consent);
      setOpen(choice === null && !signal);
      setReady(true);
    };
    const timer = window.setTimeout(init, 0);

    return () => window.clearTimeout(timer);
  }, [onlyOnHost]);

  /**
   * The sign-in callback address carries a one-time code, and the counter
   * receives the full page address, so the counter stays off on that page.
   */
  const onAuthCallback = (pathname ?? '').includes(AUTH_CALLBACK_PATH);

  /** The counter script is added to the page only with consent */
  useEffect(() => {
    if (!allowed || onAuthCallback || document.getElementById(SCRIPT_ID))
      return;

    const script = document.createElement('script');

    script.id = SCRIPT_ID;
    script.defer = true;
    script.src = SCRIPT_SRC;
    script.setAttribute('data-domain', site + ',' + ROLLUP_SITE);
    if (visitorId) script.setAttribute('event-visitor_id', visitorId);
    document.head.appendChild(script);
  }, [allowed, visitorId, site, onAuthCallback]);

  /** Links to our other sites get the tags and the identifier at the moment of the click */
  useEffect(() => {
    if (!allowed) return undefined;

    /**
     * Rewrites the address of the clicked link.
     * @param   {MouseEvent} event - Click event.
     * @returns {void}
     */
    const onClick = (event: MouseEvent): void => {
      const link = (event.target as Element | null)?.closest?.(
        'a[href]',
      ) as HTMLAnchorElement | null;

      if (link) link.href = withMetrics(link.href);
    };

    document.addEventListener('click', onClick, true);
    document.addEventListener('auxclick', onClick, true);

    return () => {
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('auxclick', onClick, true);
    };
  }, [allowed]);

  /** Saves the visitor's choice and applies it */
  const choose = useCallback(
    (accept: boolean): void => {
      try {
        window.localStorage.setItem(CHOICE_KEY, String(accept));
      } catch {
        // storage is unavailable: the choice lasts for this page only
      }
      setOpen(false);

      if (accept) {
        setVisitorId(saveMetrics());
        setAllowed(true);

        return;
      }

      clearMetrics();
      // a script that is already running cannot be unloaded: reload without it
      if (allowed) window.location.reload();
    },
    [allowed],
  );

  return (
    <>
      {children}

      {/*
        "Your Privacy Choices" stays reachable after the choice. Below `xs` the
        fixed bottom menu (h-15) covers the end of the page and the footer keeps
        a 15-unit margin for it: the strip moves up into that margin and takes
        the margin over, so it is neither hidden by the menu nor detached from
        the footer.
      */}
      {ready && (
        <div className="max-xs:-mt-15 max-xs:mb-15 bg-black px-4 py-3 text-center text-sm text-white">
          <button
            type="button"
            className="cursor-pointer underline"
            data-consent="choices"
            onClick={() => setOpen(true)}
          >
            {texts.choices}
          </button>
        </div>
      )}

      {/*
        Above everything the app fixes to the viewport (bottom menu, modals and
        the mobile menu are z-50); below `xs` it sits on top of the bottom menu
        instead of covering it.
      */}
      {ready && open && (
        <aside
          role="dialog"
          aria-label={texts.choices}
          data-consent="banner"
          className="max-xs:bottom-15 fixed inset-x-0 bottom-0 z-1000 flex flex-col items-center gap-3 bg-black/95 p-4 text-center text-sm text-white md:flex-row md:justify-center md:text-left"
        >
          <p className="m-0 max-w-3xl">
            {gpc ? texts.gpc : texts.text}{' '}
            <a
              className="underline"
              href={policyUrl}
              target="_blank"
              rel="noopener"
            >
              {texts.policy}
            </a>
          </p>
          <div className="flex shrink-0 gap-2">
            {gpc ? (
              <button
                type="button"
                className="cursor-pointer rounded-full bg-white px-5 py-2 font-bold text-black"
                data-consent="close"
                onClick={() => setOpen(false)}
              >
                {texts.close}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="cursor-pointer rounded-full bg-white px-5 py-2 font-bold text-black"
                  data-consent="accept"
                  onClick={() => choose(true)}
                >
                  {texts.accept}
                </button>
                <button
                  type="button"
                  className="cursor-pointer rounded-full border border-white px-5 py-2 font-bold text-white"
                  data-consent="reject"
                  onClick={() => choose(false)}
                >
                  {texts.reject}
                </button>
              </>
            )}
          </div>
        </aside>
      )}
    </>
  );
}
