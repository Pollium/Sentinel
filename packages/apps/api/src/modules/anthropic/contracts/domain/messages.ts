import { ChatCompletionRequest } from '@/modules/chat/contracts/domain/completion';

export type AnthropicErrorType =
    | 'invalid_request_error'
    | 'authentication_error'
    | 'billing_error'
    | 'permission_error'
    | 'not_found_error'
    | 'request_too_large'
    | 'rate_limit_error'
    | 'api_error'
    | 'overloaded_error';

export interface AnthropicErrorBody{
    type: 'error';
    error: {
        type: AnthropicErrorType;
        message: string;
    };
}

export interface AnthropicTextBlock{
    type: 'text';
    text: string;
}

export type AnthropicImageSource =
    | { type: 'base64'; media_type: string; data: string }
    | { type: 'url'; url: string };

export interface AnthropicImageBlock{
    type: 'image';
    source: AnthropicImageSource;
}

export interface AnthropicToolUseBlock{
    type: 'tool_use';
    id: string;
    name: string;
    input: unknown;
}

export interface AnthropicToolResultBlock{
    type: 'tool_result';
    tool_use_id: string;
    content?: string | AnthropicWireBlock[];
    is_error?: boolean;
}

export interface AnthropicThinkingBlock{
    type: 'thinking';
    thinking: string;
    signature: string;
}

export interface AnthropicWireBlock{
    type?: unknown;
    text?: unknown;
    id?: unknown;
    name?: unknown;
    input?: unknown;
    tool_use_id?: unknown;
    content?: unknown;
    source?: unknown;
    [field: string]: unknown;
}

export interface AnthropicRequestMessage{
    role: string;
    content: string | AnthropicWireBlock[];
}

export interface AnthropicTool{
    name?: string;
    description?: string;
    input_schema?: unknown;
    type?: string;
}

export type AnthropicToolChoice =
    | { type: 'auto'; disable_parallel_tool_use?: boolean }
    | { type: 'any'; disable_parallel_tool_use?: boolean }
    | { type: 'none' }
    | { type: 'tool'; name: string; disable_parallel_tool_use?: boolean };

export interface AnthropicThinkingConfig{
    type: string;
    budget_tokens?: number;
}

export interface AnthropicMessagesRequest{
    model?: string;
    max_tokens?: number;
    messages?: AnthropicRequestMessage[];
    system?: string | AnthropicWireBlock[];
    tools?: AnthropicTool[];
    tool_choice?: AnthropicToolChoice;
    stop_sequences?: string[];
    temperature?: number;
    top_p?: number;
    stream?: boolean;
    thinking?: AnthropicThinkingConfig;
    output_config?: {
        effort?: string;
    };
}

export type AnthropicStopReason = 'end_turn' | 'max_tokens' | 'stop_sequence' | 'tool_use' | 'refusal';

export interface AnthropicUsage{
    input_tokens: number;
    output_tokens: number;
    cache_read_input_tokens: number;
    cache_creation_input_tokens: number;
}

export type AnthropicResponseBlock = AnthropicTextBlock | AnthropicThinkingBlock | AnthropicToolUseBlock;

export interface AnthropicMessageResponse{
    id: string;
    type: 'message';
    role: 'assistant';
    model: string;
    content: AnthropicResponseBlock[];
    stop_reason: AnthropicStopReason;
    stop_sequence: null;
    usage: AnthropicUsage;
}

export interface AnthropicMessageStart{
    id: string;
    type: 'message';
    role: 'assistant';
    model: string;
    content: AnthropicResponseBlock[];
    stop_reason: null;
    stop_sequence: null;
    usage: AnthropicUsage;
}

export interface AnthropicTokenCount{
    input_tokens: number;
}

export interface AnthropicContentBlockStart{
    type: 'content_block_start';
    index: number;
    content_block: AnthropicResponseBlock | AnthropicThinkingBlock;
}

export interface AnthropicContentBlockDelta{
    type: 'content_block_delta';
    index: number;
    delta:
        | { type: 'text_delta'; text: string }
        | { type: 'input_json_delta'; partial_json: string }
        | { type: 'thinking_delta'; thinking: string };
}

export interface AnthropicMessageDelta{
    type: 'message_delta';
    delta: {
        stop_reason: AnthropicStopReason;
        stop_sequence: null;
    };
    usage: AnthropicUsage;
}

export type AnthropicStreamEvent =
    | { type: 'message_start'; message: AnthropicMessageStart }
    | AnthropicContentBlockStart
    | AnthropicContentBlockDelta
    | { type: 'content_block_stop'; index: number }
    | AnthropicMessageDelta
    | { type: 'message_stop' }
    | { type: 'ping' }
    | AnthropicErrorBody;

export type TranslatedRequest =
    | { kind: 'ok'; model: string; body: ChatCompletionRequest }
    | { kind: 'invalid'; message: string };
