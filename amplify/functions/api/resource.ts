import { defineFunction } from '@aws-amplify/backend';

/** Core resolver: reports, dispatch, offers, jobs, bed holds, manager updates, trust, SOS, feedback, community, drives, admin. */
export const api = defineFunction({
  name: 'api',
  entry: './handler.ts',
  resourceGroupName: 'data',
  timeoutSeconds: 30,
  memoryMB: 1024,
  runtime: 20,
  environment: {
    AI_ENABLED: process.env.AI_ENABLED ?? 'false',
    BEDROCK_MODEL_LITE: 'amazon.nova-lite-v1:0',
    BEDROCK_MODEL_PRO: 'amazon.nova-pro-v1:0',
    SES_FROM_EMAIL: process.env.SES_FROM_EMAIL ?? 'rsk.kris.07@gmail.com',
    DEMO_MODE: process.env.DEMO_MODE ?? 'true',
  },
});
