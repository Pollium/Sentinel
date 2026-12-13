import { GatewayKind, PublicGatewayProvider } from '@sentinel/contracts/providers/domain';
import { count } from '@sentinel/ui/utils/format/format-metrics';
import { isCoolingAt, isServingAt, lookOf, worstTone } from '@/modules/tower/utils/provider-look';

const WORDS = /\s+/;
const SEPARATOR = '~';
const DEFAULT_LABEL = 'Default';

export interface ProviderVendor{
    key: string;
    kind: GatewayKind;
    host: string;
    name: string;
    prefix: number;
    providers: PublicGatewayProvider[];
}

export interface VendorServing{
    text: string;
    tone: 'danger' | 'warning' | undefined;
    serving: number;
    total: number;
}

export const compareNames = (a: string, b: string): number => a.localeCompare(b, undefined, { numeric: true });

export const hostOf = (provider: PublicGatewayProvider): string => {
    try{
        return new URL(provider.baseUrl).host;
    }catch{
        return provider.baseUrl;
    }
};

const sharedWords = (names: string[]): string[] => {
    const [first, ...rest] = names.map((name) => name.trim().split(WORDS));
    const words: string[] = [];

    for(const [index, word] of first.entries()){
        if(!rest.every((other) => other[index] === word)) break;
        words.push(word);
    }

    return words;
};

export const vendorsOf = (providers: PublicGatewayProvider[]): ProviderVendor[] => {
    const grouped = new Map<string, PublicGatewayProvider[]>();

    for(const provider of providers){
        const key = `${provider.kind}${SEPARATOR}${hostOf(provider)}`;
        const own = grouped.get(key);
        if(own === undefined) grouped.set(key, [provider]);
        else own.push(provider);
    }

    return [...grouped.entries()]
        .map(([key, own]) => {
            const host = hostOf(own[0]);
            const words = sharedWords(own.map((provider) => provider.name));

            return {
                key,
                kind: own[0].kind,
                host,
                name: words.length === 0 ? host : words.join(' '),
                prefix: words.length,
                providers: own.sort((a, b) => compareNames(a.name, b.name))
            };
        })
        .sort((a, b) => compareNames(a.name, b.name));
};

export const accountLabel = (vendor: ProviderVendor, provider: PublicGatewayProvider): string => {
    const label = provider.name.trim().split(WORDS).slice(vendor.prefix).join(' ');

    return label === '' ? DEFAULT_LABEL : label;
};

export const servingOf = (vendor: ProviderVendor, now: number): VendorServing => {
    const total = vendor.providers.length;
    const serving = vendor.providers.filter((provider) => isServingAt(provider, now)).length;
    const tone = worstTone(vendor.providers.map((provider) => lookOf(provider, isCoolingAt(provider, now)).tone));

    return {
        text: serving === total ? `All ${count(total)} serving` : `${count(serving)} of ${count(total)} serving`,
        tone,
        serving,
        total
    };
};
