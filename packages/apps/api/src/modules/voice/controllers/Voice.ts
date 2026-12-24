import BaseController from '@pollium/readable/http/Controller';
import { voiceProxyHandler } from '../services/VoiceProxy';
import { FastifyInstance } from 'fastify';

export default class VoiceController extends BaseController{
    async register(app: FastifyInstance){
        await app.register(async (scope) => {
            scope.addContentTypeParser(
                'application/json',
                { parseAs: 'buffer' },
                (_request, body, done) => done(null, body)
            );
            scope.addContentTypeParser('*', { parseAs: 'buffer' }, (_request, body, done) => done(null, body));
            scope.post('/v1/speak', (request, reply) => voiceProxyHandler(request, reply));
            scope.post('/v1/listen', (request, reply) => voiceProxyHandler(request, reply));
        });
    }
}
