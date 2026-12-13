import ProviderActions from '@/modules/tower/components/ProviderActions';
import { PublicGatewayProvider } from '@sentinel/contracts/providers/domain';
import { useCoolingDown } from '@/modules/tower/hooks/use-cooling-down';
import { formatAgo } from '@sentinel/ui/utils/format/format-date';
import { TONE_TEXT } from '@sentinel/ui/utils/format/tone-text';
import { KIND_LABEL } from '@/modules/tower/utils/kinds';
import { lookOf } from '@/modules/tower/utils/provider-look';

interface ProviderHeaderProps{
    provider: PublicGatewayProvider;
    share: string;
    onRemoved: () => void;
}

const ProviderHeader = ({ provider, share, onRemoved }: ProviderHeaderProps) => {
    const isCoolingDown = useCoolingDown(provider.cooldownUntil);
    const look = lookOf(provider, isCoolingDown);
    const back = isCoolingDown && provider.cooldownUntil !== null ? ` · back ${formatAgo(provider.cooldownUntil)}` : '';

    return (
        <header className='flex flex-wrap items-start gap-4'>
            <div className='min-w-0 flex-1'>
                <h2 className='text-[1.0625rem] font-semibold text-foreground'>{provider.name}</h2>
                <p className={`mt-0.5 truncate text-[0.8125rem] ${look.tone === null ? 'text-muted' : TONE_TEXT[look.tone]}`}>
                    {look.tone === null ? `Serving ${share} of ${KIND_LABEL[provider.kind]}` : `${look.label}${back}`}
                </p>
            </div>

            <ProviderActions provider={provider} onRemoved={onRemoved} />
        </header>
    );
};

export default ProviderHeader;
