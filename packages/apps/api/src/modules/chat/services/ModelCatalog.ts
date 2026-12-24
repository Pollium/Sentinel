import Provider from '@/modules/providers/models/Provider';
import { authenticateClient, BEARER_OR_API_KEY_AUTH } from '@/modules/keys/services/authenticate';
import { CatalogModel, ModelCatalog } from '@sentinel/contracts/providers/domain';
import { IncomingHttpHeaders } from 'node:http';

export default class ModelCatalogService{
    async list(headers: IncomingHttpHeaders): Promise<ModelCatalog>{
        await authenticateClient(headers, BEARER_OR_API_KEY_AUTH);
        const providers = await Provider.find({
            where: { kind: 'chat', isActive: true },
            order: { id: 'ASC' }
        });
        const models = new Map<string, CatalogModel>();

        for(const provider of providers){
            for(const model of provider.models){
                if(models.has(model.id)) continue;

                models.set(model.id, {
                    object: 'model',
                    id: model.id,
                    created: 0,
                    owned_by: 'sentinel',
                    label: model.label ?? null,
                    inputPricePerMillion: model.inputPricePerMillion,
                    cachedInputPricePerMillion: model.cachedInputPricePerMillion,
                    outputPricePerMillion: model.outputPricePerMillion,
                    reasoning: model.reasoning,
                    reasoningDefault: model.reasoningDefault,
                    reasoningReserve: model.reasoningReserve,
                    contextWindow: model.contextWindow,
                    supportsImages: model.supportsImages
                });
            }
        }

        return { object: 'list', data: [...models.values()].sort((left, right) => left.id.localeCompare(right.id)) };
    }
}
