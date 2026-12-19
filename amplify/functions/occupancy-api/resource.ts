import { defineFunction } from '@aws-amplify/backend';

/** REST: POST /shelters/{id}/occupancy with a per-shelter API key (stored hashed). */
export const occupancyApi = defineFunction({ name: 'occupancy-api', entry: './handler.ts', resourceGroupName: 'data', timeoutSeconds: 15, runtime: 20 });
