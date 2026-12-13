import { ProviderListMode } from '@/modules/tower/contracts/provider-list';
import { count } from '@sentinel/ui/utils/format/format-metrics';

const MODE = 'h-7 px-2.5 text-[0.8125rem] outline-none transition-colors focus-visible:bg-hover motion-reduce:transition-none';

interface ProviderFilterProps{
    text: string;
    onText: (text: string) => void;
    mode: ProviderListMode;
    onMode: (mode: ProviderListMode) => void;
    stopped: number;
}

const ProviderFilter = ({ text, onText, mode, onMode, stopped }: ProviderFilterProps) => (
    <div className='sticky top-0 z-10 flex h-12 shrink-0 items-center gap-3 border-b border-line bg-panel px-6'>
        <input
            type='text'
            value={text}
            onChange={(event) => onText(event.target.value)}
            placeholder='Filter providers'
            aria-label='Filter providers'
            autoComplete='off'
            spellCheck={false}
            className='h-7 min-w-0 flex-1 rounded-md border border-line bg-transparent px-2.5 text-[0.8125rem] text-foreground outline-none placeholder:text-faint focus-visible:border-foreground/40'
        />
        <div role='group' aria-label='Show' className='flex shrink-0 overflow-hidden rounded-md border border-line'>
            <button
                type='button'
                aria-pressed={mode === 'all'}
                onClick={() => onMode('all')}
                className={`${MODE} ${mode === 'all' ? 'bg-pressed text-foreground' : 'text-muted hover:text-foreground'}`}
            >
                All
            </button>
            <button
                type='button'
                aria-pressed={mode === 'stopped'}
                onClick={() => onMode('stopped')}
                className={`${MODE} ${mode === 'stopped' ? 'bg-pressed text-foreground' : 'text-muted hover:text-foreground'}`}
            >
                Not serving <span className='tabular-nums'>{count(stopped)}</span>
            </button>
        </div>
    </div>
);

export default ProviderFilter;
