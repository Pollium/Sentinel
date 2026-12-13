import { GatewayKind, PublicGatewayProvider } from '@sentinel/contracts/providers/domain';
import { GatewayShare } from '@sentinel/contracts/usage/domain';
import { percent } from '@sentinel/ui/utils/format/format-metrics';
import { sum } from '@sentinel/ui/utils/metrics/period';
import { ProviderVendor } from '@/modules/tower/utils/vendors';

const NO_SHARE = '—';
const BELOW_SHOWN = '<1%';
const SMALLEST_SHOWN = 0.005;

const requestsOf = (shares: GatewayShare[]): Map<string, number> => new Map(shares.map((share) => [share.id, share.requests]));

const kindTotal = (kind: GatewayKind, providers: PublicGatewayProvider[], requests: Map<string, number>): number =>
    sum(providers.filter((provider) => provider.kind === kind).map((provider) => requests.get(provider.id) ?? 0));

const shareLabel = (served: number, total: number): string => {
    if(served === 0) return NO_SHARE;

    return served / total < SMALLEST_SHOWN ? BELOW_SHOWN : percent(served, total);
};

export const kindShare = (provider: PublicGatewayProvider, providers: PublicGatewayProvider[], shares: GatewayShare[]): string => {
    const requests = requestsOf(shares);

    return shareLabel(requests.get(provider.id) ?? 0, kindTotal(provider.kind, providers, requests));
};

export const vendorShare = (vendor: ProviderVendor, providers: PublicGatewayProvider[], shares: GatewayShare[]): string => {
    const requests = requestsOf(shares);

    return shareLabel(sum(vendor.providers.map((provider) => requests.get(provider.id) ?? 0)), kindTotal(vendor.kind, providers, requests));
};
