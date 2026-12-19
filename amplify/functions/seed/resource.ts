import { defineFunction } from '@aws-amplify/backend';

/** Seeds simulated data and runs demo-mode scripts. Invoked by `npm run seed` and by the admin demo panel. */
export const seed = defineFunction({
  name: 'seed', entry: './handler.ts', resourceGroupName: 'data', timeoutSeconds: 900, memoryMB: 1024, runtime: 20,
  environment: { SES_FROM_EMAIL: process.env.SES_FROM_EMAIL ?? 'rsk.kris.07@gmail.com', DEMO_MODE: process.env.DEMO_MODE ?? 'true', AI_ENABLED: process.env.AI_ENABLED ?? 'false' },
});
