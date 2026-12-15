/**
 * Perpl's public market context, read-only.
 *
 * `GET /v1/pub/context` is the source of truth for market ids, scaling and
 * margin requirements, none of which may be hard-coded: they differ between
 * networks. Nothing here signs, sends or subscribes.
 */
import { z } from 'zod';
import type { NetworkConfig } from '../config.ts';
import { VenueRequestError } from '../errors.ts';
import { ContextSchema, type PerplContext } from './perpl-context.ts';

const VENUE_ID = 'perpl' as const;

const TIMEOUT_MS = 10_000;

export interface FetchPerplContextOptions {
  /** Injectable for tests. */
  readonly fetchImpl?: typeof fetch;
}

/**
 * Fetch and validate the context for `network`. A response that does not match
 * the expected shape, or that reports another chain than the network's, is
 * refused rather than yielding wrong scaling.
 */
export async function fetchPerplContext(
  network: NetworkConfig,
  options: FetchPerplContextOptions = {},
): Promise<PerplContext> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const url = `${network.restBaseUrl}/v1/pub/context`;

  let response: Response;
  try {
    response = await fetchImpl(url, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (cause) {
    throw new VenueRequestError(VENUE_ID, url, `request to ${url} failed`, { cause });
  }

  if (!response.ok) {
    const body = (await response.text().catch(() => '')).slice(0, 200);
    const detail = body === '' ? '' : `: ${body}`;
    throw new VenueRequestError(
      VENUE_ID,
      url,
      `context returned ${response.status} ${response.statusText}${detail}`,
      { status: response.status },
    );
  }

  let json: unknown;
  try {
    json = await response.json();
  } catch (cause) {
    throw new VenueRequestError(VENUE_ID, url, 'context response was not valid JSON', { cause });
  }

  const parsed = ContextSchema.safeParse(json);
  if (!parsed.success) {
    throw new VenueRequestError(
      VENUE_ID,
      url,
      `context did not match the expected shape: ${z.prettifyError(parsed.error)}`,
    );
  }

  const context = parsed.data;
  if (context.chain.chain_id !== network.chainId) {
    throw new VenueRequestError(
      VENUE_ID,
      url,
      `expected chain ${network.chainId} for ${network.name}, context reports ${context.chain.chain_id}`,
    );
  }
  return context;
}
