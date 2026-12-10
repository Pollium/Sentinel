import { UsageWindow } from '@sentinel/contracts/usage/domain';
import { SettledSlice, UsageBounds } from '../contracts/domain/usage';
import { settledSliceOf } from './usage-tally';

type Settle = (bounds: UsageBounds) => Promise<SettledSlice>;

interface Kept{
    key: string;
    slice: Promise<SettledSlice>;
}

const keyOf = (bounds: UsageBounds): string => `${bounds.range.since?.getTime() ?? ''}:${bounds.settledUntil.getTime()}`;

export default class SettledUsage{
    readonly #settle: Settle;
    #kept = new Map<UsageWindow, Kept>();

    constructor(settle: Settle){
        this.#settle = settle;
    }

    read(window: UsageWindow, bounds: UsageBounds): Promise<SettledSlice>{
        const key = keyOf(bounds);
        const kept = this.#kept.get(window);
        if(kept?.key === key) return kept.slice;

        const slice = this.#keep(window, key, bounds);
        this.#kept.set(window, { key, slice });
        return slice;
    }

    reset(){
        this.#kept.clear();
    }

    async #keep(window: UsageWindow, key: string, bounds: UsageBounds): Promise<SettledSlice>{
        try{
            return await this.#settle(bounds);
        }catch(cause: unknown){
            if(this.#kept.get(window)?.key === key) this.#kept.delete(window);
            throw cause;
        }
    }
}

export const settledUsage = new SettledUsage((bounds) => settledSliceOf(bounds, null));
