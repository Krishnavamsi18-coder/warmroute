import { defineAuth, secret } from '@aws-amplify/backend';
import { postConfirmation } from '../functions/post-confirmation/resource';
import { chooseRole } from '../functions/choose-role/resource';

export const ROLE_GROUPS = ['CITIZEN', 'OFFICER', 'SHELTER_MANAGER', 'DONOR', 'AUTHORITY', 'ADMIN'] as const;

// Callback / logout URLs. The Amplify Hosting URL is appended via APP_URL (set in the Hosting env vars).
const appUrls = ['http://localhost:5173/', ...(process.env.APP_URL ? [process.env.APP_URL] : [])];

export const auth = defineAuth({
  loginWith: {
    email: true,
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
  },
  userAttributes: {
    fullname: { required: false, mutable: true },
  },
  groups: [...ROLE_GROUPS],
  triggers: { postConfirmation },
  access: (allow) => [
    allow.resource(postConfirmation).to(['addUserToGroup']),
    allow.resource(chooseRole).to(['addUserToGroup', 'listGroupsForUser']),
  ],
});
