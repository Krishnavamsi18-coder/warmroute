import { defineFunction } from '@aws-amplify/backend';

/** Mondays 09:00 IST (03:30 UTC) + manual "Generate now". */
export const weeklyReport = defineFunction({
  name: 'weekly-report', entry: './handler.ts', resourceGroupName: 'data', timeoutSeconds: 120, memoryMB: 1024, runtime: 20,
  schedule: '30 3 ? * 2 *',
  environment: {
    AI_ENABLED: process.env.AI_ENABLED ?? 'false',
    BEDROCK_MODEL_PRO: 'amazon.nova-pro-v1:0',
    SES_FROM_EMAIL: process.env.SES_FROM_EMAIL ?? 'rsk.kris.07@gmail.com',
    AUTHORITY_REPORT_EMAILS: process.env.AUTHORITY_REPORT_EMAILS ?? 'rsk.kris.07@gmail.com',
  },
});
