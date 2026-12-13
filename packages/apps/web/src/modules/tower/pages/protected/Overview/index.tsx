import OverviewHeadline from '@/modules/tower/components/OverviewHeadline';
import OverviewPool from '@/modules/tower/components/OverviewPool';
import TowerPeriodMenu from '@/modules/tower/components/TowerPeriodMenu';
import PageToolbar from '@sentinel/ui/components/PageToolbar';
import QueryState from '@sentinel/ui/components/QueryState';
import Skeleton from '@sentinel/ui/components/Skeleton';
import { usePeriod } from '@/modules/tower/hooks/use-period';
import { useLiveOverview } from '@/modules/tower/hooks/use-live-overview';
import { useLiveProviders } from '@/modules/tower/hooks/use-live-providers';

const Overview = () => {
    const [window] = usePeriod();
    const overview = useLiveOverview(window);
    const providers = useLiveProviders();

    return (
        <div className='flex w-full flex-col pb-24 lg:pb-0'>
            <PageToolbar title='Overview'>
                <TowerPeriodMenu />
            </PageToolbar>

            <QueryState
                query={overview}
                errorTitle='The gateway could not be reached'
                errorDescription='This is read straight from the gateway. Check that it is running and try again.'
                skeleton={<Skeleton className='m-6 h-[26rem] rounded-xl' />}
            >
                {(loaded) => (
                    <>
                        <OverviewHeadline overview={loaded} />
                        <OverviewPool slice={loaded} providers={providers.data ?? []} />
                    </>
                )}
            </QueryState>
        </div>
    );
};

export default Overview;
