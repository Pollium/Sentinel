import Failure from '@/modules/providers/models/Failure';
import Usage from '@/modules/providers/models/Usage';
import { GatewayKind } from '@sentinel/contracts/providers/domain';
import { GatewayFailureCause, GatewayFailureCount } from '@sentinel/contracts/usage/domain';
import { Figures, PreviousSlice, Served, SettledSlice, ShareTally, UsageBounds, UsageRange, UsageScope, UsageScopeField, UsageTally } from '../contracts/domain/usage';
import { latenciesOf } from '../utils/latencies';
import { mergeServed, NO_SERVED } from '../utils/merge-tallies';
import { cellOf, daysOf, totalsOf } from '../utils/tally-slice';
import { figuresOf, FiguresRow, scoped, sumsOf, SumsRow, withFigures, withSums, withSumsOf } from '../utils/usage-figures';

const DAY = 'to_char(row."createdAt"::date, \'YYYY-MM-DD\')';
const DAY_GROUP = 'row."createdAt"::date';
const ISO_WEEKDAY = 'EXTRACT(ISODOW FROM row."createdAt" AT TIME ZONE \'UTC\')';
const HOUR = 'EXTRACT(HOUR FROM row."createdAt" AT TIME ZONE \'UTC\')';

interface ServedRow extends SumsRow{
    group: string;
    kind: GatewayKind;
    latencies: number[];
    counts: number[];
}

interface FailedRow{
    group: string;
    kind: GatewayKind;
    attempts: string;
}

interface DayRow extends FiguresRow{
    date: string;
}

interface HourRow{
    isoWeekday: string;
    hour: string;
    requests: string;
}

interface CauseRow{
    cause: GatewayFailureCause;
    status: string;
    attempts: string;
}

const usage = (range: UsageRange, scope: UsageScope | null) => scoped(Usage.createQueryBuilder('row'), range, scope);
const failures = (range: UsageRange, scope: UsageScope | null) => scoped(Failure.createQueryBuilder('row'), range, scope);

const latest = (at: Date | null, floor: Date): Date => at === null || floor > at ? floor : at;
const earliest = (at: Date | null, ceiling: Date): Date => at === null || ceiling < at ? ceiling : at;

const startOfDay = (at: Date): Date => {
    const start = new Date(at);
    start.setUTCHours(0, 0, 0, 0);
    return start;
};

const servedOf = (row: ServedRow | undefined): Served => row === undefined ? NO_SERVED : {
    ...sumsOf(row),
    latencies: latenciesOf(row.latencies, row.counts)
};

const servedBy = async (group: string, range: UsageRange, scope: UsageScope | null): Promise<Map<string, ServedRow>> => {
    const byLatency = withSums(usage(range, scope))
        .addSelect(group, 'group')
        .addSelect('row."latencyMs"', 'latency')
        .addSelect('MIN(row.kind)', 'kind')
        .andWhere(`${group} IS NOT NULL`)
        .groupBy(group)
        .addGroupBy('row."latencyMs"');

    const rows = await withSumsOf(Usage.getRepository().manager.createQueryBuilder(), 'figures')
        .addSelect('figures."group"', 'group')
        .addSelect('MIN(figures.kind)', 'kind')
        .addSelect('array_agg(figures.latency ORDER BY figures.latency)', 'latencies')
        .addSelect('array_agg(figures.requests::int ORDER BY figures.latency)', 'counts')
        .from(`(${byLatency.getQuery()})`, 'figures')
        .setParameters(byLatency.getParameters())
        .groupBy('figures."group"')
        .getRawMany<ServedRow>();

    return new Map(rows.map((row) => [row.group, row]));
};

const failedBy = async (group: string, range: UsageRange, scope: UsageScope | null): Promise<Map<string, FailedRow>> => {
    const rows = await failures(range, scope)
        .select(group, 'group')
        .addSelect('MIN(row.kind)', 'kind')
        .addSelect('COUNT(*)', 'attempts')
        .andWhere(`${group} IS NOT NULL`)
        .groupBy(group)
        .getRawMany<FailedRow>();

    return new Map(rows.map((row) => [row.group, row]));
};

const sharesBy = async (field: UsageScopeField, range: UsageRange, scope: UsageScope | null): Promise<Map<string, ShareTally>> => {
    const column = `row."${field}"`;
    const [served, failed] = await Promise.all([servedBy(column, range, scope), failedBy(column, range, scope)]);
    const ids = new Set([...served.keys(), ...failed.keys()]);

    return new Map([...ids].map((id) => {
        const row = served.get(id);
        const failure = failed.get(id);

        return [id, {
            served: servedOf(row),
            servedKind: row?.kind ?? null,
            failedAttempts: Number(failure?.attempts ?? 0),
            failedKind: failure?.kind ?? null
        }];
    }));
};

const finishedDaysOf = async (range: UsageRange, scope: UsageScope | null): Promise<Map<string, Figures>> => {
    const rows = await withFigures(usage(range, scope))
        .addSelect(DAY, 'date')
        .groupBy(DAY_GROUP)
        .getRawMany<DayRow>();

    return new Map(rows.map((row) => [row.date, figuresOf(row)]));
};

const hoursOf = async (range: UsageRange, scope: UsageScope | null): Promise<Map<string, number>> => {
    const rows = await usage(range, scope)
        .select(ISO_WEEKDAY, 'isoWeekday')
        .addSelect(HOUR, 'hour')
        .addSelect('COUNT(*)', 'requests')
        .groupBy(ISO_WEEKDAY)
        .addGroupBy(HOUR)
        .getRawMany<HourRow>();

    return new Map(rows.map((row) => [cellOf(Number(row.isoWeekday), Number(row.hour)), Number(row.requests)]));
};

const causesOf = async (range: UsageRange, scope: UsageScope | null): Promise<Map<string, GatewayFailureCount>> => {
    const rows = await failures(range, scope)
        .select('row.cause', 'cause')
        .addSelect('row.status', 'status')
        .addSelect('COUNT(*)', 'attempts')
        .groupBy('row.cause')
        .addGroupBy('row.status')
        .getRawMany<CauseRow>();

    return new Map(rows.map((row) => [`${row.cause} ${row.status}`, { cause: row.cause, status: Number(row.status), attempts: Number(row.attempts) }]));
};

export const tallyOf = async (range: UsageRange, scope: UsageScope | null, openSince: Date): Promise<UsageTally> => {
    const [finishedDays, openDays, failedDays, hours, causes, providers, models, keys] = await Promise.all([
        finishedDaysOf({ since: range.since, until: earliest(range.until, openSince) }, scope),
        servedBy(DAY, { since: latest(range.since, openSince), until: range.until }, scope),
        failedBy(DAY, range, scope),
        hoursOf(range, scope),
        causesOf(range, scope),
        sharesBy('providerId', range, scope),
        sharesBy('model', range, scope),
        sharesBy('apiKeyId', range, scope)
    ]);
    const providerShares = [...providers.values()];

    return {
        total: providerShares.reduce((total, share) => mergeServed(total, share.served), NO_SERVED),
        failedAttempts: providerShares.reduce((attempts, share) => attempts + share.failedAttempts, 0),
        finishedDays,
        openDays: new Map([...openDays].map(([date, row]) => [date, servedOf(row)])),
        failedDays: new Map([...failedDays].map(([date, row]) => [date, Number(row.attempts)])),
        hours,
        causes,
        shares: { providerId: providers, model: models, apiKeyId: keys }
    };
};

const previousOf = async (range: UsageRange | null, scope: UsageScope | null, openSince: Date): Promise<PreviousSlice | null> => {
    if(range === null) return null;

    const tally = await tallyOf(range, scope, openSince);
    return { totals: totalsOf(tally), days: daysOf(range, tally) };
};

export const settledSliceOf = async (bounds: UsageBounds, scope: UsageScope | null): Promise<SettledSlice> => {
    const openDay = startOfDay(bounds.settledUntil);
    const [tally, previous] = await Promise.all([
        tallyOf({ since: bounds.range.since, until: bounds.settledUntil }, scope, openDay),
        previousOf(bounds.previous, scope, openDay)
    ]);

    return { tally, previous };
};
