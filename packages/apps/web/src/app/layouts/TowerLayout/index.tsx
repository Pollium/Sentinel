import TowerSidebar from '@/app/components/TowerSidebar';
import TowerTabBar from '@/app/components/TowerTabBar';
import AccountMenu from '@/modules/auth/components/AccountMenu';
import ErrorState from '@sentinel/ui/components/ErrorState';
import Loader from '@sentinel/ui/components/Loader';
import ThemeToggle from '@sentinel/ui/components/layout/ThemeToggle';
import { authRoutes } from '@sentinel/contracts/auth/routes';
import { useQuery } from '@pollium/readable-react/query/useQuery';
import { usePageToolbar } from '@sentinel/ui/store/page-toolbar';
import { SessionOutlet } from '@sentinel/ui/contracts/session';
import { Outlet } from 'react-router-dom';

const TowerLayout = () => {
    const setTitleSlot = usePageToolbar((state) => state.setTitleSlot);
    const setActionsSlot = usePageToolbar((state) => state.setActionsSlot);
    const operator = useQuery(authRoutes.me);

    if(operator.error){
        return (
            <div className='flex h-dvh items-center justify-center bg-side px-4'>
                <ErrorState
                    title='Something went wrong'
                    description='We could not check your session. Try again.'
                    onRetry={operator.reload}
                />
            </div>
        );
    }

    if(operator.data === null) return <Loader label='Checking your session' className='h-dvh bg-side' />;

    const session: SessionOutlet = { operator: operator.data };

    return (
        <div className='flex h-dvh overflow-hidden bg-side text-foreground'>
            <TowerSidebar operator={session.operator} />

            <div className='flex min-w-0 flex-1 flex-col lg:py-2 lg:pe-2'>
                <div className='flex min-h-0 flex-1 flex-col overflow-hidden border-line bg-panel lg:rounded-lg lg:border'>
                    <header className='flex h-12 shrink-0 items-center gap-2 border-b border-line px-4'>
                        <div ref={setTitleSlot} className='flex min-w-0 flex-1 items-center gap-2' />
                        <div ref={setActionsSlot} className='flex shrink-0 items-center gap-2 empty:hidden' />
                        <div className='flex shrink-0 items-center gap-1 lg:hidden'>
                            <ThemeToggle />
                            <AccountMenu operator={session.operator} />
                        </div>
                    </header>

                    <main className='animate-enter flex min-h-0 flex-1 flex-col overflow-y-auto'>
                        <Outlet context={session} />
                    </main>
                </div>

                <TowerTabBar />
            </div>
        </div>
    );
};

export default TowerLayout;
