import type { AppSyncResolverEvent } from 'aws-lambda';
import { ctxFrom, UserError, type Ctx } from './ctx';
import { createReport, cancelReport, checkOffer, appealReport, myOverview } from './reports';
import { setDuty, pushLocation, setBlankets, respondOffer, jobAction, shelterOptions } from './officer';
import {
  managerUpdate, holdAction, rotateShelterKey, submitFeedback, submitSurvey, shelterPublic, triggerSos, updateSos, openSos,
} from './shelter';
import { createPost, reactPost, addComment, flagPost, moderatePost } from './community';
import { createDrive, joinDrive, createBatches, scanBatch, needMap, batchJourney } from './donor';
import { publicStats, insights, reportLink, nightSky, leagues, issueCertificate, verifyCertificate } from './insights';
import { submitApplication, decideApplication, applicationDocs, decideAppeal, adminOverview } from './admin';

const routes: Record<string, (ctx: Ctx) => Promise<unknown>> = {
  submitReport: createReport, cancelReport, checkOffer, appealReport, myOverview,
  setDuty, pushLocation, setBlankets, respondOffer, jobAction, shelterOptions,
  managerUpdate, holdAction, rotateShelterKey, submitFeedback, submitSurvey, shelterPublic,
  triggerSos, updateSos, openSos,
  publishPost: createPost, reactPost, addComment, flagPost, moderatePost,
  createDrive, joinDrive, createBatches, scanBatch, needMap: () => needMap(), batchJourney,
  publicStats: () => publicStats(), insights, reportLink, nightSky, leagues: () => leagues(), issueCertificate, verifyCertificate,
  submitApplication, decideApplication, applicationDocs, decideAppeal, adminOverview: () => adminOverview(),
};

/**
 * Single AppSync resolver for WarmRoute's custom operations. Business errors are returned as
 * `{ ok:false, error }` so the UI can show a bilingual message; unexpected errors are logged and surfaced generically.
 */
export const handler = async (event: AppSyncResolverEvent<Record<string, unknown>>) => {
  const ctx = ctxFrom(event);
  const fn = routes[ctx.field];
  if (!fn) throw new Error(`Unknown field ${ctx.field}`);
  try {
    return await fn(ctx);
  } catch (e) {
    if (e instanceof UserError) return { ok: false, error: e.code };
    console.error(ctx.field, e);
    return { ok: false, error: 'server_error' };
  }
};
