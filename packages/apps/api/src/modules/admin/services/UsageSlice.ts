import ApiKey from '@/modules/keys/models/ApiKey';
import Provider from '@/modules/providers/models/Provider';
import Usage from '@/modules/providers/models/Usage';
import { GatewayUsageSlice, UsageWindow } from '@sentinel/contracts/usage/domain';
import { UsageRange, UsageScope } from '../contracts/domain/usage';
import { mergeTallies } from '../utils/merge-tallies';
import { cellsOf, daysOf, failuresOf, sharesOf, totalsOf } from '../utils/tally-slice';
import { scoped } from '../utils/usage-figures';
import { boundsOf } from '../utils/usage-range';
import { settledUsage } from './SettledUsage';
import { settledSliceOf, tallyOf } from './usage-tally';

const EVERYTHING: UsageRange = { since: null, until: null };
const LAST_REQUEST = 'to_char(MAX(row."createdAt"), \'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"\')';

interface LastRow{
    at: string | null;
}

const providerNames = async (): Promise<Map<string, string>> => new Map((await Provider.find()).map((provider) => [provider.id, provider.name]));
const keyNames = async (): Promise<Map<string, string>> => new Map((await ApiKey.find()).map((key) => [key.id, key.name]));

const lastRequestAtOf = async (scope: UsageScope | null): Promise<string | null> => {
    const row = await scoped(Usage.createQueryBuilder('row'), EVERYTHING, scope).select(LAST_REQUEST, 'at').getRawOne<LastRow>();
    return row?.at ?? null;
};

export default class UsageSliceService{
    async read(window: UsageWindow, scope: UsageScope | null): Promise<GatewayUsageSlice>{
        const bounds = boundsOf(window);
        const [settled, fresh, providers, keys, lastRequestAt] = await Promise.all([
            scope === null ? settledUsage.read(window, bounds) : settledSliceOf(bounds, scope),
            tallyOf({ since: bounds.settledUntil, until: null }, scope, bounds.settledUntil),
            providerNames(),
            keyNames(),
            lastRequestAtOf(scope)
        ]);
        const tally = mergeTallies(settled.tally, fresh);

        return {
            window,
            totals: totalsOf(tally),
            previous: settled.previous?.totals ?? null,
            days: daysOf(bounds.range, tally),
            previousDays: settled.previous?.days ?? [],
            hours: cellsOf(tally.hours),
            failures: failuresOf(tally.causes),
            providers: sharesOf(tally.shares.providerId, providers, 'providerId'),
            models: sharesOf(tally.shares.model, null, 'model'),
            keys: sharesOf(tally.shares.apiKeyId, keys, 'apiKeyId'),
            lastRequestAt
        };
    }
}
