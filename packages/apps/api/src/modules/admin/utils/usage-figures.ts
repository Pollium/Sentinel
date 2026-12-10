import { ObjectLiteral, SelectQueryBuilder } from 'typeorm';
import { Figures, UsageRange, UsageScope, UsageSums } from '../contracts/domain/usage';

export interface SumsRow{
    requests: string;
    errors: string;
    inputTokens: string | null;
    cachedTokens: string | null;
    outputTokens: string | null;
    costUsd: string | null;
    unpricedRequests: string;
}

export interface FiguresRow extends SumsRow{
    medianMs: string | null;
}

const UNPRICED = 'COUNT(*) FILTER (WHERE row.kind = \'chat\' AND row.status < 400 AND row."costUsd" = 0 AND row."inputTokens" + row."outputTokens" > 0)';

const SUMS: Record<keyof UsageSums, string> = {
    requests: 'COUNT(*)',
    errors: 'COUNT(*) FILTER (WHERE row.status >= 400)',
    inputTokens: 'SUM(row."inputTokens")',
    cachedTokens: 'SUM(row."cachedTokens")',
    outputTokens: 'SUM(row."outputTokens")',
    costUsd: 'SUM(row."costUsd")',
    unpricedRequests: UNPRICED
};

const MEDIAN_LATENCY = 'percentile_cont(0.5) WITHIN GROUP (ORDER BY row."latencyMs")';
export const SLOWEST_LATENCY = 'percentile_cont(0.95) WITHIN GROUP (ORDER BY row."latencyMs")';

export const scoped = <T extends ObjectLiteral>(query: SelectQueryBuilder<T>, range: UsageRange, scope: UsageScope | null): SelectQueryBuilder<T> => {
    if(range.since !== null) query.andWhere('row."createdAt" >= :since', { since: range.since.toISOString() });
    if(range.until !== null) query.andWhere('row."createdAt" < :until', { until: range.until.toISOString() });
    if(scope !== null) query.andWhere(`row."${scope.field}" = :scoped`, { scoped: scope.value });
    return query;
};

export const withSums = <T extends ObjectLiteral>(query: SelectQueryBuilder<T>): SelectQueryBuilder<T> =>
    Object.entries(SUMS).reduce((built, [field, sum]) => built.addSelect(sum, field), query.select([]));

export const withSumsOf = <T extends ObjectLiteral>(query: SelectQueryBuilder<T>, alias: string): SelectQueryBuilder<T> =>
    Object.keys(SUMS).reduce((built, field) => built.addSelect(`SUM(${alias}."${field}")`, field), query.select([]));

export const withFigures = <T extends ObjectLiteral>(query: SelectQueryBuilder<T>): SelectQueryBuilder<T> =>
    withSums(query).addSelect(MEDIAN_LATENCY, 'medianMs');

export const sumsOf = (row: SumsRow | undefined): UsageSums => ({
    requests: Number(row?.requests ?? 0),
    errors: Number(row?.errors ?? 0),
    inputTokens: Number(row?.inputTokens ?? 0),
    cachedTokens: Number(row?.cachedTokens ?? 0),
    outputTokens: Number(row?.outputTokens ?? 0),
    costUsd: Number(row?.costUsd ?? 0),
    unpricedRequests: Number(row?.unpricedRequests ?? 0)
});

export const figuresOf = (row: FiguresRow | undefined): Figures => ({
    ...sumsOf(row),
    medianLatencyMs: Math.round(Number(row?.medianMs ?? 0))
});

export const addSums = (a: UsageSums, b: UsageSums): UsageSums => ({
    requests: a.requests + b.requests,
    errors: a.errors + b.errors,
    inputTokens: a.inputTokens + b.inputTokens,
    cachedTokens: a.cachedTokens + b.cachedTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    costUsd: a.costUsd + b.costUsd,
    unpricedRequests: a.unpricedRequests + b.unpricedRequests
});
