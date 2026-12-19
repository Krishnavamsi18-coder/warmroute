import { defineStorage } from '@aws-amplify/backend';

/**
 * verification/{identityId}/*  — applicant uploads (ID card, letter, selfie). Private; auto-deleted after 30 days (lifecycle in backend.ts).
 * posts/{identityId}/*         — community images; moderated by the api Lambda (Rekognition face guard) before being shown.
 * reports/*                    — weekly government report PDFs (written by weekly-report, read via pre-signed URLs).
 * Lambda access to this bucket is granted in backend.ts (IAM on the function roles) to avoid a storage↔data stack cycle.
 */
export const storage = defineStorage({
  name: 'warmrouteFiles',
  access: (allow) => ({
    'verification/{entity_id}/*': [
      allow.entity('identity').to(['read', 'write', 'delete']),
      allow.groups(['ADMIN']).to(['read']),
    ],
    'posts/{entity_id}/*': [
      allow.entity('identity').to(['read', 'write', 'delete']),
      allow.authenticated.to(['read']),
    ],
    'reports/*': [
      allow.groups(['ADMIN', 'AUTHORITY']).to(['read']),
    ],
  }),
});
