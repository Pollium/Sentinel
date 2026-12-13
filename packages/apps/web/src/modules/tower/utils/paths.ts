export const providerPath = (id: string): string => `/providers/${id}`;

export const vendorPath = (key: string): string => `/providers/vendors/${encodeURIComponent(key)}`;

export const modelPath = (model: string): string => `/models/${encodeURIComponent(model)}`;

export const keyPath = (id: string): string => `/keys/${id}`;
