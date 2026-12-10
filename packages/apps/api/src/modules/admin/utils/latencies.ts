import { LATENCY_SPAN_EDGES_MS } from '@sentinel/contracts/usage/domain';
import { Latencies } from '../contracts/domain/usage';

export const NO_LATENCIES: Latencies = {
    values: new Int32Array(0),
    counts: new Int32Array(0)
};

export const latenciesOf = (values: number[], counts: number[]): Latencies => ({
    values: Int32Array.from(values),
    counts: Int32Array.from(counts)
});

export const mergeLatencies = (a: Latencies, b: Latencies): Latencies => {
    if(b.values.length === 0) return a;
    if(a.values.length === 0) return b;

    const values = new Int32Array(a.values.length + b.values.length);
    const counts = new Int32Array(values.length);
    let fromA = 0;
    let fromB = 0;
    let size = 0;

    while(fromA < a.values.length || fromB < b.values.length){
        const takeA = fromB === b.values.length || (fromA < a.values.length && a.values[fromA] <= b.values[fromB]);
        const takeB = fromA === a.values.length || (fromB < b.values.length && b.values[fromB] <= a.values[fromA]);

        values[size] = takeA ? a.values[fromA] : b.values[fromB];
        counts[size] = (takeA ? a.counts[fromA++] : 0) + (takeB ? b.counts[fromB++] : 0);
        size++;
    }

    return {
        values: values.slice(0, size),
        counts: counts.slice(0, size)
    };
};

const valueAt = ({ values, counts }: Latencies, rank: number): number => {
    let index = 0;
    for(let seen = counts[0]; seen <= rank; seen += counts[index]) index++;
    return values[index];
};

export const percentileOf = (latencies: Latencies, fraction: number): number => {
    const total = latencies.counts.reduce((sum, count) => sum + count, 0);
    if(total === 0) return 0;

    const position = fraction * (total - 1);
    const lower = valueAt(latencies, Math.floor(position));
    const upper = valueAt(latencies, Math.ceil(position));

    return lower + (upper - lower) * (position - Math.floor(position));
};

const spanOf = (latencyMs: number): number => {
    const span = LATENCY_SPAN_EDGES_MS.findIndex((edge) => latencyMs < edge);
    return span === -1 ? LATENCY_SPAN_EDGES_MS.length : span;
};

export const spansOf = ({ values, counts }: Latencies): number[] => {
    const spans = Array.from({ length: LATENCY_SPAN_EDGES_MS.length + 1 }, () => 0);
    values.forEach((latencyMs, index) => {
        spans[spanOf(latencyMs)] += counts[index];
    });
    return spans;
};
