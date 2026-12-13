import { count } from '@sentinel/ui/utils/format/format-metrics';
import { TONE_TEXT } from '@sentinel/ui/utils/format/tone-text';
import { vendorPath } from '@/modules/tower/utils/paths';
import { ProviderVendor, VendorServing } from '@/modules/tower/utils/vendors';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';

interface ProviderVendorRowProps{
    vendor: ProviderVendor;
    serving: VendorServing;
    share: string;
    isOpen: boolean;
    isSelected: boolean;
    onToggle: () => void;
}

const ProviderVendorRow = ({ vendor, serving, share, isOpen, isSelected, onToggle }: ProviderVendorRowProps) => (
    <div className={`flex h-11 w-full shrink-0 items-center border-b border-line pe-6 ps-3 transition-colors motion-reduce:transition-none ${isSelected ? 'bg-pressed' : 'hover:bg-hover'}`}>
        <button
            type='button'
            aria-expanded={isOpen}
            aria-label={`${isOpen ? 'Fold' : 'Unfold'} ${vendor.name}`}
            onClick={onToggle}
            className='grid size-7 shrink-0 place-items-center rounded-md text-muted outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-foreground/30 motion-reduce:transition-none'
        >
            <ChevronRight aria-hidden='true' className={`size-4 transition-transform motion-reduce:transition-none ${isOpen ? 'rotate-90' : ''}`} />
        </button>
        <Link
            to={vendorPath(vendor.key)}
            aria-current={isSelected ? 'page' : undefined}
            className='flex h-full min-w-0 flex-1 items-center gap-3 ps-2 text-left outline-none focus-visible:underline'
        >
            <span className='truncate text-[0.8125rem] text-foreground'>{vendor.name}</span>
            <span className='hidden shrink-0 text-[0.8125rem] tabular-nums text-faint sm:inline'>{count(vendor.providers.length)} accounts</span>
            <span className={`ms-auto shrink-0 text-[0.8125rem] tabular-nums ${serving.tone === undefined ? 'text-muted' : TONE_TEXT[serving.tone]}`}>{serving.text}</span>
            <span className='w-12 shrink-0 text-right text-[0.8125rem] tabular-nums text-muted'>{share}</span>
        </Link>
    </div>
);

export default ProviderVendorRow;
