import ProviderActions from '@/modules/tower/components/ProviderActions';
import ListRow from '@sentinel/ui/components/ListRow';
import { PublicGatewayProvider } from '@sentinel/contracts/providers/domain';
import { useCoolingDown } from '@/modules/tower/hooks/use-cooling-down';
import { providerPath } from '@/modules/tower/utils/paths';
import { lookOf } from '@/modules/tower/utils/provider-look';
import { useNavigate } from 'react-router-dom';

interface ProviderRowProps{
    provider: PublicGatewayProvider;
    share: string;
    isSelected: boolean;
}

const ProviderRow = ({ provider, share, isSelected }: ProviderRowProps) => {
    const navigate = useNavigate();
    const look = lookOf(provider, useCoolingDown(provider.cooldownUntil));

    return (
        <ProviderActions
            provider={provider}
            onRemoved={() => {
                if(isSelected) void navigate('/providers');
            }}
        >
            <ListRow
                to={providerPath(provider.id)}
                label={provider.name}
                isSelected={isSelected}
                tone={look.tone ?? undefined}
                title={look.label}
                trailing={provider.isActive ? share : 'Off'}
            />
        </ProviderActions>
    );
};

export default ProviderRow;
