import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadNetworkConfig } from '../config.ts';
import { VenueRequestError } from '../errors.ts';
import { ContextSchema } from './perpl-context.ts';
import { fetchPerplContext } from './perpl.ts';

function loadFixture(name: string): unknown {
  const path = fileURLToPath(new URL(`../../../../fixtures/${name}`, import.meta.url));
  return JSON.parse(readFileSync(path, 'utf8'));
}

const mainnetContext = loadFixture('context-mainnet.json');
const testnetContext = loadFixture('context-testnet.json');

const mainnet = loadNetworkConfig('mainnet', {});

/** A fetch that serves a captured context body. */
function stubFetch(body: unknown, init: { status?: number } = {}): typeof fetch {
  return (async () =>
    new Response(JSON.stringify(body), {
      status: init.status ?? 200,
      headers: { 'content-type': 'application/json' },
    })) as unknown as typeof fetch;
}

describe('ContextSchema', () => {
  it('parses both captured live responses', () => {
    assert.equal(ContextSchema.parse(mainnetContext).markets.length, 9);
    assert.equal(ContextSchema.parse(testnetContext).markets.length, 7);
  });

  it('rejects a market whose scaling is the wrong type', () => {
    const broken = structuredClone(mainnetContext) as {
      markets: Array<{ config: { price_decimals: unknown } }>;
    };
    broken.markets[0]!.config.price_decimals = '1';
    const result = ContextSchema.safeParse(broken);
    assert.equal(result.success, false);
  });

  it('tolerates unknown fields being added upstream', () => {
    const extended = structuredClone(mainnetContext) as Record<string, unknown>;
    extended['some_new_section'] = { anything: true };
    assert.equal(ContextSchema.safeParse(extended).success, true);
  });
});

describe('fetchPerplContext', () => {
  it('returns every market from the context', async () => {
    const context = await fetchPerplContext(mainnet, { fetchImpl: stubFetch(mainnetContext) });
    assert.deepEqual(
      context.markets.map((m) => m.size_units).sort(),
      ['BTC', 'ETH', 'HYPE', 'LIT', 'MON', 'PUMP', 'SOL', 'VVV', 'ZEC'],
    );
  });

  it('requests the documented path', async () => {
    const seen: string[] = [];
    await fetchPerplContext(mainnet, {
      fetchImpl: (async (url: string) => {
        seen.push(String(url));
        return new Response(JSON.stringify(mainnetContext), {
          headers: { 'content-type': 'application/json' },
        });
      }) as unknown as typeof fetch,
    });
    assert.deepEqual(seen, ['https://app.perpl.xyz/api/v1/pub/context']);
  });

  it('refuses a context from the wrong chain', async () => {
    // Guards against an env override pointing a network at the other chain.
    await assert.rejects(
      fetchPerplContext(mainnet, { fetchImpl: stubFetch(testnetContext) }),
      (error: unknown) => {
        assert.ok(error instanceof VenueRequestError);
        assert.match(error.message, /expected chain 143 for mainnet, context reports 10143/);
        return true;
      },
    );
  });

  it('surfaces a non-2xx with its status', async () => {
    await assert.rejects(
      fetchPerplContext(mainnet, {
        fetchImpl: (async () => new Response('upstream down', { status: 503 })) as unknown as typeof fetch,
      }),
      (error: unknown) => {
        assert.ok(error instanceof VenueRequestError);
        assert.equal(error.status, 503);
        return true;
      },
    );
  });

  it('rejects a malformed context rather than yielding NaN scaling', async () => {
    await assert.rejects(
      fetchPerplContext(mainnet, { fetchImpl: stubFetch({ chain: { chain_id: 143 } }) }),
      VenueRequestError,
    );
  });
});
