import CompactList from '@sentinel/ui/components/CompactList';
import RankedBars from '@sentinel/ui/components/RankedBars';
import { PublicGatewayProvider } from '@sentinel/contracts/providers/domain';
import { GatewayUsageSlice } from '@sentinel/contracts/usage/domain';
import { count } from '@sentinel/ui/utils/format/format-metrics';
import { tenths } from '@sentinel/ui/utils/format/tenths';
import { sum } from '@sentinel/ui/utils/metrics/period';
import { KIND_LABEL, KINDS } from '@/modules/tower/utils/kinds';
import { modelPath, providerPath } from '@/modules/tower/utils/paths';
import { unpricedRoutes } from '@/modules/tower/utils/prices';
import { flaggedOf, isCoolingAt, lookOf } from '@/modules/tower/utils/provider-look';

interface OverviewPoolProps{
    slice: GatewayUsageSlice;
    providers: PublicGatewayProvider[];
}

const SECTION = 'flex flex-col gap-3 px-6 py-5';
const HEADING = 'text-[0.8125rem] font-medium text-foreground';

const OverviewPool = ({ slice, providers }: OverviewPoolProps) => {
    const now = Date.now();
    const byId = new Map(providers.map((provider) => [provider.id, provider]));
    const served = [...slice.providers].sort((a, b) => b.requests - a.requests).map((share) => {
        const provider = byId.get(share.id);

        return {
            key: share.id,
            label: share.label,
            value: count(share.requests),
            note: `${share.kind === null ? 'Unknown kind' : KIND_LABEL[share.kind]} · ${tenths(share.failedAttempts, share.requests + share.failedAttempts)} of attempts failed`,
            tone: provider === undefined ? undefined : lookOf(provider, isCoolingAt(provider, now)).tone ?? undefined,
            to: provider === undefined ? undefined : providerPath(provider.id)
        };
    });
    const kinds = KINDS.map((kind) => {
        const requests = sum(slice.providers.filter((share) => share.kind === kind).map((share) => share.requests));

        return { key: kind, label: KIND_LABEL[kind], value: requests, display: count(requests) };
    });
    const attention = [
        ...flaggedOf(providers, now).map(({ provider, look }) => ({
            key: provider.id,
            label: provider.name,
            value: look.label,
            tone: look.tone ?? undefined,
            to: providerPath(provider.id)
        })),
        ...unpricedRoutes(providers).map(({ provider, model }) => ({
            key: `${provider.id}:${model.id}`,
            label: model.id,
            value: 'No price',
            note: `on ${provider.name}, counted as $0`,
            tone: 'warning' as const,
            to: modelPath(model.id)
        }))
    ];

    return (
        <div className='grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_24rem]'>
            <section aria-label='Providers' className={SECTION}>
                <h2 className={HEADING}>Providers</h2>
                <CompactList rows={served} empty='No provider served a request in this period.' />
            </section>

            <div className='flex flex-col border-line max-lg:border-t lg:border-l'>
                <section aria-label='Traffic by kind' className={SECTION}>
                    <h2 className={HEADING}>Traffic by kind</h2>
                    <RankedBars bars={kinds} />
                </section>
                <section aria-label='Needs attention' className={`${SECTION} border-t border-line`}>
                    <h2 className={HEADING}>Needs attention</h2>
                    <CompactList rows={attention} empty='Nothing needs attention.' />
                </section>
            </div>
        </div>
    );
};

export default OverviewPool;
