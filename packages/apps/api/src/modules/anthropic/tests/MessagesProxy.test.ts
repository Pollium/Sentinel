import Provider from '@/modules/providers/models/Provider';
import FakeUpstream from '@tests/fake-upstream';
import { SecretCipher } from '@pollium/readable/auth/secrets';
import { config } from '@/shared/config';
import { useApp } from '@tests/harness';
import { CLIENT_SECRET, pricedModel, seedApiKey, seedProvider } from '@tests/seed';
import { waitForFailure, waitForUsage } from '@tests/wait-for-usage';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

describe('anthropic messages proxy', () => {
    const ctx = useApp();
    const upstream = new FakeUpstream([{ method: 'POST', path: '/v1/chat/completions' }]);
    const cipher = new SecretCipher(config.encryptionKey);

    beforeAll(async () => {
        await upstream.start();
    });

    afterAll(async () => {
        await upstream.stop();
    });

    beforeEach(async () => {
        upstream.reset();
        await seedApiKey();
    });

    const providerDefaults = (): Partial<Provider> => ({
        baseUrl: `${upstream.baseUrl}/v1`,
        encryptedApiKey: cipher.encrypt('sk-provider'),
        models: [pricedModel('claude-sonnet-4-5', { inputPricePerMillion: 3, outputPricePerMillion: 15 })]
    });

    const seedChatProvider = (overrides: Partial<Provider> = {}) =>
        seedProvider('chat', { ...providerDefaults(), ...overrides });

    const post = async (payload: unknown, headers: Record<string, string> | null = { 'x-api-key': CLIENT_SECRET }) => {
        return await ctx.app.inject({
            method: 'POST',
            url: '/v1/messages',
            headers: headers ?? {},
            payload: payload as object
        });
    };

    const messageBody = (overrides: Record<string, unknown> = {}) => ({
        model: 'claude-sonnet-4-5',
        max_tokens: 256,
        messages: [{ role: 'user', content: 'Hello' }],
        ...overrides
    });

    const callBody = (index: number): Record<string, unknown> => upstream.calls[index].body as Record<string, unknown>;

    it('requires a live client key in x-api-key or as a bearer token', async () => {
        const anonymous = await post(messageBody(), null);
        expect(anonymous.statusCode).toBe(401);
        expect(anonymous.json()).toEqual({ type: 'error', error: { type: 'authentication_error', message: 'ApiKey::Unauthorized' } });

        const forged = await post(messageBody(), { 'x-api-key': 'snt_forged' });
        expect(forged.statusCode).toBe(401);

        await seedChatProvider();
        upstream.enqueue({ status: 200, json: { id: 'cmpl-1', choices: [{ message: { content: 'hi' }, finish_reason: 'stop' }] } });
        const bearer = await post(messageBody(), { authorization: `Bearer ${CLIENT_SECRET}`, 'anthropic-version': '2023-06-01' });
        expect(bearer.statusCode).toBe(200);
        expect(upstream.calls).toHaveLength(1);
    });

    it('rejects a request without max_tokens before reaching a provider', async () => {
        await seedChatProvider();

        const res = await post({ model: 'claude-sonnet-4-5', messages: [{ role: 'user', content: 'hi' }] });

        expect(res.statusCode).toBe(400);
        expect(res.json()).toEqual({ type: 'error', error: { type: 'invalid_request_error', message: 'max_tokens must be a positive integer' } });
        expect(upstream.calls).toHaveLength(0);
    });

    it('rejects a non-object body in the Anthropic envelope', async () => {
        const res = await post([1, 2, 3]);

        expect(res.statusCode).toBe(400);
        expect(res.json()).toEqual({ type: 'error', error: { type: 'invalid_request_error', message: 'Request body must be a JSON object' } });
    });

    it('translates the request, calls the provider and answers with an Anthropic message', async () => {
        const provider = await seedChatProvider({ modelMap: { 'claude-sonnet-4-5': 'vendor/claude' } });
        upstream.enqueue({
            status: 200,
            json: {
                id: 'cmpl-1',
                choices: [{ finish_reason: 'stop', message: { content: 'Hello there' } }],
                usage: { prompt_tokens: 10, completion_tokens: 4, prompt_tokens_details: { cached_tokens: 2 } }
            }
        });

        const res = await post(messageBody({
            system: 'Be brief',
            max_tokens: 128,
            stop_sequences: ['END'],
            temperature: 0.2
        }));

        expect(res.statusCode).toBe(200);
        expect(res.headers['x-gateway-provider']).toBe(provider.name);
        expect(upstream.calls).toHaveLength(1);
        expect(upstream.calls[0].headers.authorization).toBe('Bearer sk-provider');
        expect(callBody(0)).toEqual({
            model: 'vendor/claude',
            max_tokens: 128,
            temperature: 0.2,
            stop: ['END'],
            messages: [
                { role: 'system', content: 'Be brief' },
                { role: 'user', content: 'Hello' }
            ]
        });
        expect(res.json()).toEqual({
            id: 'msg_cmpl-1',
            type: 'message',
            role: 'assistant',
            model: 'claude-sonnet-4-5',
            content: [{ type: 'text', text: 'Hello there' }],
            stop_reason: 'end_turn',
            stop_sequence: null,
            usage: { input_tokens: 8, output_tokens: 4, cache_read_input_tokens: 2, cache_creation_input_tokens: 0 }
        });

        const usage = await waitForUsage(provider.id);
        expect(usage).toMatchObject({
            kind: 'chat',
            model: 'claude-sonnet-4-5',
            inputTokens: 10,
            cachedTokens: 2,
            outputTokens: 4,
            status: 200
        });
        expect(usage.costUsd).toBeGreaterThan(0);
    });

    it('answers tool use as tool_use blocks with a tool_use stop reason', async () => {
        await seedChatProvider();
        upstream.enqueue({
            status: 200,
            json: {
                id: 'cmpl-2',
                choices: [{
                    finish_reason: 'tool_calls',
                    message: {
                        content: null,
                        tool_calls: [{ id: 't1', type: 'function', function: { name: 'weather', arguments: '{"city":"Lima"}' } }]
                    }
                }]
            }
        });

        const res = await post(messageBody({
            tools: [{ name: 'weather', description: 'Weather', input_schema: { type: 'object' } }],
            tool_choice: { type: 'any' }
        }));

        expect(res.statusCode).toBe(200);
        expect(callBody(0).tools).toEqual([{
            type: 'function',
            function: { name: 'weather', description: 'Weather', parameters: { type: 'object' } }
        }]);
        expect(callBody(0).tool_choice).toBe('required');
        expect(res.json()).toMatchObject({
            stop_reason: 'tool_use',
            content: [{ type: 'tool_use', id: 't1', name: 'weather', input: { city: 'Lima' } }]
        });
    });

    it('streams the Anthropic event sequence and records the reported usage', async () => {
        const provider = await seedChatProvider();
        const sse = [
            'data: {"model":"vendor/claude","choices":[{"delta":{"role":"assistant"}}]}\n\n',
            'data: {"model":"vendor/claude","choices":[{"delta":{"content":"He"}}]}\n\n',
            'data: {"model":"vendor/claude","choices":[{"delta":{"content":"llo"}}]}\n\n',
            'data: {"model":"vendor/claude","choices":[{"delta":{},"finish_reason":"stop"}]}\n\n',
            'data: {"model":"vendor/claude","choices":[],"usage":{"prompt_tokens":6,"completion_tokens":2,"prompt_tokens_details":{"cached_tokens":1}}}\n\n',
            'data: [DONE]\n\n'
        ].join('');
        upstream.enqueue({ status: 200, sse });

        const res = await post(messageBody({ stream: true }));

        expect(res.statusCode).toBe(200);
        expect(res.headers['content-type']).toContain('text/event-stream');
        expect(callBody(0).stream).toBe(true);
        expect(callBody(0).stream_options).toEqual({ include_usage: true });

        const events = res.body.split('\n\n').filter((frame) => frame.trim() !== '').map((frame) => {
            const name = frame.split('\n')[0].replace('event: ', '');
            const data = frame.split('\n')[1].replace('data: ', '');
            return { name, data: JSON.parse(data) as Record<string, unknown> };
        });

        expect(events.map((event) => event.name)).toEqual([
            'message_start',
            'content_block_start',
            'content_block_delta',
            'content_block_delta',
            'content_block_stop',
            'message_delta',
            'message_stop'
        ]);
        expect(events[0].data).toMatchObject({ type: 'message_start', message: { model: 'claude-sonnet-4-5', role: 'assistant' } });
        expect(events[2].data).toMatchObject({ delta: { type: 'text_delta', text: 'He' } });
        expect(events[5].data).toMatchObject({
            type: 'message_delta',
            delta: { stop_reason: 'end_turn' },
            usage: { input_tokens: 5, output_tokens: 2, cache_read_input_tokens: 1 }
        });

        const usage = await waitForUsage(provider.id);
        expect(usage).toMatchObject({ kind: 'chat', inputTokens: 6, cachedTokens: 1, outputTokens: 2, status: 200 });
    });

    it('streams tool calls as input_json_delta blocks', async () => {
        await seedChatProvider();
        const sse = [
            'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"t1","type":"function","function":{"name":"weather","arguments":""}}]}}]}\n\n',
            'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"{\\"city\\":\\"Lima\\"}"}}]}}]}\n\n',
            'data: {"choices":[{"delta":{},"finish_reason":"tool_calls"}]}\n\n',
            'data: [DONE]\n\n'
        ].join('');
        upstream.enqueue({ status: 200, sse });

        const res = await post(messageBody({ stream: true }));

        expect(res.statusCode).toBe(200);
        expect(res.body).toContain('"type":"tool_use"');
        expect(res.body).toContain('"partial_json":"{\\"city\\":\\"Lima\\"}"');
        expect(res.body).toContain('"stop_reason":"tool_use"');
    });

    it('estimates the usage of a stream that ended before the provider reported it', async () => {
        const provider = await seedChatProvider();
        upstream.enqueue({
            status: 200,
            sse: 'data: {"choices":[{"delta":{"content":"Hello"}}]}\n\ndata: [DONE]\n\n'
        });

        await post(messageBody({ stream: true, messages: [{ role: 'user', content: 'a'.repeat(350) }] }));

        const usage = await waitForUsage(provider.id);
        expect(usage).toMatchObject({ kind: 'chat', status: 200 });
        expect(usage.inputTokens).toBeGreaterThan(50);
        expect(usage.outputTokens).toBe(2);
        expect(usage.costUsd).toBeGreaterThan(0);
    });

    it('fails over to another provider on a server error', async () => {
        await seedChatProvider({ name: 'Alpha', encryptedApiKey: cipher.encrypt('sk-alpha') });
        await seedChatProvider({ name: 'Beta', encryptedApiKey: cipher.encrypt('sk-beta') });
        upstream.enqueue({ status: 500, json: { error: 'boom' } });
        upstream.enqueue({ status: 200, json: { id: 'cmpl-3', choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }] } });

        const res = await post(messageBody());

        expect(res.statusCode).toBe(200);
        expect(res.json()).toMatchObject({ content: [{ type: 'text', text: 'ok' }] });
        expect(upstream.calls).toHaveLength(2);
        expect(upstream.calls[0].headers.authorization).not.toBe(upstream.calls[1].headers.authorization);
    });

    it('forwards a terminal client error in the Anthropic envelope without failing over', async () => {
        await seedChatProvider({ name: 'Alpha' });
        await seedChatProvider({ name: 'Beta' });
        upstream.enqueue({
            status: 400,
            json: { error: { message: 'messages is required', type: 'invalid_request_error' } }
        });

        const res = await post(messageBody());

        expect(res.statusCode).toBe(400);
        expect(res.json()).toEqual({ type: 'error', error: { type: 'invalid_request_error', message: 'messages is required' } });
        expect(upstream.calls).toHaveLength(1);
    });

    it('retries the ceiling as max_completion_tokens when the provider rejects max_tokens', async () => {
        const provider = await seedChatProvider();
        upstream.enqueue({
            status: 400,
            json: {
                error: {
                    message: "Unsupported parameter: 'max_tokens' is not supported with this model.",
                    type: 'invalid_request_error',
                    param: 'max_tokens',
                    code: 'unsupported_parameter'
                }
            }
        });
        upstream.enqueue({ status: 200, json: { id: 'cmpl-4', choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }] } });

        const res = await post(messageBody({ max_tokens: 512 }));

        expect(res.statusCode).toBe(200);
        expect(upstream.calls).toHaveLength(2);
        expect(callBody(0).max_tokens).toBe(512);
        expect(callBody(1)).not.toHaveProperty('max_tokens');
        expect(callBody(1).max_completion_tokens).toBe(512);
        expect((await waitForUsage(provider.id)).status).toBe(200);
    });

    it('answers 404 in the Anthropic envelope for a model no provider serves', async () => {
        await seedChatProvider();

        const res = await post(messageBody({ model: 'claude-opus-4-8' }));

        expect(res.statusCode).toBe(404);
        expect(res.json()).toEqual({ type: 'error', error: { type: 'not_found_error', message: 'No provider serves claude-opus-4-8' } });
        expect(upstream.calls).toHaveLength(0);
    });

    it('answers an overloaded error once every provider has failed and records the failure', async () => {
        const provider = await seedChatProvider();
        upstream.enqueue({ status: 500, json: {} });

        const res = await post(messageBody());

        expect(res.statusCode).toBe(503);
        expect(res.json()).toMatchObject({ type: 'error', error: { type: 'overloaded_error' } });
        expect(await waitForFailure(provider.id)).toMatchObject({ cause: 'rejected', status: 500 });
    });

    it('rejects server tools that cannot be translated', async () => {
        await seedChatProvider();

        const res = await post(messageBody({
            tools: [{ type: 'web_search_20250305', name: 'web_search' }]
        }));

        expect(res.statusCode).toBe(400);
        expect(res.json()).toEqual({
            type: 'error',
            error: { type: 'invalid_request_error', message: 'Unsupported tool type: web_search_20250305' }
        });
        expect(upstream.calls).toHaveLength(0);
    });

    it('counts tokens without calling a provider', async () => {
        await seedChatProvider();

        const res = await ctx.app.inject({
            method: 'POST',
            url: '/v1/messages/count_tokens',
            headers: { 'x-api-key': CLIENT_SECRET },
            payload: messageBody({ system: 'x'.repeat(35) })
        });

        expect(res.statusCode).toBe(200);
        expect(res.json()).toEqual({ input_tokens: expect.any(Number) });
        expect(res.json().input_tokens).toBeGreaterThan(10);
        expect(upstream.calls).toHaveLength(0);
    });

    it('requires a live key for count_tokens', async () => {
        const res = await ctx.app.inject({
            method: 'POST',
            url: '/v1/messages/count_tokens',
            payload: messageBody()
        });

        expect(res.statusCode).toBe(401);
        expect(res.json()).toEqual({ type: 'error', error: { type: 'authentication_error', message: 'ApiKey::Unauthorized' } });
    });

    it('lists the chat catalog in the Anthropic shape for Anthropic clients', async () => {
        await seedChatProvider({ models: [pricedModel('claude-sonnet-4-5', { label: 'Claude Sonnet 4.5' })] });

        const anthropic = await ctx.app.inject({
            method: 'GET',
            url: '/v1/models?limit=1000',
            headers: { 'x-api-key': CLIENT_SECRET, 'anthropic-version': '2023-06-01' }
        });

        expect(anthropic.statusCode).toBe(200);
        expect(anthropic.headers['cache-control']).toBe('private, no-store');
        expect(anthropic.json()).toEqual({
            data: [{ type: 'model', id: 'claude-sonnet-4-5', display_name: 'Claude Sonnet 4.5', created_at: '1970-01-01T00:00:00Z' }],
            has_more: false,
            first_id: 'claude-sonnet-4-5',
            last_id: 'claude-sonnet-4-5'
        });

        const openai = await ctx.app.inject({
            method: 'GET',
            url: '/v1/models',
            headers: { authorization: `Bearer ${CLIENT_SECRET}` }
        });

        expect(openai.statusCode).toBe(200);
        expect(openai.json()).toMatchObject({ object: 'list', data: [{ id: 'claude-sonnet-4-5', object: 'model' }] });
    });

});
