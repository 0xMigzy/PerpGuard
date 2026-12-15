'use client';

import { useMemo } from 'react';
import { PageHeader } from '@/components/PageHeader.tsx';
import { FieldCard, MethodList, SourcesTable, StatusSection } from '@/components/status/StatusParts.tsx';
import { api } from '@/lib/api.ts';
import { STATUS_SECTIONS } from '@/lib/status.ts';
import { DISCLAIMER_FIELDS, aboutFields, conventionFields, coverageFields, methodology, qualityFields, sourceRows, type StatusInputs } from '@/lib/statusContent.ts';
import { useData, useMeta } from '@/lib/useData.ts';

const TITLE = Object.fromEntries(STATUS_SECTIONS.map((s) => [s.id, s.title])) as Record<(typeof STATUS_SECTIONS)[number]['id'], string>;

/**
 * DATA & METHODOLOGY. What the archive is, where every number comes from, how
 * it is computed and what it cannot tell you. Every field is a value or "Not
 * available", and says which. Every read is a static file.
 */
export function StatusView() {
  const meta = useMeta();
  const history = useData(api.history, 'history');
  const metricsAll = useData(() => api.metrics('all'), 'metrics:all');
  const treasury = useData(api.protocolTreasuryDays, 'protocol-treasury-days');

  const inputs: StatusInputs = {
    meta,
    history: history.data?.data,
    metricsAll: metricsAll.data?.data,
    treasury: treasury.data?.data,
  };
  const methods = useMemo(() => methodology(), []);

  return (
    <div data-ui="terminal">
      <PageHeader title="Data" thin="& Methodology" subtitle="What this archive holds, where every figure on PerpGuard comes from, how it is calculated, and what it cannot tell you." />

      <nav aria-label="Sections" className="mb-6 flex flex-wrap gap-2">
        {STATUS_SECTIONS.map((s) => (
          <a key={s.id} href={`#${s.id}`} className="seg no-underline">
            {s.title}
          </a>
        ))}
      </nav>

      <StatusSection id="about" title={TITLE.about}>
        <FieldCard fields={aboutFields(inputs)} />
      </StatusSection>

      <StatusSection id="data-sources" title={TITLE['data-sources']}>
        <SourcesTable rows={sourceRows(inputs)} />
      </StatusSection>

      <StatusSection id="data-coverage" title={TITLE['data-coverage']}>
        <FieldCard fields={coverageFields(inputs)} />
      </StatusSection>

      <StatusSection
        id="metric-methodology"
        title={TITLE['metric-methodology']}
        intro="Every metric below is described by the same five things: its name, what it means, how it is calculated, where the data comes from and the window it covers. Each names the code that computes it."
      >
        <FieldCard fields={conventionFields(inputs)} />
      </StatusSection>

      <StatusSection id="trading-metrics" title={TITLE['trading-metrics']}>
        <MethodList metrics={methods['trading-metrics']} />
      </StatusSection>

      <StatusSection id="trader-metrics" title={TITLE['trader-metrics']}>
        <MethodList metrics={methods['trader-metrics']} />
      </StatusSection>

      <StatusSection id="liquidation-metrics" title={TITLE['liquidation-metrics']}>
        <MethodList metrics={methods['liquidation-metrics']} />
      </StatusSection>

      <StatusSection id="risk-methodology" title={TITLE['risk-methodology']}>
        <MethodList metrics={methods['risk-methodology']} />
      </StatusSection>

      <StatusSection id="capital-flow" title={TITLE['capital-flow']}>
        <MethodList metrics={methods['capital-flow']} />
      </StatusSection>

      <StatusSection id="data-quality" title={TITLE['data-quality']}>
        <FieldCard fields={qualityFields(inputs)} />
      </StatusSection>

      <StatusSection id="disclaimers" title={TITLE.disclaimers}>
        <FieldCard fields={DISCLAIMER_FIELDS} />
      </StatusSection>
    </div>
  );
}
