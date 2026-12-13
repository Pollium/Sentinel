import AccountMenu from '@/modules/auth/components/AccountMenu';
import TowerJumpTo from '@/app/components/TowerJumpTo';
import ThemeToggle from '@sentinel/ui/components/layout/ThemeToggle';
import { NAV_MAIN, NAV_SECTIONS, NavEntry, NavSection } from '@/app/navigation/items';
import { Operator } from '@sentinel/contracts/operators/domain';
import { prefetchPage } from '@pollium/readable-react/pages/prefetch';
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { NavLink } from 'react-router-dom';

interface TowerSidebarProps{
    operator: Operator;
}

const Entry = ({ entry }: { entry: NavEntry }) => {
    const Icon = entry.icon;

    return (
        <NavLink
            to={entry.to}
            onPointerEnter={() => void prefetchPage(entry.to)}
            onFocus={() => void prefetchPage(entry.to)}
            className={({ isActive }) => `group flex h-7 items-center gap-2 rounded-md px-2 text-[0.8125rem] transition-colors focus-visible:outline-2 focus-visible:outline-foreground ${isActive ? 'bg-pressed font-medium text-foreground' : 'text-foreground/80 hover:bg-hover'}`}
        >
            {({ isActive }) => (
                <>
                    <Icon className={`size-4 shrink-0 ${isActive ? 'text-foreground' : 'text-muted'}`} aria-hidden='true' />
                    <span className='truncate'>{entry.label}</span>
                </>
            )}
        </NavLink>
    );
};

const Group = ({ section }: { section: NavSection }) => {
    const [isOpen, setOpen] = useState(true);

    return (
        <div className='flex flex-col gap-px'>
            <button
                type='button'
                aria-expanded={isOpen}
                onClick={() => setOpen(!isOpen)}
                className='flex h-7 w-fit items-center gap-1 rounded-md px-2 text-[0.75rem] font-medium text-muted hover:bg-hover'
            >
                {section.title}
                <ChevronDown className={`size-3 transition-transform motion-reduce:transition-none ${isOpen ? '' : '-rotate-90'}`} aria-hidden='true' />
            </button>
            {isOpen ? section.entries.map((entry) => <Entry key={entry.to} entry={entry} />) : null}
        </div>
    );
};

const TowerSidebar = ({ operator }: TowerSidebarProps) => (
    <aside className='hidden w-[236px] shrink-0 flex-col gap-4 p-2 lg:flex'>
        <div className='flex h-8 items-center gap-2 px-1.5'>
            <span className='truncate text-[0.8125rem] font-medium text-foreground'>Sentinel</span>
            <span className='text-[0.75rem] text-faint'>Pollium</span>
        </div>

        <TowerJumpTo />

        <nav aria-label='Sentinel' className='flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto'>
            <div className='flex flex-col gap-px'>
                {NAV_MAIN.map((entry) => <Entry key={entry.to} entry={entry} />)}
            </div>
            {NAV_SECTIONS.map((section) => <Group key={section.title} section={section} />)}
        </nav>

        <div className='flex items-center gap-2 px-1.5'>
            <AccountMenu operator={operator} />
            <span className='min-w-0 flex-1 truncate text-[0.78125rem] text-muted'>{operator.email}</span>
            <ThemeToggle />
        </div>
    </aside>
);

export default TowerSidebar;
