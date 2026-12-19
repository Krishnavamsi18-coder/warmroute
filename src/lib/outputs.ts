const found = import.meta.glob('../../amplify_outputs.json', { eager: true, import: 'default' });
const outputs = (Object.values(found)[0] ?? {}) as { custom?: Record<string, unknown> };
export const custom = (outputs.custom ?? {}) as {
  region?: string; locationApiKey?: string; mapStyle?: string; occupancyApiUrl?: string; aiEnabled?: boolean; googleEnabled?: boolean;
};
