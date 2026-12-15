'use client';

import { formatCount, formatDayLong, formatUtcExact } from '@/lib/format.ts';
import { useMeta } from '@/lib/useData.ts';

/** "Data up to Dec 17, 2026": where the archive ends, with the block and exact UTC time on hover. */
function useDataEndText(): { readonly text: string; readonly title: string | undefined } {
  const meta = useMeta();
  if (meta === undefined) return { text: 'Data up to …', title: undefined };
  return { text: `Data up to ${formatDayLong(meta.blockAtMs)}`, title: `Block ${formatCount(meta.block)}, ${formatUtcExact(meta.blockAtMs)}` };
}

/** The header's chip. */
export function DataEndChip() {
  const { text, title } = useDataEndText();
  return (
    <div className="data-end-chip flex flex-none items-center rounded-[10px] border border-border2 bg-card px-[10px] py-[7px] text-[12px] text-muted" title={title}>
      <span className="num hidden sm:inline">{text}</span>
      <span className="num sm:hidden">{text.replace('Data up to ', '')}</span>
    </div>
  );
}

/** The same line, once, in the footer. */
export function DataEndLine() {
  const { text, title } = useDataEndText();
  return (
    <span className="num" title={title}>
      {text}
    </span>
  );
}
