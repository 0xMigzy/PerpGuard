/**
 * THE DATA & METHODOLOGY PAGE (/status), its content in one place.
 *
 * Every field is one of three things, and says which:
 *   - a VALUE read from the archive's exported files,
 *   - NOT AVAILABLE: nothing in the archive can answer it,
 *   - AWAITING IMPLEMENTATION: answerable, but only with a query or indexing
 *     the export does not run.
 * Nothing here is invented: an empty field is said to be empty.
 *
 * Methodology text is a reading of the code that computes each figure; every
 * entry names that code in `source` so it can be checked against it.
 */

export type FieldState =
  | { readonly kind: 'value'; readonly text: string; readonly title?: string; readonly tone?: 'ok' | 'warn' | 'bad'; readonly href?: string }
  | { readonly kind: 'unavailable'; readonly why?: string }
  | { readonly kind: 'awaiting'; readonly why?: string };

export const NOT_AVAILABLE: FieldState = { kind: 'unavailable' };

export const value = (text: string, extra: { readonly title?: string; readonly tone?: 'ok' | 'warn' | 'bad'; readonly href?: string } = {}): FieldState => ({ kind: 'value', text, ...extra });
export const awaiting = (why?: string): FieldState => (why === undefined ? { kind: 'awaiting' } : { kind: 'awaiting', why });
export const unavailable = (why?: string): FieldState => (why === undefined ? { kind: 'unavailable' } : { kind: 'unavailable', why });

/** One labelled field. */
export interface StatusField {
  readonly label: string;
  readonly value: FieldState;
}

/** One row of a methodology section: the columns the page shows for every metric. */
export interface MetricMethod {
  readonly name: string;
  readonly definition: FieldState;
  readonly calculation: FieldState;
  readonly dataSource: FieldState;
  readonly timeWindow: FieldState;
  /** Where the code is: file and function. Shown small, so a reader can check the words against it. */
  readonly code?: string;
  /** Said when the figure is modelled or estimated rather than read. */
  readonly modelled?: string;
}

/** One data source, one row of the Data Sources table. */
export interface DataSourceRow {
  readonly name: string;
  readonly type: FieldState;
  readonly network: FieldState;
  readonly collected: FieldState;
  /** How far, or as of when, the archive read it. */
  readonly readThrough: FieldState;
}

/** The sections, in the page's order: titles and anchors in one place. */
export const STATUS_SECTIONS = [
  { id: 'about', title: 'About this archive' },
  { id: 'data-sources', title: 'Data sources' },
  { id: 'data-coverage', title: 'Data coverage' },
  { id: 'metric-methodology', title: 'Metric methodology' },
  { id: 'trading-metrics', title: 'Trading metrics' },
  { id: 'trader-metrics', title: 'Trader metrics' },
  { id: 'liquidation-metrics', title: 'Liquidation metrics' },
  { id: 'risk-methodology', title: 'Risk methodology' },
  { id: 'capital-flow', title: 'Capital flow methodology' },
  { id: 'data-quality', title: 'Data quality' },
  { id: 'disclaimers', title: 'Disclaimers' },
] as const;

export type SectionId = (typeof STATUS_SECTIONS)[number]['id'];

/** The metric names each methodology section lists, in order. */
export const METRIC_NAMES = {
  'trading-metrics': ['Trading volume', 'Open interest', 'Trades', 'Active traders', 'Funding rates', 'Trading fees'],
  'trader-metrics': ['Realised PnL', 'Unrealised PnL', 'Net PnL', 'Profitable traders', 'Average PnL', 'Trader rankings'],
  'liquidation-metrics': ['Total liquidations', 'Liquidation value', 'Preventable liquidations', 'Preventable value', 'Liquidation thresholds'],
  'risk-methodology': ['Long/short exposure', 'Liquidation ladder', 'Stress test', 'Positions at risk', 'Price impact assumptions'],
  'capital-flow': ['Deposits', 'Withdrawals', 'Net capital flow', 'Unique accounts', 'Since-launch totals'],
} as const satisfies Partial<Record<SectionId, readonly string[]>>;

export type MethodSectionId = keyof typeof METRIC_NAMES;

/** The key-value sections and their field labels, in order. */
export const FIELD_LABELS = {
  about: ['Trading ended', 'Data up to', 'Exported', 'Account pages', 'Rebuilding the data'],
  'metric-methodology': ['Time windows', 'Currency', 'Rounding'],
  'data-coverage': ['Network', 'Coverage start', 'Coverage end', 'Indexed blocks', 'Total events', 'Missing events'],
  'data-quality': ['Completeness', 'Accuracy', 'Known limitations', 'Missing data', 'Validation checks'],
  disclaimers: ['Data accuracy', 'Financial disclaimer', 'Protocol affiliation', 'Report an issue'],
} as const satisfies Partial<Record<SectionId, readonly string[]>>;

export type FieldSectionId = keyof typeof FIELD_LABELS;

/** The sources the Data Sources table lists. */
export const SOURCE_NAMES = ['Envio HyperIndex', 'Monad RPC', 'Perpl API', 'Perpl Exchange contract (direct reads)'] as const;
