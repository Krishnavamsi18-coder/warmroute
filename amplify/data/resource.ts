import { type ClientSchema, a, defineData } from '@aws-amplify/backend';
import { chooseRole } from '../functions/choose-role/resource';

const schema = a.schema({
  RoleChoice: a.enum(['CITIZEN', 'OFFICER', 'SHELTER_MANAGER', 'DONOR', 'AUTHORITY']),

  ChooseRoleResult: a.customType({
    status: a.string().required(),
    message: a.string(),
    groups: a.string().array(),
  }),

  chooseRole: a
    .mutation()
    .arguments({ role: a.ref('RoleChoice').required(), inviteCode: a.string() })
    .returns(a.ref('ChooseRoleResult'))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(chooseRole)),

  EmergencyContact: a.customType({ name: a.string(), email: a.email() }),

  UserProfile: a
    .model({
      id: a.id().required(), // = Cognito sub
      owner: a.string(),
      displayName: a.string(),
      preferredLanguage: a.enum(['en', 'hi']),
      roles: a.string().array(),
      requestedRole: a.string(),
      emergencyContacts: a.ref('EmergencyContact').array(),
      trustScore: a.integer().default(60),
      falseReportCount30d: a.integer().default(0),
      verifiedReportStreak: a.integer().default(0),
      priorityTier: a.enum(['normal', 'low', 'honor']),
      honorBadges: a.string().array(),
      warmthPoints: a.integer().default(0),
      mohalla: a.string(),
    })
    .authorization((allow) => [
      allow.owner().to(['create', 'read', 'update']),
      allow.group('ADMIN'),
    ]),
});

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: {
    defaultAuthorizationMode: 'userPool',
  },
});
