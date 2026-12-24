import { CompletionChunk } from '../contracts/domain/completion';

const CHARS_PER_TOKEN = 3.5;

export const estimatedTokens = (chars: number): number => Math.ceil(chars / CHARS_PER_TOKEN);

export interface SseUsageInfo{
    inputTokens: number;
    cachedTokens: number;
    outputTokens: number;
    reported: boolean;
    streamedChars: number;
}

export const emptyUsageInfo = (): SseUsageInfo => ({
    inputTokens: 0,
    cachedTokens: 0,
    outputTokens: 0,
    reported: false,
    streamedChars: 0
});

export const absorbChunk = (info: SseUsageInfo, chunk: CompletionChunk) => {
    for(const choice of chunk.choices ?? []){
        const delta = choice.delta;
        info.streamedChars += (delta?.content?.length ?? 0) + (delta?.reasoning_content?.length ?? 0) + (delta?.reasoning?.length ?? 0);
    }

    if(chunk.usage === undefined || chunk.usage === null) return;

    info.reported = true;
    info.inputTokens = chunk.usage.prompt_tokens ?? info.inputTokens;
    info.outputTokens = chunk.usage.completion_tokens ?? info.outputTokens;
    info.cachedTokens = chunk.usage.prompt_tokens_details?.cached_tokens ?? info.cachedTokens;
};

const parsePayload = (payload: string): CompletionChunk | null => {
    try{
        return JSON.parse(payload) as CompletionChunk;
    }catch{
        return null;
    }
};

export const tapSseUsage = (source: ReadableStream<Uint8Array>): {
    stream: ReadableStream<Uint8Array>;
    info: SseUsageInfo;
} => {
    const info = emptyUsageInfo();
    const decoder = new TextDecoder();
    let buffer = '';

    const scan = () => {
        const cutoff = buffer.lastIndexOf('\n');
        if(cutoff === -1) return;

        const complete = buffer.slice(0, cutoff);
        buffer = buffer.slice(cutoff + 1);

        for(const rawLine of complete.split('\n')){
            const line = rawLine.trim();
            if(!line.startsWith('data:')) continue;

            const payload = line.slice('data:'.length).trim();
            if(payload === '' || payload === '[DONE]') continue;

            const chunk = parsePayload(payload);
            if(chunk !== null) absorbChunk(info, chunk);
        }
    };

    const stream = source.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller){
            controller.enqueue(chunk);
            buffer += decoder.decode(chunk, { stream: true });
            scan();
        },
        flush(){
            buffer += decoder.decode();
            scan();
        }
    }));

    return {
        stream,
        info
    };
};
