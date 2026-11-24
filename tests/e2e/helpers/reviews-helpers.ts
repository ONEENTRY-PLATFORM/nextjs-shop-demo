import type { Locator, Page } from '@playwright/test';
import { expect } from '@playwright/test';

import { ROUTES } from '../settings';
import { discoverProductId, rendersNotFoundUI } from './fixture-helpers';
import { waitForPageLoad } from './navigation-helpers';

/**
 * Helper functions for the product reviews / comments flow.
 *
 * Reviews have NO data-testid hooks, so these helpers anchor on the stable,
 * hardcoded English strings the components render ("Leave review", "Leave
 * answer", "View all reviews") and on structural selectors verified against the
 * source (the chevron `svg[width="26"]` inside RatingButton, the hidden
 * `#rating` input inside StarRating, `input[name="comment_text"]` in CommentForm).
 *
 * ⚠️ The whole reviews block — the "Leave review" button (RatingBlock) and the
 * reviews list — is wrapped in a GSAP `ReviewAnimations` wrapper that starts
 * COLLAPSED (`autoAlpha:0`, `height:0`). Only the RatingButton toggle is visible
 * on load; everything else is `visibility:hidden` until the toggle is clicked.
 * So every interaction must expand the section first via {@link expandReviewsList}.
 */
export const REVIEWS = {
  /** Shared drawer host that all forms (incl. ReviewForm/ReviewModal) render into. */
  drawer: '#modalBody',
  /** RatingBlock "Leave review" trigger (hardcoded EN text) that opens the drawer. */
  leaveReviewText: 'Leave review',
  /** RatingButton chevron — clicking its button expands the reviews list. */
  toggleChevron: 'svg[width="26"][height="14"]',
  /** AnswerButton toggle present once per review card. */
  answerText: 'Leave answer',
  /** ViewAllButton, shown only when a product has more than 2 parent reviews. */
  viewAllText: 'View all reviews',
} as const;

/**
 * Locator for the RatingButton toggle (the only reviews control visible on load).
 * @param   {Page}    page - Playwright page object
 * @returns {Locator}      Locator for the collapsible toggle button
 */
export function getReviewsToggle(page: Page): Locator {
  return page.locator(`button:has(${REVIEWS.toggleChevron})`).first();
}

/**
 * The "Leave review" trigger (RatingBlock). While collapsed it is present but
 * `visibility:hidden`; it becomes visible once the section is expanded.
 *
 * The ReviewForm submit button shares the label, but lives in the drawer
 * (portaled to end of `<body>`), so `.first()` is the page trigger by DOM order.
 * @param   {Page}    page - Playwright page object
 * @returns {Locator}      Locator for the trigger button
 */
export function getLeaveReviewTrigger(page: Page): Locator {
  return page.getByRole('button', { name: REVIEWS.leaveReviewText }).first();
}

/**
 * Navigate to a product page and confirm the reviews section rendered.
 *
 * The product route returns HTTP 200 even for a missing/unpublished product
 * (it renders the 404 UI), so a spec must verify the reviews UI is actually
 * present rather than trust the status code. The RatingButton toggle is the
 * only reviews control on the page before expansion, so it is the signal.
 *
 * With no explicit `productId` the navigation is resilient: it uses the fast
 * hardcoded fixture (`ROUTES.product`) when that renders a real product — the
 * normal case, behaviour unchanged — and only falls back to a live product
 * discovered from the catalog when the fixture renders the 404 UI, so a
 * removed/renamed fixture no longer mass-skips the suite.
 * @param   {Page}             page        - Playwright page object
 * @param   {string}           [productId] - Product id path segment (default: the resilient fixture)
 * @returns {Promise<boolean>}             True when the reviews toggle is on the page
 */
export async function goToProductReviews(
  page: Page,
  productId?: string,
): Promise<boolean> {
  const waitForToggle = (): Promise<boolean> =>
    getReviewsToggle(page)
      .waitFor({ state: 'visible', timeout: 25000 })
      .then(() => true)
      .catch(() => false);

  await page.goto(productId ? `/en/shop/product/${productId}` : ROUTES.product);
  await waitForPageLoad(page);

  // Happy path — unchanged: the fixture (or explicit) product renders and its
  // reviews toggle appears. Nothing below runs while ROUTES.product is valid.
  if (await waitForToggle()) {
    return true;
  }

  // Fallback (default fixture only): the toggle never rendered. If the page is
  // the shared 404 UI, the fixture product was removed/unpublished — discover a
  // live product from the catalog and retry once instead of mass-skipping.
  if (!productId && (await rendersNotFoundUI(page))) {
    const discovered = await discoverProductId(page);
    if (discovered) {
      await page.goto(`/en/shop/product/${discovered}`);
      await waitForPageLoad(page);
      return waitForToggle();
    }
  }

  return false;
}

/**
 * Expand the collapsible reviews section so its content (the "Leave review"
 * button, review cards, empty state) becomes visible. Idempotent: it no-ops when
 * the section is already expanded, so it never accidentally collapses it.
 * @param   {Page}          page - Playwright page object
 * @returns {Promise<void>}      Resolves once "Leave review" is visible
 */
export async function expandReviewsList(page: Page): Promise<void> {
  const leave = getLeaveReviewTrigger(page);
  const expandedChevron = page.locator(`${REVIEWS.toggleChevron}.rotate-180`);
  /**
   * "Already expanded" is read from the chevron, NOT from "Leave review" being
   * visible. The server HTML paints the section open, and GSAP collapses it only
   * after hydration — so on a fast-painting, slow-hydrating production build the
   * button IS visible for a moment right after load. Trusting that skipped the
   * expand, the next click hit a not-yet-hydrated button, and then GSAP hid it:
   * every later click timed out. The chevron's `rotate-180` is React state, so it
   * only appears once the section is really open and interactive.
   */
  if ((await expandedChevron.count()) > 0 && (await leave.isVisible())) {
    return; // already expanded
  }
  const toggle = getReviewsToggle(page);
  await toggle.scrollIntoViewIfNeeded();
  // RatingButton toggles state (setState(!state)). The "Leave review" button is
  // ALWAYS in the DOM — ReviewAnimations only fades/collapses it via GSAP — so
  // its visibility stays false DURING the ~0.75s expand animation even though the
  // section is already expanding. Gating the retry-click on that visibility
  // re-COLLAPSES a slowly-expanding section (the root cause of the intermittent
  // timeouts). Gate on the toggle's own expanded state instead: the chevron gains
  // `rotate-180` the moment `state` flips true, so we click only while still
  // collapsed, then simply wait the animation out.
  await expect(async () => {
    if ((await expandedChevron.count()) === 0) {
      // Short per-attempt budget, failures swallowed: the section is animating, Playwright's
      // actionability wait holds for the element to stop moving, and a bare `click()` can sit
      // there past the test timeout — which leaves `toPass` no second attempt at all.
      await toggle.click({ timeout: 4000 }).catch(() => {});
    }
    // The chevron, not "Leave review", proves the click landed: a click before
    // hydration is dropped, yet the server-painted button still looks visible
    // until GSAP collapses it — so retry until React has flipped the state.
    await expect(expandedChevron).toHaveCount(1, { timeout: 2000 });
    await expect(leave).toBeVisible({ timeout: 4000 });
  }).toPass({ timeout: 20000 });
  // Let the expand height/translate animation settle so a follow-up click on a
  // freshly-revealed control doesn't race a still-moving element.
  await page.waitForTimeout(600);
}

/**
 * Expand the section and open the review form drawer via "Leave review".
 * @param   {Page}          page - Playwright page object
 * @returns {Promise<void>}      Resolves when the drawer is visible
 */
export async function openReviewForm(page: Page): Promise<void> {
  await expandReviewsList(page);
  const trigger = getLeaveReviewTrigger(page);
  // Best-effort pre-scroll: while the freshly-expanded section is still settling
  // its GSAP height/translate, scrollIntoViewIfNeeded can wait for stability and
  // time out under load. The trigger click inside the toPass loop below
  // auto-scrolls anyway, so a failed pre-scroll must not fail the whole flow.
  await trigger.scrollIntoViewIfNeeded().catch(() => {});
  const drawer = page.locator(REVIEWS.drawer);
  // "Leave review" toggles the drawer via setOpen(!open). The drawer host
  // (#modalBody) is REMOVED from the DOM while closed and only mounts once
  // open===true — but it then animates from visibility:hidden→visible over ~0.5s
  // (GSAP autoAlpha). So `isVisible()` is false DURING the open animation even
  // though `open` is already true; gating the retry-click on visibility
  // re-toggles a slowly-opening drawer CLOSED — the root cause of the
  // intermittent openReviewForm timeouts. Gate on DOM PRESENCE instead: click
  // only while the host is absent (open===false); once it mounts, stop clicking
  // and just wait for the open animation to finish.
  await expect(async () => {
    if ((await drawer.count()) === 0) {
      // Short per-attempt budget, and failures swallowed, so the loop below is the thing that
      // retries. The reviews section is still settling its GSAP height when the first click
      // lands, and Playwright's actionability wait holds for the element to stop moving — a
      // bare `click()` sat there for the whole test timeout, so `toPass` never got a second
      // attempt and the spec failed with the element plainly visible on the screenshot.
      await trigger.click({ timeout: 4000 }).catch(() => {});
    }
    await expect(drawer).toBeVisible({ timeout: 6000 });
    // 40s, not 25: one attempt now costs up to 10 (a 4s click plus a 6s wait for the drawer),
    // so the old budget bought two tries — and the first is the one most likely to land while
    // the section is still animating.
  }).toPass({ timeout: 40000 });
}

/**
 * Locator for the per-review "Leave answer" toggles — a reliable one-per-card
 * proxy for the number of top-level review cards currently displayed.
 * @param   {Page}    page - Playwright page object
 * @returns {Locator}      Locator matching every "Leave answer" button
 */
export function getReviewAnswerButtons(page: Page): Locator {
  return page.getByRole('button', { name: REVIEWS.answerText });
}
