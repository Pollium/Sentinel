import { catalogModels } from '@/modules/chat/services/ModelCatalog';
import { authenticateClient, BEARER_OR_API_KEY_AUTH } from '@/modules/keys/services/authenticate';
import { IncomingHttpHeaders } from 'node:http';

export interface AnthropicModelEntry{
    type: 'model';
    id: string;
    display_name: string;
    created_at: string;
}

export interface AnthropicModelCatalog{
    data: AnthropicModelEntry[];
    has_more: boolean;
    first_id: string | null;
    last_id: string | null;
}

const EPOCH_ISO = '1970-01-01T00:00:00Z';

export const wantsAnthropicCatalog = (headers: IncomingHttpHeaders): boolean =>
    headers['anthropic-version'] !== undefined
    || (headers['x-api-key'] !== undefined && !headers.authorization?.startsWith('Bearer '));

export default class ModelDirectory{
    async list(headers: IncomingHttpHeaders): Promise<AnthropicModelCatalog>{
        await authenticateClient(headers, BEARER_OR_API_KEY_AUTH);
        const models = await catalogModels();

        return {
            data: models.map((model) => ({
                type: 'model',
                id: model.id,
                display_name: model.label ?? model.id,
                created_at: EPOCH_ISO
            })),
            has_more: false,
            first_id: models[0]?.id ?? null,
            last_id: models[models.length - 1]?.id ?? null
        };
    }
}
