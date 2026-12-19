import { defineAuth, secret } from '@aws-amplify/backend';
import { postConfirmation } from '../functions/post-confirmation/resource';

export const ROLE_GROUPS = ['CITIZEN', 'OFFICER', 'SHELTER_MANAGER', 'DONOR', 'AUTHORITY', 'ADMIN'] as const;

// Callback / logout URLs. The Amplify Hosting URL is appended via APP_URL (set in the Hosting env vars).
const appUrls = [
  'http://localhost:5173/',
  ...(process.env.APP_URL ? process.env.APP_URL.split(',').map((u) => u.trim()).filter(Boolean) : []),
];

// Google is wired in only when GOOGLE_AUTH=on at deploy time, so the backend can deploy before the
// Google client secret has been stored (see DECISIONS.md #21).
const googleEnabled = process.env.GOOGLE_AUTH === 'on';

export const auth = defineAuth({
  loginWith: {
    email: true,
    ...(googleEnabled
      ? {
          externalProviders: {
            google: {
              clientId: secret('GOOGLE_CLIENT_ID'),
              clientSecret: secret('GOOGLE_CLIENT_SECRET'),
              scopes: ['email', 'profile', 'openid'],
              attributeMapping: { email: 'email', fullname: 'name' },
            },
            callbackUrls: appUrls,
            logoutUrls: appUrls,
          },
        }
      : {}),
  },
  userAttributes: {
    fullname: { required: false, mutable: true },
  },
  groups: [...ROLE_GROUPS],
  triggers: { postConfirmation },
  access: (allow) => [
    allow.resource(postConfirmation).to(['addUserToGroup']),
    // Data-stack functions (chooseRole, api, seed) get Cognito permissions in backend.ts to avoid a stack cycle.
  ],
});
