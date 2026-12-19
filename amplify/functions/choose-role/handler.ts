import type { Schema } from '../../data/resource';
import {
  CognitoIdentityProviderClient,
  AdminAddUserToGroupCommand,
  AdminListGroupsForUserCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { env } from '$amplify/env/choose-role';

const cognito = new CognitoIdentityProviderClient();

type Handler = Schema['chooseRole']['functionHandler'];

/**
 * Onboarding role choice.
 * - CITIZEN: already in the group from post-confirmation; ensures it (covers federated edge cases).
 * - DONOR: self-select, added immediately.
 * - AUTHORITY: invite code required.
 * - OFFICER / SHELTER_MANAGER: never granted here; they become PENDING applications reviewed by an admin.
 */
export const handler: Handler = async (event) => {
  const identity = event.identity as { username?: string; sub?: string } | undefined;
  const username = identity?.username;
  if (!username) throw new Error('Not signed in');
  const { role, inviteCode } = event.arguments;
  const UserPoolId = env.AMPLIFY_AUTH_USERPOOL_ID;

  const add = (GroupName: string) =>
    cognito.send(new AdminAddUserToGroupCommand({ UserPoolId, Username: username, GroupName }));

  await add('CITIZEN');

  let granted: string[] = ['CITIZEN'];
  let status: 'GRANTED' | 'PENDING' | 'REJECTED' = 'GRANTED';
  let message = 'ok';

  if (role === 'DONOR') {
    await add('DONOR');
  } else if (role === 'AUTHORITY') {
    if (inviteCode && inviteCode.trim() === env.AUTHORITY_INVITE_CODE) {
      await add('AUTHORITY');
    } else {
      status = 'REJECTED';
      message = 'invalid_invite';
    }
  } else if (role === 'OFFICER' || role === 'SHELTER_MANAGER') {
    status = 'PENDING';
    message = 'application_required';
  }

  const groups = await cognito.send(new AdminListGroupsForUserCommand({ UserPoolId, Username: username }));
  granted = (groups.Groups ?? []).map((g) => g.GroupName!).filter(Boolean);
  return { status, message, groups: granted };
};
