import {
    anthropicError,
    anthropicUsageOf,
    countTokensOf,
    stopReasonOf,
    translateRequest,
    translateResponse
} from '../services/MessageTranslation';
import { translateStream } from '../services/MessageStream';
import { describe, expect, it } from 'vitest';

const bodyOf = (request: Parameters<typeof translateRequest>[0]): Record<string, unknown> => {
    const translated = translateRequest(request);
    if(translated.kind !== 'ok') throw new Error(translated.message);
    return translated.body;
};

describe('translateRequest', () => {
    it('moves the system prompt and simple messages to the OpenAI shape', () => {
        const body = bodyOf({
            model: 'm1',
            max_tokens: 100,
            system: 'Be brief',
            messages: [{ role: 'user', content: 'Hello' }]
        });

        expect(body).toEqual({
            model: 'm1',
            max_tokens: 100,
            messages: [
                { role: 'system', content: 'Be brief' },
                { role: 'user', content: 'Hello' }
            ]
        });
    });

    it('joins system text blocks and ignores cache markers', () => {
        const body = bodyOf({
            model: 'm1',
            max_tokens: 10,
            system: [{ type: 'text', text: 'One', cache_control: { type: 'ephemeral' } }, { type: 'text', text: 'Two' }],
            messages: [{ role: 'user', content: 'Hi' }]
        });

        expect(body.messages).toEqual([
            { role: 'system', content: 'One\nTwo' },
            { role: 'user', content: 'Hi' }
        ]);
    });

    it('translates images into data URLs', () => {
        const body = bodyOf({
            model: 'm1',
            max_tokens: 10,
            messages: [{
                role: 'user',
                content: [
                    { type: 'text', text: 'What is this?' },
                    { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } }
                ]
            }]
        });

        expect(body.messages).toEqual([{
            role: 'user',
            content: [
                { type: 'text', text: 'What is this?' },
                { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } }
            ]
        }]);
    });

    it('translates assistant tool_use and user tool_result into tool calls and tool messages', () => {
        const body = bodyOf({
            model: 'm1',
            max_tokens: 10,
            messages: [
                { role: 'user', content: 'Weather?' },
                {
                    role: 'assistant',
                    content: [{ type: 'tool_use', id: 't1', name: 'weather', input: { city: 'Lima' } }]
                },
                {
                    role: 'user',
                    content: [
                        { type: 'tool_result', tool_use_id: 't1', content: 'Sunny' },
                        { type: 'text', text: 'Thanks' }
                    ]
                }
            ]
        });

        expect(body.messages).toEqual([
            { role: 'user', content: 'Weather?' },
            {
                role: 'assistant',
                content: null,
                tool_calls: [{ id: 't1', type: 'function', function: { name: 'weather', arguments: '{"city":"Lima"}' } }]
            },
            { role: 'tool', tool_call_id: 't1', content: 'Sunny' },
            { role: 'user', content: 'Thanks' }
        ]);
    });

    it('translates tools and tool choice', () => {
        const body = bodyOf({
            model: 'm1',
            max_tokens: 10,
            messages: [{ role: 'user', content: 'Hi' }],
            tools: [{ name: 'weather', description: 'Weather', input_schema: { type: 'object' } }],
            tool_choice: { type: 'tool', name: 'weather', disable_parallel_tool_use: true }
        });

        expect(body.tools).toEqual([{
            type: 'function',
            function: { name: 'weather', description: 'Weather', parameters: { type: 'object' } }
        }]);
        expect(body.tool_choice).toEqual({ type: 'function', function: { name: 'weather' } });
        expect(body.parallel_tool_calls).toBe(false);
    });

    it('rejects server tools that have no OpenAI equivalent', () => {
        const translated = translateRequest({
            model: 'm1',
            max_tokens: 10,
            messages: [{ role: 'user', content: 'Hi' }],
            tools: [{ type: 'web_search_20250305', name: 'web_search' }]
        });

        expect(translated).toEqual({ kind: 'invalid', message: 'Unsupported tool type: web_search_20250305' });
    });

    it('requires model, messages and max_tokens', () => {
        expect(translateRequest({ messages: [], max_tokens: 1 })).toEqual({ kind: 'invalid', message: 'model is required' });
        expect(translateRequest({ model: 'm1', max_tokens: 1 })).toEqual({ kind: 'invalid', message: 'messages is required' });
        expect(translateRequest({ model: 'm1', messages: [] })).toEqual({ kind: 'invalid', message: 'max_tokens must be a positive integer' });
    });

    it('translates thinking into reasoning_effort and asks for stream usage', () => {
        const body = bodyOf({
            model: 'm1',
            max_tokens: 1000,
            messages: [{ role: 'user', content: 'Hi' }],
            thinking: { type: 'enabled', budget_tokens: 8192 },
            stream: true
        });

        expect(body.reasoning_effort).toBe('medium');
        expect(body.stream).toBe(true);
        expect(body.stream_options).toEqual({ include_usage: true });
        expect(body).not.toHaveProperty('thinking');
    });

    it('prefers output_config effort over the thinking budget', () => {
        const body = bodyOf({
            model: 'm1',
            max_tokens: 10,
            messages: [{ role: 'user', content: 'Hi' }],
            thinking: { type: 'enabled', budget_tokens: 1024 },
            output_config: { effort: 'high' }
        });

        expect(body.reasoning_effort).toBe('high');
    });

    it('drops unknown Anthropic fields instead of forwarding them', () => {
        const body = bodyOf({
            model: 'm1',
            max_tokens: 10,
            messages: [{ role: 'user', content: 'Hi' }],
            metadata: { user_id: 'u1' },
            cache_control: { type: 'ephemeral' },
            context_management: { edits: [] }
        } as Parameters<typeof translateRequest>[0]);

        expect(Object.keys(body).sort()).toEqual(['max_tokens', 'messages', 'model']);
    });
});

describe('translateResponse', () => {
    it('turns text, reasoning and tool calls into Anthropic content blocks', () => {
        const response = translateResponse({
            id: 'cmpl-1',
            choices: [{
                finish_reason: 'tool_calls',
                message: {
                    content: 'Let me check',
                    reasoning_content: 'thinking',
                    tool_calls: [{ id: 't1', function: { name: 'weather', arguments: '{"city":"Lima"}' } }]
                }
            }],
            usage: { prompt_tokens: 10, completion_tokens: 4, prompt_tokens_details: { cached_tokens: 3 } }
        }, true);

        expect(response).toEqual({
            id: 'msg_cmpl-1',
            content: [
                { type: 'thinking', thinking: 'thinking', signature: '' },
                { type: 'text', text: 'Let me check' },
                { type: 'tool_use', id: 't1', name: 'weather', input: { city: 'Lima' } }
            ],
            stop_reason: 'tool_use',
            usage: { input_tokens: 7, output_tokens: 4, cache_read_input_tokens: 3, cache_creation_input_tokens: 0 }
        });
    });

    it('hides reasoning blocks unless the client asked to think', () => {
        const response = translateResponse({
            choices: [{ finish_reason: 'stop', message: { content: 'hi', reasoning_content: 'secret' } }]
        }, false);

        expect(response.content).toEqual([{ type: 'text', text: 'hi' }]);
    });

    it('maps finish reasons to Anthropic stop reasons', () => {
        expect(stopReasonOf('stop', false)).toBe('end_turn');
        expect(stopReasonOf('length', false)).toBe('max_tokens');
        expect(stopReasonOf('content_filter', false)).toBe('refusal');
        expect(stopReasonOf('tool_calls', false)).toBe('tool_use');
        expect(stopReasonOf('stop', true)).toBe('tool_use');
    });

    it('reports cache reads separately from input tokens', () => {
        expect(anthropicUsageOf({ inputTokens: 100, cachedTokens: 40, outputTokens: 9, reported: true, streamedChars: 0 })).toEqual({
            input_tokens: 60,
            output_tokens: 9,
            cache_read_input_tokens: 40,
            cache_creation_input_tokens: 0
        });
    });
});

describe('countTokensOf', () => {
    it('estimates from the system prompt, messages and tools', () => {
        const tokens = countTokensOf({
            system: 'x'.repeat(35),
            messages: [{ role: 'user', content: 'hi' }],
            tools: []
        });

        expect(tokens.input_tokens).toBeGreaterThan(10);
    });
});

describe('anthropicError', () => {
    it('maps statuses to Anthropic error types', () => {
        expect(anthropicError(401, 'nope')).toEqual({
            status: 401,
            body: { type: 'error', error: { type: 'authentication_error', message: 'nope' } }
        });
        expect(anthropicError(529, 'busy').body.error.type).toBe('overloaded_error');
        expect(anthropicError(400, 'bad').body.error.type).toBe('invalid_request_error');
    });
});

describe('translateStream', () => {
    const collect = async (sse: string[], thinking = false) => {
        const source = new ReadableStream<Uint8Array>({
            start(controller){
                for(const part of sse) controller.enqueue(new TextEncoder().encode(part));
                controller.close();
            }
        });
        const translated = translateStream(source, 'm1', thinking);
        const text = await new Response(translated.stream).text();
        const events = text.split('\n\n').filter((frame) => frame.trim() !== '').map((frame) => {
            const data = frame.split('\n').find((line) => line.startsWith('data: '));
            return JSON.parse(data?.slice('data: '.length) ?? '{}') as Record<string, unknown>;
        });
        return { events, info: translated.info };
    };

    it('emits message_start, text deltas and a closing message_delta/message_stop', async () => {
        const { events, info } = await collect([
            'data: {"choices":[{"delta":{"role":"assistant"}}]}\n\n',
            'data: {"choices":[{"delta":{"content":"He"}}]}\n\n',
            'data: {"choices":[{"delta":{"content":"llo"}}]}\n\n',
            'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n',
            'data: {"choices":[],"usage":{"prompt_tokens":4,"completion_tokens":2,"prompt_tokens_details":{"cached_tokens":1}}}\n\n',
            'data: [DONE]\n\n'
        ]);

        expect(events.map((event) => event.type)).toEqual([
            'message_start',
            'content_block_start',
            'content_block_delta',
            'content_block_delta',
            'content_block_stop',
            'message_delta',
            'message_stop'
        ]);
        expect(events[0]).toMatchObject({ message: { model: 'm1', role: 'assistant', usage: { input_tokens: 0, output_tokens: 0 } } });
        expect(events[3]).toMatchObject({ index: 0, delta: { type: 'text_delta', text: 'llo' } });
        expect(events[5]).toMatchObject({
            delta: { stop_reason: 'end_turn' },
            usage: { input_tokens: 3, output_tokens: 2, cache_read_input_tokens: 1 }
        });
        expect(info.reported).toBe(true);
    });

    it('streams tool calls as input_json_delta blocks and stops with tool_use', async () => {
        const { events } = await collect([
            'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"t1","type":"function","function":{"name":"weather","arguments":""}}]}}]}\n\n',
            'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"{\\"city\\":"}}]}}]}\n\n',
            'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"\\"Lima\\"}"}}]}}]}\n\n',
            'data: {"choices":[{"delta":{},"finish_reason":"tool_calls"}]}\n\n'
        ]);

        expect(events).toContainEqual({
            type: 'content_block_start',
            index: 0,
            content_block: { type: 'tool_use', id: 't1', name: 'weather', input: {} }
        });
        expect(events).toContainEqual({
            type: 'content_block_delta',
            index: 0,
            delta: { type: 'input_json_delta', partial_json: '{"city":' }
        });
        expect(events[events.length - 2]).toMatchObject({ delta: { stop_reason: 'tool_use' } });
    });

    it('shows reasoning as a thinking block only when the client asked to think', async () => {
        const chunk = 'data: {"choices":[{"delta":{"reasoning_content":"hmm"}}]}\n\n';
        const shown = await collect([chunk], true);
        const hidden = await collect([chunk], false);

        expect(shown.events).toContainEqual({
            type: 'content_block_start',
            index: 0,
            content_block: { type: 'thinking', thinking: '', signature: '' }
        });
        expect(shown.events).toContainEqual({ type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'hmm' } });
        expect(hidden.events.some((event) => event.type === 'content_block_start')).toBe(false);
        expect(hidden.events.some((event) => event.type === 'content_block_delta')).toBe(false);
    });

    it('always finishes the event sequence even when the upstream sends nothing', async () => {
        const { events } = await collect([]);

        expect(events.map((event) => event.type)).toEqual(['message_start', 'message_delta', 'message_stop']);
    });

    it('surfaces an upstream error chunk as an Anthropic error event and stops', async () => {
        const { events } = await collect([
            'data: {"choices":[{"delta":{"content":"hi"}}]}\n\n',
            'data: {"error":{"message":"upstream overloaded"}}\n\n'
        ]);

        expect(events[events.length - 1]).toEqual({
            type: 'error',
            error: { type: 'api_error', message: 'upstream overloaded' }
        });
        expect(events.some((event) => event.type === 'message_stop')).toBe(false);
    });
});
