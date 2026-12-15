/**
 * The few chain reads the export makes, over plain JSON-RPC: a block's
 * timestamp (where the data ends) and an ERC-20 balance at a block (the
 * exchange-balance reconciliation). Monad keeps running after Perpl stops,
 * so these work for as long as the public RPC does.
 */
const BALANCE_OF_SELECTOR = '0x70a08231';

async function rpc<T>(rpcUrl: string, method: string, params: readonly unknown[]): Promise<T> {
  const response = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`${method}: HTTP ${response.status} from ${new URL(rpcUrl).host}`);
  const body = (await response.json()) as { result?: T; error?: { message?: string } };
  if (body.result === undefined || body.result === null) throw new Error(`${method}: ${body.error?.message ?? 'no result'} from ${new URL(rpcUrl).host}`);
  return body.result;
}

export async function blockTimestampMs(rpcUrl: string, block: number): Promise<number> {
  const result = await rpc<{ timestamp: string }>(rpcUrl, 'eth_getBlockByNumber', [`0x${block.toString(16)}`, false]);
  return Number(BigInt(result.timestamp)) * 1000;
}

/** `holder`'s balance of `token` at `block`. The RPC keeps state a few days back at most, so `block` must be recent. */
export async function balanceOfAt(rpcUrl: string, token: string, holder: string, block: number): Promise<bigint> {
  const data = `${BALANCE_OF_SELECTOR}${holder.slice(2).toLowerCase().padStart(64, '0')}`;
  return BigInt(await rpc<string>(rpcUrl, 'eth_call', [{ to: token, data }, `0x${block.toString(16)}`]));
}
