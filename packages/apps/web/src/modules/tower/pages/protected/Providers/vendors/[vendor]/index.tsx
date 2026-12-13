import VendorPanel from '@/modules/tower/components/VendorPanel';
import BackLink from '@sentinel/ui/components/BackLink';
import EmptyState from '@sentinel/ui/components/EmptyState';
import QueryState from '@sentinel/ui/components/QueryState';
import Skeleton from '@sentinel/ui/components/Skeleton';
import { TowerOutlet } from '@/modules/tower/contracts/tower-outlet';
import { vendorsOf } from '@/modules/tower/utils/vendors';
import { SearchX } from 'lucide-react';
import { useOutletContext, useParams } from 'react-router-dom';

const SKELETON = <Skeleton className='h-[28rem] w-full rounded-2xl' />;

const Vendor = () => {
    const params = useParams();
    const { providers, overview } = useOutletContext<TowerOutlet>();
    const vendor = vendorsOf(providers.data ?? []).find((entry) => entry.key === params.vendor);
    const isMissing = providers.data !== null && vendor === undefined;

    return (
        <div className='flex flex-col gap-4'>
            <BackLink to='/providers' label='Providers' className='lg:hidden' />

            {isMissing ? (
                <EmptyState icon={SearchX} title='No such provider' description='Its accounts may have been deleted. Pick another one from the list.' />
            ) : (
                <QueryState
                    query={overview}
                    errorTitle='The gateway could not be reached'
                    errorDescription='This is read straight from the gateway. Check that it is running and try again.'
                    skeleton={SKELETON}
                >
                    {(slice) => vendor === undefined ? SKELETON : <VendorPanel vendor={vendor} providers={providers.data ?? []} shares={slice.providers} />}
                </QueryState>
            )}
        </div>
    );
};

export default Vendor;
