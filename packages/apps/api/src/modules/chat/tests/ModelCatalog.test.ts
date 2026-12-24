import { useApp } from '@tests/harness';
import { CLIENT_SECRET, pricedModel, seedApiKey, seedProvider } from '@tests/seed';
import { describe, expect, it } from 'vitest';

describe('chat model catalog', () => {
    const ctx = useApp();
    const read = (secret = CLIENT_SECRET) => ctx.app.inject({
        method: 'GET',
        url: '/v1/models',
        headers: { authorization: `Bearer ${secret}` }
    });

    it('requires a live client key', async () => {
        expect((await read()).statusCode).toBe(401);
        const key = await seedApiKey();
        key.isActive = false;
        await key.save();
        expect((await read()).json()).toEqual({ error: 'ApiKey::Unauthorized' });
        const anonymous = await ctx.app.inject({ method: 'GET', url: '/v1/models' });
        expect(anonymous.statusCode).toBe(401);
        expect(anonymous.headers['cache-control']).toBe('private, no-store');
    });

    it('lists public chat IDs and metadata without upstream secrets', async () => {
        await seedApiKey();
        await seedProvider('chat', {
            models: [pricedModel('public-model', {
                label: 'Public model',
                inputPricePerMillion: 2,
                cachedInputPricePerMillion: 0.2,
                outputPricePerMillion: 10,
                reasoning: 'thinking',
                reasoningDefault: 'medium',
                reasoningReserve: 8192,
                contextWindow: 128000,
                supportsImages: true
            })],
            modelMap: { 'public-model': 'private-upstream-model' }
        });
        const res = await read();
        expect(res.statusCode).toBe(200);
        expect(res.headers['cache-control']).toBe('private, no-store');
        expect(res.json()).toEqual({
            object: 'list',
            data: [{
                object: 'model', id: 'public-model', created: 0, owned_by: 'sentinel',
                label: 'Public model', inputPricePerMillion: 2, cachedInputPricePerMillion: 0.2,
                outputPricePerMillion: 10, reasoning: 'thinking', reasoningDefault: 'medium',
                reasoningReserve: 8192, contextWindow: 128000, supportsImages: true
            }]
        });
        expect(res.body).not.toContain('private-upstream-model');
        expect(res.body).not.toContain('upstream.test');
        expect(res.body).not.toContain('sk-test');
    });

    it('deduplicates deterministically, sorts and excludes other kinds and inactive providers', async () => {
        await seedApiKey();
        await seedProvider('chat', {
            id: '00000000-0000-0000-0000-000000000001',
            models: [pricedModel('z'), pricedModel('a', { inputPricePerMillion: 1 })]
        });
        await seedProvider('chat', {
            id: '00000000-0000-0000-0000-000000000002',
            models: [pricedModel('a', { inputPricePerMillion: 9 }), pricedModel('b')]
        });
        await seedProvider('chat', { isActive: false, models: [pricedModel('inactive')] });
        await seedProvider('voice', { models: [pricedModel('voice')] });
        await seedProvider('search', { models: [pricedModel('search')] });
        const res = await read();
        expect(res.json().data.map((model: { id: string }) => model.id)).toEqual(['a', 'b', 'z']);
        expect(res.json().data[0].inputPricePerMillion).toBe(1);
    });

    it('returns an empty list when there are no active chat models', async () => {
        await seedApiKey();
        expect((await read()).json()).toEqual({ object: 'list', data: [] });
    });

    it('accepts an Anthropic client key in x-api-key', async () => {
        await seedApiKey();
        await seedProvider('chat', { models: [pricedModel('claude-sonnet-4-5')] });

        const res = await ctx.app.inject({
            method: 'GET',
            url: '/v1/models',
            headers: { 'x-api-key': CLIENT_SECRET }
        });

        expect(res.statusCode).toBe(200);
        expect(res.json().data.map((model: { id: string }) => model.id)).toEqual(['claude-sonnet-4-5']);
    });
});
