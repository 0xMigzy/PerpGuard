import { Suspense } from 'react';
import { TraderFromPath } from './TraderView.tsx';

export const metadata = { title: 'Trader' };

/**
 * ONE PAGE FOR EVERY ACCOUNT. The site is a static export, so this route is
 * built once, as `/traders/_`, and every `/traders/<address, prefix or id>` is
 * rewritten to it (next.config.ts in dev, vercel.json in production). The
 * view reads the real query from the browser's address, never from this
 * build-time placeholder.
 */
export const dynamicParams = false;

export function generateStaticParams() {
  return [{ query: '_' }];
}

export default function TraderPage() {
  // Opts every state of the profile (found, prefix search, not linked) into the terminal design system.
  return (
    <div data-ui="terminal">
      {/* Suspense: the view reads the URL's search params on the client. */}
      <Suspense fallback={null}>
        <TraderFromPath />
      </Suspense>
    </div>
  );
}
