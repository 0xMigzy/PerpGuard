/**
 * The Exchange's AUSD balance over time, REBUILT FROM EVENTS. Pure.
 *
 * Only two things move AUSD across the contract's edge: collateral deposits and
 * withdrawals (indexed), and the protocol treasury's own deposits and
 * withdrawals (scanned off the chain's logs). Their running total since launch
 * is the balance. Measured 6 Oct 2026 at block 110,989,971: 3,838,349.21
 * rebuilt against the contract's 3,838,376.91, 27.70 AUSD apart.
 *
 * Built FORWARD from launch, never backward from the end: walking back from the
 * contract's balance pinned every unindexed movement onto launch day, and at the All
 * window the line started 178.6K below zero.
 */
import type { DailyPoint, ProtocolTreasuryDays, TreasuryScanStatus } from '@perpguard/shared';
import { formatCount, formatMoneyExact } from './format.ts';

export interface BalanceDay {
  readonly dayMs: number;
  /** The rebuilt balance at the day's close. */
  readonly levelAusd: number;
  readonly collateralNetAusd: number;
  readonly treasuryNetAusd: number;
}

/** Daily collateral flows since launch + treasury days -> the running balance, oldest first. */
export function rebuiltBalance(days: readonly Pick<DailyPoint, 'dayMs' | 'netFlowAusd'>[], treasury: ProtocolTreasuryDays): readonly BalanceDay[] {
  const collateral = new Map(days.map((d) => [d.dayMs, d.netFlowAusd]));
  const treasuryBy = new Map(treasury.days.map((d) => [d.dayMs, d.inAusd - d.outAusd]));
  const axis = [...new Set([...collateral.keys(), ...treasuryBy.keys()])].sort((a, b) => a - b);
  let level = 0;
  return axis.map((dayMs) => {
    const c = collateral.get(dayMs) ?? 0;
    const t = treasuryBy.get(dayMs) ?? 0;
    level += c + t;
    return { dayMs, levelAusd: level, collateralNetAusd: c, treasuryNetAusd: t };
  });
}

/**
 * What the page says about the rebuild and the scan, from the export's own
 * reconciliation at ONE block, the index's last. `tone` is 'watch' when
 * something needs a reader's eye: a difference outside the known one, or no
 * check at all.
 */
export interface TreasuryLines {
  /** The one line shown by default. A problem is IN it, never behind "details". */
  readonly short: { readonly tone: 'ok' | 'watch'; readonly text: string };
  readonly reconciliation: { readonly tone: 'ok' | 'watch'; readonly text: string } | undefined;
  readonly scan: { readonly tone: 'ok' | 'watch'; readonly text: string };
}

export function treasuryLines(scan: TreasuryScanStatus): TreasuryLines {
  const r = scan.reconciliation;
  const reconciliation =
    r === undefined
      ? undefined
      : r.withinExpected
        ? {
            tone: 'ok' as const,
            text: `Rebuilt from events, matches the contract at block ${formatCount(r.atBlock)}: ${formatMoneyExact(r.rebuiltAusd)} rebuilt, ${formatMoneyExact(r.contractAusd)} held, ${formatMoneyExact(r.gapAusd)} apart, the known difference since 6 Oct 2026 that no event explains.`,
          }
        : {
            tone: 'watch' as const,
            text: `Rebuilt and contract differ by ${formatMoneyExact(r.gapAusd)} at block ${formatCount(r.atBlock)}, outside the known ${formatMoneyExact(r.expectedGapAusd)} ± ${formatMoneyExact(r.toleranceAusd, 0)}: a movement the rebuild does not explain. ${formatMoneyExact(r.rebuiltAusd)} rebuilt, ${formatMoneyExact(r.contractAusd)} held.`,
          };
  const scanned = scan.throughBlock !== undefined;
  const text = scanned ? `Treasury events scanned through block ${formatCount(scan.throughBlock!)}.` : 'Treasury events were not scanned for this export.';
  const short =
    r === undefined
      ? { tone: 'watch' as const, text: 'Rebuilt from events; not checked against the contract' }
      : r.withinExpected
        ? { tone: 'ok' as const, text: `Matches the contract to within ${formatMoneyExact(Math.abs(r.gapAusd))} at block ${formatCount(r.atBlock)}` }
        : { tone: 'watch' as const, text: `Off the contract by ${formatMoneyExact(r.gapAusd)}, beyond the known ${formatMoneyExact(r.expectedGapAusd)} ± ${formatMoneyExact(r.toleranceAusd, 0)}` };
  return { short, reconciliation, scan: { tone: scanned ? 'ok' : 'watch', text } };
}

/**
 * The balance at the START of a rolling window, from the contract's balance
 * read at export: that, less the window's collateral flow, less the treasury
 * movements inside it.
 * The treasury part is why this exists: the old tile left it out.
 */
export function balanceBefore(contractAusd: number, windowCollateralNetAusd: number, movements: ProtocolTreasuryDays['movements'], sinceMs: number | undefined): number {
  const treasury = movements.filter((m) => sinceMs === undefined || m.atMs >= sinceMs).reduce((s, m) => s + m.ausd, 0);
  return contractAusd - windowCollateralNetAusd - treasury;
}
