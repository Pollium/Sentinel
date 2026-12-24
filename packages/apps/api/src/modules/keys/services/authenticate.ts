import ApiKey from '../models/ApiKey';
import { hashOf } from '../utils/key-secret';
import { ApiKeyError } from '../contracts/domain/errors';
import { IncomingHttpHeaders } from 'node:http';

export interface AuthShape{
    header: string;
    prefix: string | null;
}

export const BEARER_AUTH: AuthShape = { header: 'authorization', prefix: 'Bearer' };
export const TOKEN_AUTH: AuthShape = { header: 'authorization', prefix: 'Token' };
export const SUBSCRIPTION_AUTH: AuthShape = { header: 'x-subscription-token', prefix: null };
export const API_KEY_AUTH: AuthShape = { header: 'x-api-key', prefix: null };
export const BEARER_OR_API_KEY_AUTH: AuthShape[] = [BEARER_AUTH, API_KEY_AUTH];

const credentialOf = (headers: IncomingHttpHeaders, shape: AuthShape): string | null => {
    const value = headers[shape.header];
    if(typeof value !== 'string') return null;

    if(shape.prefix === null) return value;

    const prefix = `${shape.prefix} `;
    if(!value.startsWith(prefix)) return null;

    return value.slice(prefix.length);
};

export const authenticateClient = async (headers: IncomingHttpHeaders, shape: AuthShape | AuthShape[]): Promise<ApiKey> => {
    const shapes = Array.isArray(shape) ? shape : [shape];
    const secret = shapes.map((candidate) => credentialOf(headers, candidate)).find((value) => value !== null);
    if(secret === undefined) throw ApiKeyError.Unauthorized();

    const key = await ApiKey.findOneBy({
        keyHash: hashOf(secret),
        isActive: true
    });

    if(key === null) throw ApiKeyError.Unauthorized();
    return key;
};
