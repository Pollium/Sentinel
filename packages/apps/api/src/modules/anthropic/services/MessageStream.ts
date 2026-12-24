import { randomUUID } from 'node:crypto';
import { CompletionChunk, CompletionToolCall } from '@/modules/chat/contracts/domain/completion';
import { SseUsageInfo, absorbChunk, createSseChunkReader, emptyUsageInfo } from '@/modules/chat/services/StreamUsage';
import {
    AnthropicMessageStart,
    AnthropicResponseBlock,
    AnthropicStopReason,
    AnthropicStreamEvent,
    AnthropicUsage
} from '../contracts/domain/messages';
import { anthropicUsageOf, stopReasonOf } from './MessageTranslation';

interface BlockState{
    index: number;
    kind: 'text' | 'thinking' | 'tool';
    toolKey: string | null;
}

export interface TranslatedStream{
    stream: ReadableStream<Uint8Array>;
    info: SseUsageInfo;
}

const encoder = new TextEncoder();

const frameOf = (event: AnthropicStreamEvent): string => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;

const bytesOf = (events: AnthropicStreamEvent[]): Uint8Array => encoder.encode(events.map(frameOf).join(''));

const toolKeyOf = (call: CompletionToolCall, position: number): string => {
    if(typeof call.index === 'number') return `index:${call.index}`;
    if(typeof call.id === 'string' && call.id !== '') return `id:${call.id}`;
    return `position:${position}`;
};

const initialUsage = (): AnthropicUsage => ({
    input_tokens: 0,
    output_tokens: 0,
    cache_read_input_tokens: 0,
    cache_creation_input_tokens: 0
});

export const translateStream = (source: ReadableStream<Uint8Array>, model: string, thinking: boolean): TranslatedStream => {
    const info = emptyUsageInfo();
    const reader = createSseChunkReader();
    const id = `msg_${randomUUID()}`;
    const blocks = new Map<string, BlockState>();
    let nextIndex = 0;
    let started = false;
    let openText: BlockState | null = null;
    let openThinking: BlockState | null = null;
    let finishReason: string | null = null;
    let hasToolUse = false;
    let stopped = false;

    const emit = (controller: TransformStreamDefaultController<Uint8Array>, events: AnthropicStreamEvent[]) => {
        if(events.length === 0) return;
        controller.enqueue(bytesOf(events));
    };

    const ensureStarted = (events: AnthropicStreamEvent[]) => {
        if(started) return;

        started = true;
        const message: AnthropicMessageStart = {
            id,
            type: 'message',
            role: 'assistant',
            model,
            content: [],
            stop_reason: null,
            stop_sequence: null,
            usage: initialUsage()
        };
        events.push({ type: 'message_start', message });
    };

    const closeText = (events: AnthropicStreamEvent[]) => {
        if(openText === null) return;
        events.push({ type: 'content_block_stop', index: openText.index });
        openText = null;
    };

    const closeThinking = (events: AnthropicStreamEvent[]) => {
        if(openThinking === null) return;
        events.push({ type: 'content_block_stop', index: openThinking.index });
        openThinking = null;
    };

    const openBlock = (kind: BlockState['kind'], key: string, contentBlock: AnthropicResponseBlock | { type: 'thinking'; thinking: string; signature: string }, events: AnthropicStreamEvent[]): BlockState => {
        const state: BlockState = { index: nextIndex++, kind, toolKey: kind === 'tool' ? key : null };
        blocks.set(key, state);
        events.push({ type: 'content_block_start', index: state.index, content_block: contentBlock });
        return state;
    };

    const absorbDelta = (controller: TransformStreamDefaultController<Uint8Array>, chunk: CompletionChunk) => {
        absorbChunk(info, chunk);
        const events: AnthropicStreamEvent[] = [];
        ensureStarted(events);

        const choice = chunk.choices?.[0];
        const delta = choice?.delta;

        if(typeof delta?.reasoning_content === 'string' || typeof delta?.reasoning === 'string'){
            const text = delta.reasoning_content ?? delta.reasoning ?? '';
            if(text !== '' && thinking){
                closeText(events);
                if(openThinking === null){
                    openThinking = openBlock('thinking', 'thinking', { type: 'thinking', thinking: '', signature: '' }, events);
                }
                events.push({
                    type: 'content_block_delta',
                    index: openThinking.index,
                    delta: { type: 'thinking_delta', thinking: text }
                });
            }
        }

        if(typeof delta?.content === 'string' && delta.content !== ''){
            closeThinking(events);
            if(openText === null){
                openText = openBlock('text', 'text', { type: 'text', text: '' }, events);
            }
            events.push({
                type: 'content_block_delta',
                index: openText.index,
                delta: { type: 'text_delta', text: delta.content }
            });
        }

        const calls = delta?.tool_calls ?? [];
        for(let position = 0; position < calls.length; position++){
            const call = calls[position];
            const key = toolKeyOf(call, position);
            let state = blocks.get(key);

            if(state === undefined){
                closeThinking(events);
                closeText(events);
                hasToolUse = true;
                state = openBlock('tool', key, {
                    type: 'tool_use',
                    id: call.id ?? `toolu_${randomUUID()}`,
                    name: call.function?.name ?? '',
                    input: {}
                }, events);
            }

            const partial = call.function?.arguments;
            if(typeof partial === 'string' && partial !== ''){
                events.push({
                    type: 'content_block_delta',
                    index: state.index,
                    delta: { type: 'input_json_delta', partial_json: partial }
                });
            }
        }

        if(typeof choice?.finish_reason === 'string') finishReason = choice.finish_reason;
        emit(controller, events);
    };

    const finish = (controller: TransformStreamDefaultController<Uint8Array>) => {
        if(stopped) return;
        stopped = true;

        const events: AnthropicStreamEvent[] = [];
        ensureStarted(events);
        closeThinking(events);
        closeText(events);
        for(const state of blocks.values()){
            if(state.kind !== 'tool') continue;
            events.push({ type: 'content_block_stop', index: state.index });
        }

        const stopReason: AnthropicStopReason = stopReasonOf(finishReason, hasToolUse);
        events.push({
            type: 'message_delta',
            delta: { stop_reason: stopReason, stop_sequence: null },
            usage: anthropicUsageOf(info)
        });
        events.push({ type: 'message_stop' });
        emit(controller, events);
    };

    const stream = source.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller){
            for(const parsed of reader.push(chunk)) absorbDelta(controller, parsed);
        },
        flush(controller){
            for(const parsed of reader.flush()) absorbDelta(controller, parsed);
            finish(controller);
        }
    }));

    return { stream, info };
};

export const streamError = (message: string): Uint8Array => bytesOf([{
    type: 'error',
    error: { type: 'api_error', message }
}]);

export const streamPing = (): Uint8Array => bytesOf([{ type: 'ping' }]);

export { frameOf };
