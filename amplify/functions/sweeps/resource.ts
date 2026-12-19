import { defineFunction } from '@aws-amplify/backend';

/** Every minute: offer timeouts, escalation re-dispatch, bed-hold expiry, stale officers. */
export const sweeps = defineFunction({
  name: 'sweeps', entry: './handler.ts', resourceGroupName: 'data', timeoutSeconds: 55, memoryMB: 1024, runtime: 20,
  schedule: 'every 1m',
  environment: { DEMO_MODE: process.env.DEMO_MODE ?? 'true' },
});
