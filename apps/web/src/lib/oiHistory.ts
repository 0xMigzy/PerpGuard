/**
 * Open interest as a LEVEL over time, one side, in AUSD. Pure.
 *
 * The index starts at the Exchange's deployment block, so a market's cumulative
 * OI delta at a day's close IS its open interest then: measured equal to the
 * venue's own level on every market (6 Oct 2026; BTC 8.14921 vs 8.14836 lots,
 * the gap being the ~145 blocks the index trailed the chain by). Each day is
 * lots × that day's closing mark, summed over markets.
 *
 * ANCHORED, NOT SHIFTED: the series ends in a point that IS the level at the
 * last indexed block (open lots × each contract's last mark). History is never
 * moved to meet it.
 */
import type { MarketDailySeries, MarketOpenInterest } from '@perpguard/shared';

export interface OiDay {
  readonly dayMs: number;
  readonly totalAusd: number;
  /** Per market id, AUSD. Markets with no open interest that day are omitted. */
  readonly byMarket: Readonly<Record<number, number>>;
  /** Markets holding lots that day with no mark yet to price them: left out of the total, and counted. */
  readonly unpriced: number;
}

export interface OiHistory {
  readonly days: readonly OiDay[];
  /** The level at the last indexed block: the anchor the series ends on. Undefined without a reading. */
  readonly end: { readonly atMs: number; readonly totalAusd: number } | undefined;
}

export function oiHistory(series: readonly MarketDailySeries[], latest: readonly MarketOpenInterest[] | undefined): OiHistory {
  const byDay = new Map<number, { total: number; byMarket: Record<number, number>; unpriced: number }>();
  for (const s of series) {
    let mark: number | undefined;
    for (const p of s.points) {
      if (p.markClose !== undefined) mark = p.markClose;
      const day = byDay.get(p.dayMs) ?? { total: 0, byMarket: {}, unpriced: 0 };
      byDay.set(p.dayMs, day);
      if (p.openInterestDeltaLots === 0) continue;
      if (mark === undefined) {
        day.unpriced += 1;
        continue;
      }
      const ausd = p.openInterestDeltaLots * mark;
      day.byMarket[s.market.marketId] = ausd;
      day.total += ausd;
    }
  }
  const days = [...byDay.entries()].sort(([a], [b]) => a - b).map(([dayMs, d]) => ({ dayMs, totalAusd: d.total, byMarket: d.byMarket, unpriced: d.unpriced }));

  const end =
    latest === undefined || latest.length === 0
      ? undefined
      : { atMs: Math.min(...latest.map((v) => v.atMs)), totalAusd: latest.reduce((sum, v) => sum + v.openInterestNotional, 0) };
  return { days, end };
}
