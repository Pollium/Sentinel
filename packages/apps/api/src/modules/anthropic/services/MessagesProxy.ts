import Provider from '@/modules/providers/models/Provider';
import { RuntimeError } from '@pollium/readable/app/errors';
import ApiKey from '@/modules/keys/models/ApiKey';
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

interface RequestFields{
    body: ChatCompletionRequest;
    model: string;
    thinking: boolean;
    startedAt: number;
}

type RunResult =
    | { kind: 'ok'; execution: StreamExecution }
    | { kind: 'error'; status: number; message: string };

const sendAnthropicError = (reply: FastifyReply, status: number, message: string) =>
    reply.status(status).send(anthropicError(status, message).body);

const isObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const authenticateOrReply = async (request: FastifyRequest, reply: FastifyReply): Promise<ApiKey | null> => {
    try{
        return await authenticateClient(request.headers, BEARER_OR_API_KEY_AUTH);
    }catch(cause: unknown){
        if(cause instanceof RuntimeError){
            sendAnthropicError(reply, cause.statusCode, cause.message);
            return null;
        }
        throw cause;
    }
};

const upstreamMessageOf = (text: string, fallback: string): string => {
    let payload: unknown;
    try{
        payload = JSON.parse(text);
    }catch{
        return fallback;
    }

    if(!isObject(payload)) return fallback;

    const error = payload.error;
    if(typeof error === 'string') return error;
    if(isObject(error) && typeof error.message === 'string') return error.message;

    return fallback;
};

const wantsThinking = (request: AnthropicMessagesRequest): boolean =>
    request.thinking !== undefined && request.thinking.type !== 'disabled';

export default class MessagesProxy{
    #executor = new ProviderExecutor();

    async handle(request: FastifyRequest, reply: FastifyReply){
        const apiKey = await authenticateOrReply(request, reply);
        if(apiKey === null) return;

        trackInFlight(reply);

        if(!isObject(request.body)) return sendAnthropicError(reply, 400, 'Request body must be a JSON object');

        const raw = request.body as AnthropicMessagesRequest;
        const translated = translateRequest(raw);
        if(translated.kind === 'invalid') return sendAnthropicError(reply, 400, translated.message);

        const fields: RequestFields = {
            body: translated.body,
            model: translated.model,
            thinking: wantsThinking(raw),
            startedAt: Date.now()
        };

        const run = await this.#run(request, apiKey, fields);
        if(run.kind === 'error') return sendAnthropicError(reply, run.status, run.message);

        return this.#respond(request, reply, apiKey, fields, run.execution);
    }

    async countTokens(request: FastifyRequest, reply: FastifyReply){
        if(await authenticateOrReply(request, reply) === null) return;

        if(!isObject(request.body)) return sendAnthropicError(reply, 400, 'Request body must be a JSON object');

        const body = request.body as AnthropicMessagesRequest;
        if(typeof body.model !== 'string' || body.model === '') return sendAnthropicError(reply, 400, 'model is required');
        if(!Array.isArray(body.messages)) return sendAnthropicError(reply, 400, 'messages is required');

        const count: AnthropicTokenCount = countTokensOf(body);
        return reply.status(200).send(count);
    }

    async #run(request: FastifyRequest, apiKey: ApiKey, fields: RequestFields): Promise<RunResult>{
        const { body, model } = fields;

        try{
            const serving = await servingProviders(model);
            if(serving.length === 0) return { kind: 'error', status: 404, message: `No provider serves ${model}` };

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
            const execution = await runStreamWithCeiling(this.#executor, { ...plan, providers: serving }, body);
            return { kind: 'ok', execution };
        }catch(cause: unknown){
            if(cause instanceof RuntimeError) return { kind: 'error', status: cause.statusCode, message: cause.message };
            throw cause;
        }
    }

    async #respond(request: FastifyRequest, reply: FastifyReply, apiKey: ApiKey, fields: RequestFields, execution: StreamExecution){
        const { body, model, thinking, startedAt } = fields;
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

        if(body.stream !== true) return this.#sendMessage(reply, response, model, thinking, record);

        const upstream = response.body;
        if(upstream === null){
            record(0, 0, 0);
            const error: AnthropicErrorBody = { type: 'error', error: { type: 'api_error', message: 'Upstream returned no body' } };
            return reply.status(502).send(error);
        }

        const streamed = translateStream(upstream, model, thinking);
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

    async #sendMessage(reply: FastifyReply, response: Response, model: string, thinking: boolean, record: (input: number, cached: number, output: number) => void){
        const payload = await response.json() as CompletionResponse;
        const usage = openAiTokensOf(payload.usage);
        record(usage.inputTokens, usage.cachedTokens, usage.outputTokens);

        const translated = translateResponse(payload, thinking);
        const message: AnthropicMessageResponse = {
            id: translated.id,
            type: 'message',
            role: 'assistant',
            model,
            content: translated.content,
            stop_reason: translated.stop_reason,
            stop_sequence: null,
            usage: translated.usage
        };
        return reply.status(200).send(message);
    }
}
