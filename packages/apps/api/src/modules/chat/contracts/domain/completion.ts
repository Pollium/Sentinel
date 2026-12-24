export interface ChatCompletionRequest{
    model: string;
    stream?: boolean;
    [field: string]: unknown;
}

export type ChatContentPart =
    | { type: 'text'; text: string }
    | { type: 'image_url'; image_url: { url: string } };

export interface ChatToolCall{
    id: string;
    type: 'function';
    function: {
        name: string;
        arguments: string;
    };
}

export interface ChatMessage{
    role: 'system' | 'user' | 'assistant' | 'tool';
    content: string | ChatContentPart[] | null;
    tool_calls?: ChatToolCall[];
    tool_call_id?: string;
}

interface PromptTokensDetails{
    cached_tokens?: number;
}

export interface CompletionUsage{
    prompt_tokens?: number;
    completion_tokens?: number;
    prompt_tokens_details?: PromptTokensDetails | null;
}

export interface CompletionToolCall{
    index?: number;
    id?: string;
    type?: string;
    function?: {
        name?: string;
        arguments?: string;
    };
}

export interface CompletionDelta{
    role?: string | null;
    content?: string | null;
    reasoning_content?: string | null;
    reasoning?: string | null;
    tool_calls?: CompletionToolCall[] | null;
}

interface CompletionChoice{
    index?: number;
    delta?: CompletionDelta | null;
    finish_reason?: string | null;
}

export interface CompletionChunk{
    id?: string;
    model?: string;
    usage?: CompletionUsage | null;
    choices?: CompletionChoice[] | null;
    error?: {
        message?: string;
    } | null;
}

interface CompletionMessage{
    role?: string | null;
    content?: string | null;
    reasoning_content?: string | null;
    reasoning?: string | null;
    tool_calls?: CompletionToolCall[] | null;
}

interface CompletionResultChoice{
    index?: number;
    message?: CompletionMessage | null;
    finish_reason?: string | null;
}

export interface CompletionResponse{
    id?: string;
    model?: string;
    choices?: CompletionResultChoice[] | null;
    usage?: CompletionUsage;
}
