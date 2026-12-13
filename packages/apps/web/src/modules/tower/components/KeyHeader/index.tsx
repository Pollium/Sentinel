import KeyActions from '@/modules/tower/components/KeyActions';
import { PublicGatewayApiKey } from '@sentinel/contracts/keys/domain';
import { formatAgo } from '@sentinel/ui/utils/format/format-date';

interface KeyHeaderProps{
    apiKey: PublicGatewayApiKey;
    onRevoked: () => void;
}

const KeyHeader = ({ apiKey, onRevoked }: KeyHeaderProps) => {
    const used = apiKey.lastUsedAt === null ? 'Never used' : `Used ${formatAgo(apiKey.lastUsedAt)}`;

    return (
        <header className='flex flex-wrap items-start gap-4'>
            <div className='min-w-0 flex-1'>
                <h2 className='text-[1.0625rem] font-semibold text-foreground'>{apiKey.name}</h2>
                <p className={`mt-0.5 truncate text-[0.8125rem] ${apiKey.isActive ? 'text-muted' : 'text-faint'}`}>
                    {apiKey.isActive ? used : `Off · ${used.toLowerCase()}`}
                </p>
            </div>

            <KeyActions apiKey={apiKey} onRevoked={onRevoked} />
        </header>
    );
};

export default KeyHeader;
