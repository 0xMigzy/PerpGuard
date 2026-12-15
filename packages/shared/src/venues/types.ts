import type { NetworkName } from '../config.ts';

export type VenueId = 'perpl';

export type Side = 'long' | 'short';

/** +1 for a long, -1 for a short. Used by the risk maths. */
export function sideSign(side: Side): 1 | -1 {
  return side === 'long' ? 1 : -1;
}

/**
 * `sd` on a Perpl API Position — the API wire's PositionType.
 *
 * THIS IS NOT THE CONTRACT'S `positionType`, WHICH IS 0 = LONG, 1 = SHORT.
 * The value `1` means Long here and SHORT there. See {@link sideFromWire}.
 */
export const WIRE_POSITION_TYPE = {
  Unspecified: 0,
  Long: 1,
  Short: 2,
} as const;

/**
 * Side from the API wire's `sd`.
 *
 * ┌──────────────────────────┬─────────┬─────────┐
 * │ source                   │ 1 means │ 0 means │
 * ├──────────────────────────┼─────────┼─────────┤
 * │ API wire `sd` (here)     │ LONG    │ —       │
 * │ contract `positionType`  │ SHORT   │ LONG    │
 * └──────────────────────────┴─────────┴─────────┘
 *
 * THE TWO ENCODINGS ARE DELIBERATELY SEPARATE AND MUST NEVER BE UNIFIED.
 * `sideOf()` in `apps/indexer/src/lib/scale.ts` decodes the contract's
 * `positionType`; this decodes the API's `sd`. They look like duplicates and
 * are not — pointing either at the other's data inverts every long and short.
 * `apps/indexer/src/tests/side-encodings.test.ts` asserts the asymmetry so a
 * later tidy-up cannot quietly merge them.
 *
 * An unrecognised value throws rather than defaulting: reading an unknown side
 * as long silently inverts the position.
 */
export function sideFromWire(sd: unknown): Side {
  if (sd === WIRE_POSITION_TYPE.Long) return 'long';
  if (sd === WIRE_POSITION_TYPE.Short) return 'short';
  throw new RangeError(
    `unrecognised position side sd=${JSON.stringify(sd)}; expected ` +
      `${WIRE_POSITION_TYPE.Long} (Long) or ${WIRE_POSITION_TYPE.Short} (Short). ` +
      `Refusing to guess: the contract's positionType uses 0=LONG/1=SHORT, so a ` +
      `wrong guess here silently inverts the position.`,
  );
}

/**
 * Open interest on one market at one block: a LEVEL, one side, with the block
 * it was true at.
 */
export interface MarketOpenInterest {
  readonly venue: VenueId;
  readonly network: NetworkName;
  readonly marketId: number;
  /** Canonical ticker. */
  readonly symbol: string;
  /** In the market's own size units, e.g. BTC. Not comparable across markets. */
  readonly openInterestSize: number;
  readonly markPrice: number;
  /** `openInterestSize * markPrice`: the comparable figure, in collateral. */
  readonly openInterestNotional: number;
  readonly atBlock: number;
  readonly atMs: number;
}
