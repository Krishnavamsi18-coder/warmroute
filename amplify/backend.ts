import { defineBackend } from '@aws-amplify/backend';
import { Duration, Names, Stack } from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as location from 'aws-cdk-lib/aws-location';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as subs from 'aws-cdk-lib/aws-sns-subscriptions';
import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as cwActions from 'aws-cdk-lib/aws-cloudwatch-actions';
import * as cr from 'aws-cdk-lib/custom-resources';
import type { IFunction } from 'aws-cdk-lib/aws-lambda';
import { auth } from './auth/resource';
import { data } from './data/resource';
import { storage } from './storage/resource';
import { postConfirmation } from './functions/post-confirmation/resource';
import { chooseRole } from './functions/choose-role/resource';
import { api } from './functions/api/resource';
import { ai } from './functions/ai/resource';
import { speech } from './functions/speech/resource';
import { sweeps } from './functions/sweeps/resource';
import { coldNight } from './functions/cold-night/resource';
import { weeklyReport } from './functions/weekly-report/resource';
import { occupancyApi } from './functions/occupancy-api/resource';
import { seed } from './functions/seed/resource';

const backend = defineBackend({
  auth, data, storage, postConfirmation, chooseRole, api, ai, speech, sweeps, coldNight, weeklyReport, occupancyApi, seed,
});

const REGION = 'us-east-1';
const CONTROL_ROOM_EMAIL = process.env.CONTROL_ROOM_EMAIL ?? 'rsk.kris.07@gmail.com';

const fns = {
  api: backend.api.resources.lambda,
  ai: backend.ai.resources.lambda,
  speech: backend.speech.resources.lambda,
  sweeps: backend.sweeps.resources.lambda,
  coldNight: backend.coldNight.resources.lambda,
  weeklyReport: backend.weeklyReport.resources.lambda,
  occupancyApi: backend.occupancyApi.resources.lambda,
  seed: backend.seed.resources.lambda,
};
const allow = (fn: IFunction, actions: string[], resources: string[]) =>
  fn.addToRolePolicy(new iam.PolicyStatement({ actions, resources }));
const env = (fn: IFunction, k: string, v: string) => (fn as unknown as { addEnvironment: (k: string, v: string) => void }).addEnvironment(k, v);

// ── Cognito + S3 for data-stack functions, granted here (not via defineAuth/defineStorage access) so the
//    dependency only points data → auth/storage and never back (avoids a nested-stack cycle).
const userPool = backend.auth.resources.userPool;
const chooseRoleFn = backend.chooseRole.resources.lambda;
allow(chooseRoleFn, ['cognito-idp:AdminAddUserToGroup', 'cognito-idp:AdminListGroupsForUser'], [userPool.userPoolArn]);
allow(fns.api, ['cognito-idp:AdminAddUserToGroup', 'cognito-idp:AdminListGroupsForUser', 'cognito-idp:AdminGetUser', 'cognito-idp:ListUsers'], [userPool.userPoolArn]);
allow(fns.seed, [
  'cognito-idp:AdminCreateUser', 'cognito-idp:AdminSetUserPassword', 'cognito-idp:AdminAddUserToGroup', 'cognito-idp:AdminGetUser',
  'cognito-idp:ListUsers', 'cognito-idp:AdminUpdateUserAttributes',
], [userPool.userPoolArn]);
for (const fn of [chooseRoleFn, fns.api, fns.seed]) env(fn, 'AMPLIFY_AUTH_USERPOOL_ID', userPool.userPoolId);

const bucket = backend.storage.resources.bucket;
for (const fn of [fns.api, fns.ai, fns.weeklyReport, fns.seed]) env(fn, 'WARMROUTE_FILES_BUCKET_NAME', bucket.bucketName);
allow(fns.api, ['s3:GetObject'], [bucket.arnForObjects('verification/*'), bucket.arnForObjects('posts/*'), bucket.arnForObjects('reports/*')]);
allow(fns.api, ['s3:DeleteObject'], [bucket.arnForObjects('posts/*')]);
allow(fns.ai, ['s3:GetObject'], [bucket.arnForObjects('verification/*')]);
allow(fns.weeklyReport, ['s3:GetObject', 's3:PutObject'], [bucket.arnForObjects('reports/*')]);
allow(fns.seed, ['s3:GetObject', 's3:PutObject'], [bucket.arnForObjects('verification/*'), bucket.arnForObjects('posts/*')]);

// ── DynamoDB TTL: exact report coordinates expire after 72 h; offers, codes, notifications and caches expire too.
for (const model of ['Report', 'HandoverSecret', 'Offer', 'Notification', 'LangCache']) {
  backend.data.resources.cfnResources.amplifyDynamoDbTables[model].timeToLiveAttribute = { attributeName: 'ttl', enabled: true };
}

// ── S3: verification documents auto-delete after 30 days; everything encrypted at rest (SSE-S3 default).
backend.storage.resources.cfnResources.cfnBucket.lifecycleConfiguration = {
  rules: [
    { id: 'verification-30d', prefix: 'verification/', expirationInDays: 30, status: 'Enabled' },
    { id: 'abort-mpu', abortIncompleteMultipartUpload: { daysAfterInitiation: 1 }, status: 'Enabled' },
  ],
};

// ── Amazon Location Service (v2): browser API key for tiles / places, IAM for Lambda route matrix.
const geoStack = backend.createStack('GeoStack');
const keyName = `wr-${Names.uniqueResourceName(geoStack, { maxLength: 60 })}`.slice(0, 90);
const apiKey = new location.CfnAPIKey(geoStack, 'BrowserKey', {
  keyName,
  description: 'WarmRoute browser key: map tiles, reverse geocode, autocomplete, routes',
  noExpiry: true,
  forceUpdate: true, // the key is in use; restriction changes need explicit confirmation
  restrictions: {
    allowActions: [
      // Map styles need descriptor + sprites + glyphs + tiles; key restrictions only accept 'geo-maps:*' for that.
      'geo-maps:*',
      'geo-places:ReverseGeocode', 'geo-places:Autocomplete', 'geo-places:GetPlace', 'geo-places:Suggest', 'geo-places:SearchText',
      'geo-routes:CalculateRoutes',
    ],
    allowResources: [
      `arn:aws:geo-maps:${REGION}::provider/default`,
      `arn:aws:geo-places:${REGION}::provider/default`,
      `arn:aws:geo-routes:${REGION}::provider/default`,
    ],
  },
});
const describeKey = new cr.AwsCustomResource(geoStack, 'DescribeBrowserKey', {
  onUpdate: {
    service: 'Location',
    action: 'describeKey',
    parameters: { KeyName: keyName },
    physicalResourceId: cr.PhysicalResourceId.of(`${keyName}-v1`),
  },
  policy: cr.AwsCustomResourcePolicy.fromSdkCalls({ resources: [apiKey.attrArn] }),
  installLatestAwsSdk: false,
});
describeKey.node.addDependency(apiKey);
const browserKey = describeKey.getResponseField('Key');

for (const fn of [fns.api, fns.sweeps, fns.seed, fns.ai]) {
  allow(fn, ['geo-routes:CalculateRouteMatrix', 'geo-routes:CalculateRoutes'], [`arn:aws:geo-routes:${REGION}::provider/default`]);
  allow(fn, ['geo-places:ReverseGeocode'], [`arn:aws:geo-places:${REGION}::provider/default`]);
}

// ── Notifications: SNS SOS topic (control room email) + ops alarm topic. No SMS (India DLT).
const notifStack = backend.createStack('NotificationsStack');
const sosTopic = new sns.Topic(notifStack, 'SosTopic', { displayName: 'WarmRoute SOS' });
sosTopic.addSubscription(new subs.EmailSubscription(CONTROL_ROOM_EMAIL));
const opsTopic = new sns.Topic(notifStack, 'OpsTopic', { displayName: 'WarmRoute ops alarms' });
opsTopic.addSubscription(new subs.EmailSubscription(CONTROL_ROOM_EMAIL));
for (const fn of [fns.api, fns.sweeps, fns.seed]) {
  sosTopic.grantPublish(fn);
  (fn as unknown as { addEnvironment: (k: string, v: string) => void }).addEnvironment('SOS_TOPIC_ARN', sosTopic.topicArn);
}

// ── SES (sandbox: verified identity only)
const sesArn = `arn:aws:ses:${REGION}:${Stack.of(notifStack).account}:identity/*`;
for (const fn of [fns.api, fns.ai, fns.weeklyReport, fns.coldNight, fns.sweeps, fns.seed]) allow(fn, ['ses:SendEmail', 'ses:SendRawEmail'], [sesArn]);

// ── Rekognition (face match, dignity face guard, moderation labels)
for (const fn of [fns.api, fns.ai, fns.seed]) {
  allow(fn, ['rekognition:CompareFaces', 'rekognition:DetectFaces', 'rekognition:DetectModerationLabels'], ['*']);
}

// ── Polly (Kajal neural, hi-IN / en-IN)
allow(fns.speech, ['polly:SynthesizeSpeech'], ['*']);

// ── Bedrock: in-Region Nova foundation models only (Free plan; no cross-Region inference profiles)
for (const fn of [fns.seed, fns.api, fns.sweeps]) {
  allow(fn, ['lambda:InvokeFunction'], [`arn:aws:lambda:${REGION}:${Stack.of(notifStack).account}:function:*seed*`]);
}
for (const fn of [fns.api, fns.sweeps]) {
  (fn as unknown as { addEnvironment: (k: string, v: string) => void }).addEnvironment('SEED_FUNCTION_NAME', fns.seed.functionName);
}

const novaArn = `arn:aws:bedrock:${REGION}::foundation-model/amazon.nova-*`;
for (const fn of [fns.ai, fns.weeklyReport, fns.api]) {
  allow(fn, ['bedrock:InvokeModel', 'bedrock:InvokeModelWithResponseStream'], [novaArn]);
}

// ── REST occupancy endpoint for shelters on other systems: POST /shelters/{id}/occupancy (x-shelter-key header)
const apiStack = backend.createStack('OccupancyApiStack');
const rest = new apigateway.RestApi(apiStack, 'OccupancyRestApi', {
  restApiName: 'warmroute-occupancy',
  description: 'Shelter occupancy updates with a per-shelter API key',
  deployOptions: { stageName: 'v1', throttlingRateLimit: 20, throttlingBurstLimit: 40 },
  defaultCorsPreflightOptions: { allowOrigins: apigateway.Cors.ALL_ORIGINS, allowMethods: ['POST', 'OPTIONS'], allowHeaders: ['content-type', 'x-shelter-key'] },
});
rest.root
  .addResource('shelters')
  .addResource('{id}')
  .addResource('occupancy')
  .addMethod('POST', new apigateway.LambdaIntegration(fns.occupancyApi));

// ── CloudWatch: alarm when Lambda error rate > 5 % over 5 minutes, plus a small ops dashboard.
const monStack = backend.createStack('MonitoringStack');
// Metric-math alarms allow at most 10 metrics → 5 functions × (errors, invocations).
const watched: [string, IFunction][] = [
  ['api', fns.api], ['ai', fns.ai], ['sweeps', fns.sweeps], ['weekly', fns.weeklyReport], ['occupancy', fns.occupancyApi],
];
const dashboardFns: IFunction[] = [...watched.map(([, f]) => f), fns.speech, fns.seed];
const usingMetrics: Record<string, cloudwatch.IMetric> = {};
watched.forEach(([n, fn], i) => {
  usingMetrics[`e${i}`] = fn.metricErrors({ period: Duration.minutes(5), statistic: 'Sum' });
  usingMetrics[`i${i}`] = fn.metricInvocations({ period: Duration.minutes(5), statistic: 'Sum' });
  void n;
});
const errSum = watched.map((_, i) => `e${i}`).join('+');
const invSum = watched.map((_, i) => `i${i}`).join('+');
const errorRate = new cloudwatch.MathExpression({
  expression: `IF((${invSum}) > 0, 100 * (${errSum}) / (${invSum}), 0)`,
  usingMetrics,
  period: Duration.minutes(5),
  label: 'Lambda error rate %',
});
const alarm = new cloudwatch.Alarm(monStack, 'LambdaErrorRate', {
  metric: errorRate,
  threshold: 5,
  evaluationPeriods: 1,
  comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
  treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
  alarmDescription: 'WarmRoute Lambda error rate above 5% in 5 minutes',
});
alarm.addAlarmAction(new cwActions.SnsAction(opsTopic));
const dash = new cloudwatch.Dashboard(monStack, 'OpsDashboard', { dashboardName: `WarmRoute-${Names.uniqueResourceName(monStack, { maxLength: 40 })}` });
dash.addWidgets(
  new cloudwatch.GraphWidget({ title: 'Lambda error rate %', left: [errorRate], width: 12 }),
  new cloudwatch.GraphWidget({ title: 'Invocations', left: dashboardFns.map((fn) => fn.metricInvocations()), width: 12 }),
  new cloudwatch.GraphWidget({ title: 'Duration p90', left: dashboardFns.map((fn) => fn.metricDuration({ statistic: 'p90' })), width: 12 }),
  new cloudwatch.AlarmWidget({ title: 'Error-rate alarm', alarm, width: 12 }),
);

backend.addOutput({
  custom: {
    region: REGION,
    locationApiKey: browserKey,
    mapStyle: 'Standard',
    occupancyApiUrl: rest.url,
    sosTopicArn: sosTopic.topicArn,
    aiEnabled: process.env.AI_ENABLED === 'true',
    googleEnabled: process.env.GOOGLE_AUTH === 'on',
    seedFunctionName: fns.seed.functionName,
  },
});
