import SettledUsage from '../services/SettledUsage';
import { NO_SERVED } from '../utils/merge-tallies';
import { SettledSlice, UsageBounds } from '../contracts/domain/usage';
import { UsageWindow } from '@sentinel/contracts/usage/domain';
import { describe, expect, it } from 'vitest';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const MONTH_SINCE = new Date('2026-11-11T00:00:00.000Z');
const NINE = new Date('2026-12-10T09:00:00.000Z');
const TEN = new Date(NINE.getTime() + HOUR_MS);

const boundsAt = (settledUntil: Date): UsageBounds => ({
    range: { since: MONTH_SINCE, until: null },
    previous: null,
    settledUntil
});

const sliceOf = (bounds: UsageBounds): SettledSlice => ({
    tally: {
        total: { ...NO_SERVED, requests: bounds.settledUntil.getTime() },
        failedAttempts: 0,
        finishedDays: new Map(),
        openDays: new Map(),
        failedDays: new Map(),
        hours: new Map(),
        causes: new Map(),
        shares: { providerId: new Map(), model: new Map(), apiKeyId: new Map() }
    },
    previous: null
});

const settling = (failures = 0) => {
    const settled: UsageBounds[] = [];
    let failing = failures;
    const usage = new SettledUsage(async (bounds) => {
        settled.push(bounds);
        if(failing-- > 0) throw new Error('database went away');
        return sliceOf(bounds);
    });

    return {
        settled,
        usage
    };
};

describe('SettledUsage', () => {
    it('settles a window once and keeps it until the hour moves on', async () => {
        const { settled, usage } = settling();

        const first = await usage.read(UsageWindow.Month, boundsAt(NINE));
        const again = await usage.read(UsageWindow.Month, boundsAt(NINE));
        expect(settled).toHaveLength(1);
        expect(again).toBe(first);

        const later = await usage.read(UsageWindow.Month, boundsAt(TEN));
        expect(settled).toHaveLength(2);
        expect(later.tally.total.requests).toBe(TEN.getTime());
    });

    it('settles a window again once its first day moves on', async () => {
        const { settled, usage } = settling();

        await usage.read(UsageWindow.Month, boundsAt(NINE));
        await usage.read(UsageWindow.Month, { ...boundsAt(NINE), range: { since: new Date(MONTH_SINCE.getTime() + DAY_MS), until: null } });

        expect(settled).toHaveLength(2);
    });

    it('shares one settling between reads that overlap', async () => {
        const { settled, usage } = settling();

        const [first, second] = await Promise.all([
            usage.read(UsageWindow.Month, boundsAt(NINE)),
            usage.read(UsageWindow.Month, boundsAt(NINE))
        ]);

        expect(settled).toHaveLength(1);
        expect(second).toBe(first);
    });

    it('keeps each window apart', async () => {
        const { settled, usage } = settling();

        await usage.read(UsageWindow.Week, boundsAt(NINE));
        await usage.read(UsageWindow.Month, boundsAt(NINE));
        await usage.read(UsageWindow.Week, boundsAt(NINE));

        expect(settled).toHaveLength(2);
    });

    it('lets a failed settling surface and tries again on the next read', async () => {
        const { settled, usage } = settling(1);

        await expect(usage.read(UsageWindow.Month, boundsAt(NINE))).rejects.toThrow('database went away');
        await expect(usage.read(UsageWindow.Month, boundsAt(NINE))).resolves.toMatchObject({ previous: null });

        expect(settled).toHaveLength(2);
    });

    it('forgets every window on reset', async () => {
        const { settled, usage } = settling();

        await usage.read(UsageWindow.Month, boundsAt(NINE));
        usage.reset();
        await usage.read(UsageWindow.Month, boundsAt(NINE));

        expect(settled).toHaveLength(2);
    });
});
