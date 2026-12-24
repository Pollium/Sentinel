import BaseController from '@pollium/readable/http/Controller';
import { FastifyInstance } from 'fastify';
import ModelCatalogService from '../services/ModelCatalog';
import ModelDirectory, { wantsAnthropicCatalog } from '@/modules/anthropic/services/ModelDirectory';
import { voiceProxyHandler } from '@/modules/voice/services/VoiceProxy';

export default class CatalogController extends BaseController{
    #catalog = new ModelCatalogService();
    #directory = new ModelDirectory();

    async register(app: FastifyInstance){
        app.get('/v1/models', async (request, reply) => {
            if(request.headers.authorization?.startsWith('Token ')) return voiceProxyHandler(request, reply);

            reply.header('cache-control', 'private, no-store');
            if(wantsAnthropicCatalog(request.headers)) return reply.send(await this.#directory.list(request.headers));

            return reply.send(await this.#catalog.list(request.headers));
        });
    }
}
