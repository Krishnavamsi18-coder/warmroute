import { defineFunction } from '@aws-amplify/backend';

export const speech = defineFunction({ name: 'speech', entry: './handler.ts', resourceGroupName: 'data', timeoutSeconds: 15, runtime: 20 });
