import { defineFunction, secret } from '@aws-amplify/backend';

export const chooseRole = defineFunction({
  name: 'choose-role',
  resourceGroupName: 'data',
  environment: {
    AUTHORITY_INVITE_CODE: secret('AUTHORITY_INVITE_CODE'),
  },
});
