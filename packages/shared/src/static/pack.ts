/**
 * Long lists of flat records, stored column-wise: the key names once, then one
 * array of values per record. The archive holds a few hundred thousand rows
 * (round trips, fills, trader days, liquidations), and repeating every key on
 * every row tripled their size.
 *
 * `undefined` cannot be written to JSON. A field that is undefined on a record
 * is written as `null` and read back ABSENT, which is what the analytics types
 * mean by `undefined`. No analytics record uses `null` as a value of its own.
 */
export interface Packed<T> {
  readonly columns: readonly (keyof T & string)[];
  readonly rows: readonly (readonly unknown[])[];
}

export function pack<T extends object>(records: readonly T[]): Packed<T> {
  const columns: (keyof T & string)[] = [];
  const seen = new Set<string>();
  for (const record of records) {
    for (const key of Object.keys(record)) {
      if (!seen.has(key)) {
        seen.add(key);
        columns.push(key as keyof T & string);
      }
    }
  }
  return {
    columns,
    rows: records.map((record) => columns.map((c) => (record as Record<string, unknown>)[c] ?? null)),
  };
}

export function unpack<T>(packed: Packed<T>): T[] {
  return packed.rows.map((row) => {
    const record: Record<string, unknown> = {};
    packed.columns.forEach((column, i) => {
      const value = row[i];
      if (value !== null && value !== undefined) record[column] = value;
    });
    return record as T;
  });
}
