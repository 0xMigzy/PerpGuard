import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';

/**
 * A STATIC SITE. `next build` exports every page to `out/`; the pages fetch
 * the archive's JSON from `/data/` in the browser and nothing runs on a server.
 *
 * ONE PAGE SERVES EVERY ACCOUNT: `/traders/[query]` is exported once, as
 * `/traders/_`, and every `/traders/<address, prefix or id>` is rewritten to it.
 * In production the host does that (vercel.json); under `next dev`, which has
 * no export, the rewrite below does. Rewrites cannot be part of an export, so
 * it exists only in the development phase.
 */
export default function config(phase: string): NextConfig {
  const dev = phase === PHASE_DEVELOPMENT_SERVER;
  return {
    reactStrictMode: true,
    ...(dev ? {} : { output: 'export' as const }),
    // Types and pure helpers only: the web app reads the analytics types and a
    // few pure functions from shared, but the bundler still has to compile them.
    transpilePackages: ['@perpguard/shared'],
    ...(dev
      ? {
          async rewrites() {
            return [{ source: '/traders/:query', destination: '/traders/_' }];
          },
        }
      : {}),
  };
}
