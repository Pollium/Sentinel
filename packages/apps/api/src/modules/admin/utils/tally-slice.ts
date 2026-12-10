import { GatewayFailureCount, GatewayLoadCell, GatewayShare, GatewayTotals, GatewayUsageDay } from '@sentinel/contracts/usage/domain';
import { shiftDay, utcDay } from '@sentinel/contracts/shared/day';
import { Figures, Served, ShareTally, UsageRange, UsageScopeField, UsageTally } from '../contracts/domain/usage';
import { percentileOf, spansOf } from './latencies';
import { figuresOf } from './usage-figures';

const MEDIAN = 0.5;
const SLOWEST = 0.95;
const WEEKDAYS = 7;
const HOURS_PER_DAY = 24;

export const cellOf = (isoWeekday: number, hour: number): string => `${isoWeekday}-${hour}`;

const figuresOfServed = ({ latencies, ...sums }: Served): Figures => ({
    ...sums,
    medianLatencyMs: Math.round(percentileOf(latencies, MEDIAN))
});

export const totalsOf = ({ total, failedAttempts }: UsageTally): GatewayTotals => {
    const { latencies, ...sums } = total;

    return {
        ...sums,
        failedAttempts,
        latency: {
            medianMs: Math.round(percentileOf(latencies, MEDIAN)),
            slowestMs: Math.round(percentileOf(latencies, SLOWEST)),
            spans: spansOf(latencies)
        }
    };
};

const dayFiguresOf = (tally: UsageTally, date: string): Figures => {
    const open = tally.openDays.get(date);
    return tally.finishedDays.get(date) ?? (open === undefined ? figuresOf(undefined) : figuresOfServed(open));
};

export const daysOf = (range: UsageRange, tally: UsageTally): GatewayUsageDay[] => {
    const today = utcDay();
    const known = [...tally.finishedDays.keys(), ...tally.openDays.keys(), ...tally.failedDays.keys()].sort();
    const first = range.since === null ? known.at(0) ?? today : utcDay(range.since);
    const last = range.until === null ? today : shiftDay(utcDay(range.until), -1);
    const series: GatewayUsageDay[] = [];

    for(let date = first; date <= last; date = shiftDay(date, 1)){
        const figures = dayFiguresOf(tally, date);

        series.push({
            date,
            requests: figures.requests,
            errors: figures.errors,
            failedAttempts: tally.failedDays.get(date) ?? 0,
            tokens: figures.inputTokens + figures.outputTokens,
            costUsd: figures.costUsd,
            medianLatencyMs: figures.medianLatencyMs
        });
    }

    return series;
};

export const cellsOf = (hours: Map<string, number>): GatewayLoadCell[] =>
    Array.from({ length: WEEKDAYS }, (_, day) => Array.from({ length: HOURS_PER_DAY }, (_, hour) => ({
        isoWeekday: day + 1,
        hour,
        requests: hours.get(cellOf(day + 1, hour)) ?? 0
    }))).flat();

export const failuresOf = (causes: Map<string, GatewayFailureCount>): GatewayFailureCount[] =>
    [...causes.values()].sort((a, b) => b.attempts - a.attempts);

export const sharesOf = (shares: Map<string, ShareTally>, names: Map<string, string> | null, field: UsageScopeField): GatewayShare[] =>
    [...shares]
        .map(([id, share]) => ({
            id,
            label: names === null ? id : names.get(id) ?? `#${id}`,
            kind: field === 'apiKeyId' ? null : share.servedKind ?? share.failedKind,
            failedAttempts: share.failedAttempts,
            ...figuresOfServed(share.served)
        }))
        .sort((a, b) => b.requests - a.requests || b.failedAttempts - a.failedAttempts);
