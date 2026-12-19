import { defineFunction } from '@aws-amplify/backend';

/** language-tools (translate, classify), shelter-update parser, triage, drive planner, verification, AI status. */
export const ai = defineFunction({
  name: 'ai',
  entry: './handler.ts',
  resourceGroupName: 'data',
  timeoutSeconds: 60,
  memoryMB: 1024,
  runtime: 20,
  environment: {
    AI_ENABLED: process.env.AI_ENABLED ?? 'false',
    BEDROCK_MODEL_LITE: 'amazon.nova-lite-v1:0',
    BEDROCK_MODEL_PRO: 'amazon.nova-pro-v1:0',
    SES_FROM_EMAIL: process.env.SES_FROM_EMAIL ?? 'rsk.kris.07@gmail.com',
  },
});
