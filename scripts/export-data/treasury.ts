/**
 * The protocol treasury's AUSD in and out of the Exchange, from the chain-log
 * scan `pnpm protocol:flows` keeps in `fixtures/protocol-flows-mainnet.json`.
 * Only ProtocolBalanceDeposit and ProtocolBalanceWithdraw cross the contract's
 * edge; every other treasury event moves money inside it. With the indexed
 * deposits and withdrawals they rebuild the exchange's balance from launch.
 */
import type { ProtocolTreasuryDays, TreasuryReconciliation, TreasuryScanStatus } from '@perpguard/shared';

export interface TreasuryMovement {
  readonly block: number;
  readonly atMs: number;
  readonly direction: 'in' | 'out';
  readonly amountCNS: bigint;
}

/** The scan file's shape, as `apps/indexer/src/scripts/protocol-flows.ts` writes it. */
export interface ScanFile {
  readonly scannedThroughBlock: number;
  readonly logs: readonly { readonly event: string; readonly block: number; readonly timestampMs: number; readonly args: Readonly<Record<string, string | boolean>> }[];
}

export function movementsFromScanFile(scan: ScanFile): TreasuryMovement[] {
  return scan.logs
    .filter((l) => l.event === 'ProtocolBalanceDeposit' || l.event === 'ProtocolBalanceWithdraw')
    .map((l) => ({
      block: l.block,
      atMs: l.timestampMs,
      direction: l.event === 'ProtocolBalanceDeposit' ? ('in' as const) : ('out' as const),
      amountCNS: BigInt(String(l.args['amountCNS'])),
    }))
    .sort((a, b) => a.atMs - b.atMs);
}

const DAY_MS = 86_400_000;

export function treasuryDaysOf(movements: readonly TreasuryMovement[], scan: TreasuryScanStatus, collateralDecimals: number): ProtocolTreasuryDays {
  const scale = 10 ** collateralDecimals;
  const byDay = new Map<number, { inCns: bigint; outCns: bigint }>();
  for (const m of movements) {
    const dayMs = Math.floor(m.atMs / DAY_MS) * DAY_MS;
    const d = byDay.get(dayMs) ?? { inCns: 0n, outCns: 0n };
    if (m.direction === 'in') d.inCns += m.amountCNS;
    else d.outCns += m.amountCNS;
    byDay.set(dayMs, d);
  }
  const sorted = [...movements].sort((a, b) => a.atMs - b.atMs);
  return {
    throughBlock: scan.throughBlock ?? 0,
    days: [...byDay.entries()]
      .sort(([a], [b]) => a - b)
      .map(([dayMs, d]) => ({ dayMs, inAusd: Number(d.inCns) / scale, outAusd: Number(d.outCns) / scale })),
    movements: sorted.map((m) => ({ atMs: m.atMs, ausd: (m.direction === 'in' ? 1 : -1) * (Number(m.amountCNS) / scale) })),
    lastEventAtMs: sorted.at(-1)?.atMs,
    scan,
  };
}

/** The difference measured since 6 Oct 2026 and never explained by any event: 27.700465 AUSD. */
export const EXPECTED_UNEXPLAINED_GAP_CNS = 27_700_465n;
export const GAP_TOLERANCE_CNS = 1_000_000n;

/**
 * Rebuilt against the contract at ONE block: the indexed collateral up to it
 * plus the treasury's net movements up to it, against the contract's balance
 * at that same block. Undefined when the scan has not reached the block: a
 * movement in the gap would read as a difference.
 */
export function reconcileTreasury(input: {
  readonly atBlock: number;
  readonly depositedCNS: bigint;
  readonly withdrawnCNS: bigint;
  readonly contractCNS: bigint;
  readonly movements: readonly TreasuryMovement[];
  readonly scannedThroughBlock: number;
  readonly collateralDecimals: number;
  readonly checkedAtMs: number;
}): TreasuryReconciliation | undefined {
  if (input.atBlock > input.scannedThroughBlock) return undefined;
  let treasury = 0n;
  for (const m of input.movements) if (m.block <= input.atBlock) treasury += m.direction === 'in' ? m.amountCNS : -m.amountCNS;
  const rebuilt = input.depositedCNS - input.withdrawnCNS + treasury;
  const gap = input.contractCNS - rebuilt;
  const off = gap - EXPECTED_UNEXPLAINED_GAP_CNS;
  const ausd = (cns: bigint) => Number(cns) / 10 ** input.collateralDecimals;
  return {
    atBlock: input.atBlock,
    checkedAtMs: input.checkedAtMs,
    rebuiltAusd: ausd(rebuilt),
    contractAusd: ausd(input.contractCNS),
    gapAusd: ausd(gap),
    expectedGapAusd: ausd(EXPECTED_UNEXPLAINED_GAP_CNS),
    toleranceAusd: ausd(GAP_TOLERANCE_CNS),
    withinExpected: (off < 0n ? -off : off) <= GAP_TOLERANCE_CNS,
  };
}
