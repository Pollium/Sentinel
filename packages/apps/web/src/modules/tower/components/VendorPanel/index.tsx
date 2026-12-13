import CompactList from '@sentinel/ui/components/CompactList';
import FactList from '@sentinel/ui/components/FactList';
import { PublicGatewayProvider } from '@sentinel/contracts/providers/domain';
import { GatewayShare } from '@sentinel/contracts/usage/domain';
import { count, usd } from '@sentinel/ui/utils/format/format-metrics';
import { sum } from '@sentinel/ui/utils/metrics/period';
import { KIND_LABEL } from '@/modules/tower/utils/kinds';
import { providerPath } from '@/modules/tower/utils/paths';
import { isCoolingAt, lookOf } from '@/modules/tower/utils/provider-look';
import { vendorShare } from '@/modules/tower/utils/shares';
import { accountLabel, ProviderVendor, servingOf } from '@/modules/tower/utils/vendors';

interface VendorPanelProps{
    vendor: ProviderVendor;
    providers: PublicGatewayProvider[];
    shares: GatewayShare[];
}

const VendorPanel = ({ vendor, providers, shares }: VendorPanelProps) => {
    const now = Date.now();
    const served = new Map(shares.map((share) => [share.id, share]));
    const requestsOf = (provider: PublicGatewayProvider): number => served.get(provider.id)?.requests ?? 0;
    const summary = servingOf(vendor, now);
    const rows = [...vendor.providers]
        .sort((a, b) => requestsOf(b) - requestsOf(a))
        .map((provider) => {
            const look = lookOf(provider, isCoolingAt(provider, now));

            return {
                key: provider.id,
                label: accountLabel(vendor, provider),
                value: look.tone === null ? count(requestsOf(provider)) : look.label,
                tone: look.tone ?? undefined,
                to: providerPath(provider.id)
            };
        });

    return (
        <div className='flex flex-col gap-8'>
            <header className='min-w-0'>
                <h2 className='text-[1.0625rem] font-semibold text-foreground'>{vendor.name}</h2>
                <p className='mt-0.5 truncate text-[0.8125rem] text-muted'>{vendor.host}</p>
            </header>

            <FactList facts={[
                { term: 'Accounts', value: count(summary.total) },
                { term: 'Serving', value: `${count(summary.serving)} of ${count(summary.total)}`, tone: summary.tone === undefined ? 'default' : 'warning' },
                { term: `Share of ${KIND_LABEL[vendor.kind]}`, value: vendorShare(vendor, providers, shares) },
                { term: 'Requests', value: count(sum(vendor.providers.map(requestsOf))) },
                ...(vendor.kind === 'chat' ? [{ term: 'Spend', value: usd(sum(vendor.providers.map((provider) => served.get(provider.id)?.costUsd ?? 0))) }] : [])
            ]} />

            <section className='flex flex-col gap-3'>
                <h3 className='text-[0.8125rem] font-medium text-foreground'>Accounts</h3>
                <CompactList rows={rows} empty='This provider has no accounts.' />
            </section>
        </div>
    );
};

export default VendorPanel;
