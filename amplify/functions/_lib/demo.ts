import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda';

const lambda = new LambdaClient({ region: 'us-east-1' });

/** In DEMO_MODE, make sure the autopilot for simulated officers is running (async, never blocks the caller). */
export async function kickAutopilot() {
  if (process.env.DEMO_MODE !== 'true' || !process.env.SEED_FUNCTION_NAME) return;
  try {
    await lambda.send(new InvokeCommand({ FunctionName: process.env.SEED_FUNCTION_NAME, InvocationType: 'Event', Payload: Buffer.from(JSON.stringify({ action: 'ensureAutopilot' })) }));
  } catch (e) {
    console.warn('autopilot kick failed', (e as Error).message);
  }
}
