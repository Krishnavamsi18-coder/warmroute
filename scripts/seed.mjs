// npm run seed — invokes the deployed seed Lambda (name from amplify_outputs.json) to create simulated data.
import { readFileSync, writeFileSync } from 'node:fs';
import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda';

const outputs = JSON.parse(readFileSync('amplify_outputs.json', 'utf8'));
const fn = outputs.custom?.seedFunctionName;
if (!fn) throw new Error('seedFunctionName missing from amplify_outputs.json — deploy the backend first.');
const action = process.argv[2] ?? 'seed';
console.log(`Invoking ${fn} (${action}) … this takes about 1–2 minutes.`);
const client = new LambdaClient({ region: outputs.custom.region ?? 'us-east-1', requestHandler: { requestTimeout: 900_000 } });
const r = await client.send(new InvokeCommand({ FunctionName: fn, Payload: Buffer.from(JSON.stringify({ action })) }));
const body = Buffer.from(r.Payload ?? []).toString();
writeFileSync('seed-result.json', body);
console.log(body);
