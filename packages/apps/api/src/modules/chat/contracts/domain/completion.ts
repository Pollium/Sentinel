export interface ChatCompletionRequest{
    model: string;
    stream?: boolean;
    [field: string]: unknown;
}

interface PromptTokensDetails{
    cached_tokens?: number;
}

export interface CompletionUsage{
    prompt_tokens?: number;
    completion_tokens?: number;
    prompt_tokens_details?: PromptTokensDetails | null;
}

interface CompletionDelta{
    content?: string | null;
    reasoning_content?: string | null;
    reasoning?: string | null;
}

interface CompletionChoice{
    delta?: CompletionDelta | null;
}

export interface CompletionChunk{
    usage?: CompletionUsage | null;
    choices?: CompletionChoice[] | null;
}
