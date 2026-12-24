import { randomUUID } from 'node:crypto';
import {
    ChatCompletionRequest,
    ChatContentPart,
    ChatMessage,
    ChatToolCall,
    CompletionResponse,
    CompletionToolCall,
    CompletionUsage
} from '@/modules/chat/contracts/domain/completion';
import { SseUsageInfo, estimatedTokens } from '@/modules/chat/services/StreamUsage';
import {
    AnthropicErrorBody,
    AnthropicErrorType,
    AnthropicMessagesRequest,
    AnthropicRequestMessage,
    AnthropicResponseBlock,
    AnthropicStopReason,
    AnthropicThinkingBlock,
    AnthropicTokenCount,
    AnthropicTool,
    AnthropicToolChoice,
    AnthropicToolResultBlock,
    AnthropicToolUseBlock,
    AnthropicUsage,
    AnthropicWireBlock,
    TranslatedRequest
} from '../contracts/domain/messages';

const EFFORT_LOW_CEILING = 4_096;
const EFFORT_MEDIUM_CEILING = 16_384;
const EFFORTS = new Set(['low', 'medium', 'high']);

const blockText = (content: string | AnthropicWireBlock[] | undefined): string => {
    if(typeof content === 'string') return content;
    if(!Array.isArray(content)) return '';

    return content
        .filter((block) => block.type === 'text' && typeof block.text === 'string')
        .map((block) => block.text as string)
        .join('\n');
};

const systemText = (system: AnthropicMessagesRequest['system']): string | null => {
    if(typeof system === 'string') return system === '' ? null : system;
    if(!Array.isArray(system)) return null;

    const text = blockText(system);
    return text === '' ? null : text;
};

const imagePartOf = (block: AnthropicWireBlock): ChatContentPart | null => {
    if(block.type !== 'image' || typeof block.source !== 'object' || block.source === null) return null;

    const source = block.source as { type?: unknown; media_type?: unknown; data?: unknown; url?: unknown };
    if(source.type === 'base64' && typeof source.media_type === 'string' && typeof source.data === 'string'){
        return { type: 'image_url', image_url: { url: `data:${source.media_type};base64,${source.data}` } };
    }

    if(source.type === 'url' && typeof source.url === 'string'){
        return { type: 'image_url', image_url: { url: source.url } };
    }

    return null;
};

const userContentOf = (parts: ChatContentPart[]): string | ChatContentPart[] | null => {
    if(parts.length === 0) return null;

    const hasImages = parts.some((part) => part.type === 'image_url');
    if(!hasImages){
        return parts.map((part) => part.type === 'text' ? part.text : '').join('\n');
    }

    return parts;
};

const toolCallsOf = (blocks: AnthropicWireBlock[]): ChatToolCall[] => {
    const calls: ChatToolCall[] = [];

    for(const block of blocks){
        if(block.type !== 'tool_use') continue;

        const tool = block as unknown as AnthropicToolUseBlock;
        calls.push({
            id: tool.id,
            type: 'function',
            function: {
                name: tool.name,
                arguments: JSON.stringify(tool.input ?? {})
            }
        });
    }

    return calls;
};

const assistantMessages = (message: AnthropicRequestMessage, blocks: AnthropicWireBlock[]): ChatMessage[] => {
    const text = blockText(blocks);
    const toolCalls = toolCallsOf(blocks);
    const assistant: ChatMessage = {
        role: 'assistant',
        content: text === '' && toolCalls.length > 0 ? null : text
    };

    if(toolCalls.length > 0) assistant.tool_calls = toolCalls;
    return [assistant];
};

const userMessages = (message: AnthropicRequestMessage, blocks: AnthropicWireBlock[]): ChatMessage[] => {
    const toolResults: ChatMessage[] = [];
    const parts: ChatContentPart[] = [];

    for(const block of blocks){
        if(block.type === 'tool_result'){
            const result = block as unknown as AnthropicToolResultBlock;
            toolResults.push({
                role: 'tool',
                tool_call_id: result.tool_use_id,
                content: blockText(result.content)
            });
            continue;
        }

        if(block.type === 'text' && typeof block.text === 'string'){
            parts.push({ type: 'text', text: block.text });
            continue;
        }

        const image = imagePartOf(block);
        if(image !== null) parts.push(image);
    }

    const content = userContentOf(parts);
    if(content === null) return toolResults;

    return [...toolResults, { role: 'user', content }];
};

const messagesOf = (messages: AnthropicRequestMessage[]): ChatMessage[] => {
    const result: ChatMessage[] = [];

    for(const message of messages){
        if(typeof message.content === 'string'){
            result.push({ role: message.role === 'assistant' ? 'assistant' : message.role === 'system' ? 'system' : 'user', content: message.content });
            continue;
        }

        const blocks = Array.isArray(message.content) ? message.content : [];
        if(message.role === 'assistant'){
            result.push(...assistantMessages(message, blocks));
            continue;
        }

        if(message.role === 'system'){
            result.push({ role: 'system', content: blockText(blocks) });
            continue;
        }

        result.push(...userMessages(message, blocks));
    }

    return result;
};

const toolOf = (tool: AnthropicTool): { ok: true; value: Record<string, unknown> } | { ok: false; message: string } => {
    if(typeof tool.type === 'string' && tool.type !== 'custom'){
        return { ok: false, message: `Unsupported tool type: ${tool.type}` };
    }

    if(typeof tool.name !== 'string' || tool.name === ''){
        return { ok: false, message: 'Tool name is required' };
    }

    if(typeof tool.input_schema !== 'object' || tool.input_schema === null){
        return { ok: false, message: `Tool ${tool.name} has no input_schema` };
    }

    const fn: Record<string, unknown> = {
        name: tool.name,
        parameters: tool.input_schema
    };
    if(typeof tool.description === 'string') fn.description = tool.description;

    return { ok: true, value: { type: 'function', function: fn } };
};

const toolChoiceOf = (choice: AnthropicToolChoice | undefined): { value: unknown; parallel: boolean } | null => {
    if(choice === undefined) return null;
    if(choice.type === 'none') return { value: 'none', parallel: true };

    const parallel = choice.disable_parallel_tool_use !== true;
    if(choice.type === 'auto') return { value: 'auto', parallel };
    if(choice.type === 'any') return { value: 'required', parallel };

    return { value: { type: 'function', function: { name: choice.name } }, parallel };
};

const effortOf = (request: AnthropicMessagesRequest): string | null => {
    const asked = request.output_config?.effort;
    if(typeof asked === 'string'){
        if(EFFORTS.has(asked)) return asked;
        if(asked === 'max') return 'high';
    }

    if(request.thinking === undefined || request.thinking.type === 'disabled') return null;

    const budget = request.thinking.budget_tokens;
    if(typeof budget === 'number' && Number.isFinite(budget)){
        if(budget < EFFORT_LOW_CEILING) return 'low';
        if(budget < EFFORT_MEDIUM_CEILING) return 'medium';
        return 'high';
    }

    return 'medium';
};

export const translateRequest = (request: AnthropicMessagesRequest): TranslatedRequest => {
    if(typeof request.model !== 'string' || request.model === ''){
        return { kind: 'invalid', message: 'model is required' };
    }

    if(!Array.isArray(request.messages)){
        return { kind: 'invalid', message: 'messages is required' };
    }

    if(typeof request.max_tokens !== 'number' || !Number.isFinite(request.max_tokens) || request.max_tokens < 1){
        return { kind: 'invalid', message: 'max_tokens must be a positive integer' };
    }

    const messages: ChatMessage[] = [];
    const system = systemText(request.system);
    if(system !== null) messages.push({ role: 'system', content: system });
    messages.push(...messagesOf(request.messages));

    const body: ChatCompletionRequest = {
        model: request.model,
        max_tokens: request.max_tokens,
        messages
    };

    if(request.tools !== undefined){
        if(!Array.isArray(request.tools)){
            return { kind: 'invalid', message: 'tools must be an array' };
        }

        const tools: Record<string, unknown>[] = [];
        for(const tool of request.tools){
            const translated = toolOf(tool);
            if(!translated.ok) return { kind: 'invalid', message: translated.message };
            tools.push(translated.value);
        }

        if(tools.length > 0) body.tools = tools;
    }

    const toolChoice = toolChoiceOf(request.tool_choice);
    if(toolChoice !== null){
        body.tool_choice = toolChoice.value;
        if(!toolChoice.parallel) body.parallel_tool_calls = false;
    }

    if(Array.isArray(request.stop_sequences) && request.stop_sequences.length > 0) body.stop = request.stop_sequences;
    if(typeof request.temperature === 'number') body.temperature = request.temperature;
    if(typeof request.top_p === 'number') body.top_p = request.top_p;

    const effort = effortOf(request);
    if(effort !== null) body.reasoning_effort = effort;

    if(request.stream === true){
        body.stream = true;
        body.stream_options = { include_usage: true };
    }

    return { kind: 'ok', model: request.model, body };
};

export const stopReasonOf = (finishReason: string | null | undefined, hasToolUse: boolean): AnthropicStopReason => {
    if(finishReason === 'length') return 'max_tokens';
    if(finishReason === 'content_filter') return 'refusal';
    if(finishReason === 'tool_calls' || finishReason === 'function_call') return 'tool_use';
    if(hasToolUse) return 'tool_use';
    return 'end_turn';
};

export const anthropicUsageOf = (info: SseUsageInfo): AnthropicUsage => ({
    input_tokens: Math.max(0, info.inputTokens - info.cachedTokens),
    output_tokens: info.outputTokens,
    cache_read_input_tokens: info.cachedTokens,
    cache_creation_input_tokens: 0
});

const parseInput = (raw: string | undefined): unknown => {
    if(typeof raw !== 'string' || raw.trim() === '') return {};
    try{
        return JSON.parse(raw);
    }catch{
        return {};
    }
};

const toolBlockOf = (call: CompletionToolCall): AnthropicToolUseBlock => ({
    type: 'tool_use',
    id: call.id ?? `toolu_${randomUUID()}`,
    name: call.function?.name ?? '',
    input: parseInput(call.function?.arguments)
});

const thinkingBlockOf = (text: string): AnthropicThinkingBlock => ({
    type: 'thinking',
    thinking: text,
    signature: ''
});

export const translateResponse = (payload: CompletionResponse, thinking: boolean): { id: string; content: AnthropicResponseBlock[]; stop_reason: AnthropicStopReason; usage: AnthropicUsage } => {
    const id = `msg_${payload.id ?? randomUUID()}`;
    const choice = payload.choices?.[0];
    const message = choice?.message;
    const content: AnthropicResponseBlock[] = [];
    const reasoning = message?.reasoning_content ?? message?.reasoning ?? null;

    if(thinking && typeof reasoning === 'string' && reasoning !== '') content.push(thinkingBlockOf(reasoning));
    if(typeof message?.content === 'string' && message.content !== '') content.push({ type: 'text', text: message.content });

    const calls = message?.tool_calls ?? [];
    for(const call of calls) content.push(toolBlockOf(call));

    const usage = payload.usage;
    const promptTokens = usage?.prompt_tokens ?? 0;
    const cachedTokens = usage?.prompt_tokens_details?.cached_tokens ?? 0;

    return {
        id,
        content,
        stop_reason: stopReasonOf(choice?.finish_reason, calls.length > 0),
        usage: {
            input_tokens: Math.max(0, promptTokens - cachedTokens),
            output_tokens: usage?.completion_tokens ?? 0,
            cache_read_input_tokens: cachedTokens,
            cache_creation_input_tokens: 0
        }
    };
};

export const openAiTokensOf = (usage: CompletionUsage | undefined): { inputTokens: number; cachedTokens: number; outputTokens: number } => ({
    inputTokens: usage?.prompt_tokens ?? 0,
    cachedTokens: usage?.prompt_tokens_details?.cached_tokens ?? 0,
    outputTokens: usage?.completion_tokens ?? 0
});

export const countTokensOf = (request: AnthropicMessagesRequest): AnthropicTokenCount => {
    const chars = JSON.stringify(request.system ?? '').length
        + JSON.stringify(request.messages ?? []).length
        + JSON.stringify(request.tools ?? []).length;

    return { input_tokens: estimatedTokens(chars) };
};

export const errorTypeOf = (status: number): AnthropicErrorType => {
    if(status === 400) return 'invalid_request_error';
    if(status === 401) return 'authentication_error';
    if(status === 402) return 'billing_error';
    if(status === 403) return 'permission_error';
    if(status === 404) return 'not_found_error';
    if(status === 413) return 'request_too_large';
    if(status === 429) return 'rate_limit_error';
    if(status === 503 || status === 529) return 'overloaded_error';
    return 'api_error';
};

export const anthropicError = (status: number, message: string): { status: number; body: AnthropicErrorBody } => {
    const type = errorTypeOf(status);
    return {
        status,
        body: {
            type: 'error',
            error: { type, message }
        }
    };
};

export const errorEnvelopeOf = (status: number, message: string): AnthropicErrorBody => anthropicError(status, message).body;
