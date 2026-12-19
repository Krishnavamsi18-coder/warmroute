import { defineFunction } from '@aws-amplify/backend';

/** Daily 18:00 IST (12:30 UTC): Open-Meteo minimum → cold-night mode + notifications. */
export const coldNight = defineFunction({
  name: 'cold-night', entry: './handler.ts', resourceGroupName: 'data', timeoutSeconds: 60, runtime: 20,
  schedule: '30 12 * * ? *',
});
