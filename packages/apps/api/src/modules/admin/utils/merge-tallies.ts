import { GatewayKind } from '@sentinel/contracts/providers/domain';
import { GatewayFailureCount } from '@sentinel/contracts/usage/domain';
import { Served, ShareTally, UsageTally } from '../contracts/domain/usage';
import { mergeLatencies, NO_LATENCIES } from './latencies';
import { addSums, sumsOf } from './usage-figures';

export const NO_SERVED: Served = {
    ...sumsOf(undefined),
    latencies: NO_LATENCIES
};

export const mergeServed = (a: Served, b: Served): Served => ({
    ...addSums(a, b),
    latencies: mergeLatencies(a.latencies, b.latencies)
});

const mergeMaps = <V>(a: Map<string, V>, b: Map<string, V>, combine: (kept: V, added: V) => V): Map<string, V> => {
    const merged = new Map(a);
    b.forEach((added, key) => {
        const kept = merged.get(key);
        merged.set(key, kept === undefined ? added : combine(kept, added));
    });
    return merged;
};

const add = (kept: number, added: number): number => kept + added;

const addAttempts = (kept: GatewayFailureCount, added: GatewayFailureCount): GatewayFailureCount => ({
    ...kept,
    attempts: kept.attempts + added.attempts
});

const lowestKind = (a: GatewayKind | null, b: GatewayKind | null): GatewayKind | null => {
    if(a === null) return b;
    if(b === null) return a;
    return a < b ? a : b;
};

const mergeShares = (a: ShareTally, b: ShareTally): ShareTally => ({
    served: mergeServed(a.served, b.served),
    servedKind: lowestKind(a.servedKind, b.servedKind),
    failedAttempts: a.failedAttempts + b.failedAttempts,
    failedKind: lowestKind(a.failedKind, b.failedKind)
});

export const mergeTallies = (a: UsageTally, b: UsageTally): UsageTally => ({
    total: mergeServed(a.total, b.total),
    failedAttempts: a.failedAttempts + b.failedAttempts,
    finishedDays: new Map([...a.finishedDays, ...b.finishedDays]),
    openDays: mergeMaps(a.openDays, b.openDays, mergeServed),
    failedDays: mergeMaps(a.failedDays, b.failedDays, add),
    hours: mergeMaps(a.hours, b.hours, add),
    causes: mergeMaps(a.causes, b.causes, addAttempts),
    shares: {
        providerId: mergeMaps(a.shares.providerId, b.shares.providerId, mergeShares),
        model: mergeMaps(a.shares.model, b.shares.model, mergeShares),
        apiKeyId: mergeMaps(a.shares.apiKeyId, b.shares.apiKeyId, mergeShares)
    }
});
