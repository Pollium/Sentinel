import Provider from '@/modules/providers/models/Provider';
import { RuntimeError } from '@pollium/readable/app/errors';
import { ChatCompletionRequest, CompletionResponse } from '@/modules/chat/contracts/domain/completion';
import { completionCeiling } from '@/modules/chat/services/CompletionCeiling';
import { reasoningShape } from '@/modules/chat/services/ReasoningShape';
import { estimatedTokens, sentCharsOf } from '@/modules/chat/services/StreamUsage';
import { runStreamWithCeiling } from '@/modules/chat/services/CeilingRetry';
import { servingProviders } from '@/modules/chat/services/serving-providers';
import { secretCipher } from '@/shared/cipher';
import { config } from '@/shared/config';
import { BEARER_OR_API_KEY_AUTH, authenticateClient } from '@/modules/keys/services/authenticate';
import { Attempt } from '@/modules/providers/contracts/domain/proxy';
import { usageRecorder } from '@/modules/providers/services/pool/UsageRecorder';
import { trackInFlight } from '@/modules/providers/services/proxy/InFlight';
import ProviderExecutor, { StreamExecution } from '@/modules/providers/services/proxy/ProviderExecutor';
import { FastifyReply, FastifyRequest } from 'fastify';
import { AnthropicErrorBody, AnthropicMessagesRequest, AnthropicMessageResponse, AnthropicTokenCount } from '../contracts/domain/messages';
import {
    anthropicError,
    countTokensOf,
    openAiTokensOf,
    translateRequest,
    translateResponse
} from './MessageTranslation';
import { translateStream } from './MessageStream';

export const MESSAGES_BODY_LIMIT = 20_000_000;

const sendAnthropicError = (reply: FastifyReply, status: number, message: string) =>
    reply.status(status).send(anthropicError(status, message).body);

const upstreamMessageOf = (text: string, fallback: string): string => {
    let payload: unknown;
    try{
        payload = JSON.parse(text);
    }catch{
        return fallback;
    }

    if(typeof payload !== 'object' || payload === null) return fallback;

    const error = (payload as { error?: unknown }).error;
    if(typeof error === 'string') return error;
    if(typeof error === 'object' && error !== null && typeof (error as { message?: unknown }).message === 'string'){
        return (error as { message: string }).message;
    }

    return fallback;
};

const wantsThinking = (request: AnthropicMessagesRequest): boolean =>
    request.thinking !== undefined && request.thinking.type !== 'disabled';

export default class MessagesProxy{
    #executor = new ProviderExecutor();

    async handle(request: FastifyRequest, reply: FastifyReply){
        let apiKey: Awaited<ReturnType<typeof authenticateClient>>;
        try{
            apiKey = await authenticateClient(request.headers, BEARER_OR_API_KEY_AUTH);
        }catch(cause: unknown){
            if(cause instanceof RuntimeError) return sendAnthropicError(reply, cause.statusCode, cause.message);
            throw cause;
        }

        trackInFlight(reply);

        const raw = request.body as AnthropicMessagesRequest;
        const translated = translateRequest(raw);
        if(translated.kind === 'invalid') return sendAnthropicError(reply, 400, translated.message);

        const body: ChatCompletionRequest = translated.body;
        const model = translated.model;
        const startedAt = Date.now();

        let execution: StreamExecution;
        try{
            const serving = await servingProviders(model);
            if(serving.length === 0) return sendAnthropicError(reply, 404, `No provider serves ${model}`);

            const abort = new AbortController();
            request.raw.on('close', () => abort.abort());

            const build = (provider: Provider): Attempt => {
                const entry = provider.models.find((candidate) => candidate.id === model);

                return {
                    url: `${provider.baseUrl}/chat/completions`,
                    init: {
                        method: 'POST',
                        headers: {
                            'content-type': 'application/json',
                            authorization: `Bearer ${secretCipher.decrypt(provider.encryptedApiKey)}`
                        },
                        body: JSON.stringify({
                            ...reasoningShape.apply(entry, completionCeiling.shape(provider.id, body)),
                            model: provider.modelMap[model] ?? model
                        })
                    }
                };
            };

            const firstByteMs = body.stream === true ? config.upstreamFirstByteTimeoutMs : null;
            const plan = { build, signal: abort.signal, log: request.log, caller: { apiKeyId: apiKey.id, model }, firstByteMs };
            execution = await runStreamWithCeiling(this.#executor, { ...plan, providers: serving }, body);
        }catch(cause: unknown){
            if(cause instanceof RuntimeError) return sendAnthropicError(reply, cause.statusCode, cause.message);
            throw cause;
        }

        const { provider, response } = execution;
        reply.header('x-gateway-provider', provider.name);

        const record = (inputTokens: number, cachedTokens: number, outputTokens: number) => {
            void usageRecorder.record({
                provider,
                apiKeyId: apiKey.id,
                kind: 'chat',
                model,
                inputTokens,
                cachedTokens,
                outputTokens,
                latencyMs: Date.now() - startedAt,
                status: response.status
            }, request.log);
        };

        if(response.status >= 400){
            const rejection = await response.text();
            record(0, 0, 0);
            return sendAnthropicError(reply, response.status, upstreamMessageOf(rejection, `Upstream returned ${response.status}`));
        }

        if(body.stream !== true){
            const payload = await response.json() as CompletionResponse;
            const usage = openAiTokensOf(payload.usage);
            record(usage.inputTokens, usage.cachedTokens, usage.outputTokens);

            const translatedResponse = translateResponse(payload, wantsThinking(raw));
            const message: AnthropicMessageResponse = {
                id: translatedResponse.id,
                type: 'message',
                role: 'assistant',
                model,
                content: translatedResponse.content,
                stop_reason: translatedResponse.stop_reason,
                stop_sequence: null,
                usage: translatedResponse.usage
            };
            return reply.status(200).send(message);
        }

        const upstream = response.body;
        if(upstream === null){
            record(0, 0, 0);
            const error: AnthropicErrorBody = { type: 'error', error: { type: 'api_error', message: 'Upstream returned no body' } };
            return reply.status(502).send(error);
        }

        const streamed = translateStream(upstream, model, wantsThinking(raw));
        let settled = false;
        const recordOnce = () => {
            if(settled) return;
            settled = true;
            if(streamed.info.reported){
                record(streamed.info.inputTokens, streamed.info.cachedTokens, streamed.info.outputTokens);
                return;
            }

            record(estimatedTokens(sentCharsOf(body)), 0, estimatedTokens(streamed.info.streamedChars));
        };
        reply.raw.on('finish', recordOnce);
        reply.raw.on('close', recordOnce);

        reply.header('content-type', 'text/event-stream');
        reply.header('cache-control', 'no-cache');
        return reply.status(200).send(streamed.stream);
    }

    async countTokens(request: FastifyRequest, reply: FastifyReply){
        try{
            await authenticateClient(request.headers, BEARER_OR_API_KEY_AUTH);
        }catch(cause: unknown){
            if(cause instanceof RuntimeError) return sendAnthropicError(reply, cause.statusCode, cause.message);
            throw cause;
        }

        const body = request.body as AnthropicMessagesRequest;
        if(typeof body.model !== 'string' || body.model === '') return sendAnthropicError(reply, 400, 'model is required');
        if(!Array.isArray(body.messages)) return sendAnthropicError(reply, 400, 'messages is required');

        const count: AnthropicTokenCount = countTokensOf(body);
        return reply.status(200).send(count);
    }
}
