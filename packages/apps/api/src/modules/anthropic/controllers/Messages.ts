import BaseController from '@pollium/readable/http/Controller';
import { FastifyInstance } from 'fastify';
import MessagesProxy, { MESSAGES_BODY_LIMIT } from '../services/MessagesProxy';

export default class MessagesController extends BaseController{
    #proxy = new MessagesProxy();

    async register(app: FastifyInstance){
        app.post('/v1/messages', { bodyLimit: MESSAGES_BODY_LIMIT }, (request, reply) =>
            this.#proxy.handle(request, reply));
        app.post('/v1/messages/count_tokens', { bodyLimit: MESSAGES_BODY_LIMIT }, (request, reply) =>
            this.#proxy.countTokens(request, reply));
    }
}
