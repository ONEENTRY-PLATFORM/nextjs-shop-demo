import '@/app/globals.css';

import type { JSX, ReactNode } from 'react';

/**
 * Root layout of the dev-only API dashboard.
 *
 * The route lives outside `app/[lang]`, so it has no root layout above it, and
 * Next.js refuses to build a page without one.
 * @param   {object}      props          - Layout props.
 * @param   {ReactNode}   props.children - Page content.
 * @returns {JSX.Element}                Minimal html/body shell.
 */
export default function ApiTestLayout({
  children,
}: {
  children: ReactNode;
}): JSX.Element {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
