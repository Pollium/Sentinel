import { GatewayKind } from '@sentinel/contracts/providers/domain';
import { GatewayFailureCount, GatewayTotals, GatewayUsageDay } from '@sentinel/contracts/usage/domain';

export type UsageScopeField = 'providerId' | 'model' | 'apiKeyId';

export interface UsageScope{
    field: UsageScopeField;
    value: string;
}

export interface UsageRange{
    since: Date | null;
    until: Date | null;
}

export interface UsageBounds{
    range: UsageRange;
    previous: UsageRange | null;
    settledUntil: Date;
}

export interface Latencies{
    values: Int32Array;
    counts: Int32Array;
}

export interface UsageSums{
    requests: number;
    errors: number;
    inputTokens: number;
    cachedTokens: number;
    outputTokens: number;
    costUsd: number;
    unpricedRequests: number;
}

export interface Figures extends UsageSums{
    medianLatencyMs: number;
}

export interface Served extends UsageSums{
    latencies: Latencies;
}

export interface ShareTally{
    served: Served;
    servedKind: GatewayKind | null;
    failedAttempts: number;
    failedKind: GatewayKind | null;
}

export interface UsageTally{
    total: Served;
    failedAttempts: number;
    finishedDays: Map<string, Figures>;
    openDays: Map<string, Served>;
    failedDays: Map<string, number>;
    hours: Map<string, number>;
    causes: Map<string, GatewayFailureCount>;
    shares: Record<UsageScopeField, Map<string, ShareTally>>;
}

export interface PreviousSlice{
    totals: GatewayTotals;
    days: GatewayUsageDay[];
}

export interface SettledSlice{
    tally: UsageTally;
    previous: PreviousSlice | null;
}
