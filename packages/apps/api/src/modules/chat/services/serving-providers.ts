import Provider from '@/modules/providers/models/Provider';
import { activeProviders } from '@/modules/providers/services/pool/active-providers';

export const servingProviders = async (model: string): Promise<Provider[]> => {
    const providers = await activeProviders('chat');
    return providers.filter((provider) => provider.models.some((entry) => entry.id === model));
};
