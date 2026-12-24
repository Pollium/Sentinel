import { ChatCompletionRequest } from '../contracts/domain/completion';
import { completionCeiling } from './CompletionCeiling';
import ProviderExecutor, { ExecutionPlan, StreamExecution } from '@/modules/providers/services/proxy/ProviderExecutor';

const REJECTED_CEILING_STATUS = 400;

export const runStreamWithCeiling = async (executor: ProviderExecutor, plan: ExecutionPlan, body: ChatCompletionRequest): Promise<StreamExecution> => {
    const execution = await executor.runStream(plan);

    if(execution.response.status !== REJECTED_CEILING_STATUS) return execution;

    const rejection = Buffer.from(await execution.response.arrayBuffer());
    const { provider } = execution;

    if(!completionCeiling.rejected(provider.id, body, rejection)){
        return { provider, response: new Response(rejection, execution.response) };
    }

    completionCeiling.remember(provider.id);
    plan.log.info({ provider: provider.name }, 'gateway retrying the ceiling as max_completion_tokens');
    return executor.runStream({ ...plan, providers: [provider] });
};
