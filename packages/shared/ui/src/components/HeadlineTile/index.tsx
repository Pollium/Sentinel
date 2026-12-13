import { HeadlineMetric } from '../../contracts/chart';

interface HeadlineTileProps{
    metric: HeadlineMetric;
    isSelected: boolean;
    onSelect: () => void;
}

const HeadlineTile = ({ metric, isSelected, onSelect }: HeadlineTileProps) => (
    <button
        type='button'
        role='tab'
        aria-selected={isSelected}
        onClick={onSelect}
        className={`flex min-w-0 flex-col items-start gap-1 border-b border-r border-line px-6 py-5 text-left outline-none transition-colors focus-visible:bg-hover motion-reduce:transition-none ${isSelected ? 'bg-pressed' : 'hover:bg-hover'}`}
    >
        <span className={`truncate text-[0.8125rem] ${isSelected ? 'text-foreground' : 'text-muted'}`}>{metric.label}</span>
        <span className='truncate text-[1.375rem] tabular-nums tracking-tight text-foreground'>{metric.value}</span>
        <span className='min-h-[1lh] text-[0.75rem] tabular-nums text-faint'>{metric.delta}</span>
    </button>
);

export default HeadlineTile;
