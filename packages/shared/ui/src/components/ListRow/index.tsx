import { StatusTone } from '../../contracts/status';
import { TONE_TEXT } from '../../utils/format/tone-text';
import { ComponentPropsWithRef, ReactNode } from 'react';
import { Link } from 'react-router-dom';

interface ListRowProps extends Omit<ComponentPropsWithRef<typeof Link>, 'to' | 'className' | 'children'>{
    to: string;
    label: string;
    isSelected: boolean;
    isIndented?: boolean;
    tone?: StatusTone;
    trailing?: ReactNode;
}

const ListRow = ({ to, label, isSelected, isIndented = false, tone, trailing, ...link }: ListRowProps) => (
    <Link
        {...link}
        to={to}
        aria-current={isSelected ? 'page' : undefined}
        className={`flex h-11 w-full shrink-0 items-center gap-3 border-b border-line pe-6 text-left outline-none transition-colors focus-visible:bg-hover motion-reduce:transition-none ${isIndented ? 'ps-[3.25rem]' : 'ps-6'} ${isSelected ? 'bg-pressed' : 'hover:bg-hover'}`}
    >
        <span className={`min-w-0 flex-1 truncate text-[0.8125rem] ${tone === undefined ? 'text-foreground' : TONE_TEXT[tone]}`}>{label}</span>
        {trailing === undefined ? null : <span className='shrink-0 text-[0.8125rem] tabular-nums text-muted'>{trailing}</span>}
    </Link>
);

export default ListRow;
