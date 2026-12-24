import { TOKEN_AUTH } from '@/modules/keys/services/authenticate';
import { bufferedProxyHandler } from '@/modules/providers/services/proxy/buffered-proxy';

const modelOf = (url: string): string => {
    return new URL(`http://gateway${url}`).searchParams.get('model') ?? 'voice';
};

export const voiceProxyHandler = bufferedProxyHandler({
    kind: 'voice',
    ingress: TOKEN_AUTH,
    providerAuth: (apiKey) => ({ authorization: `Token ${apiKey}` }),
    modelOf
});
