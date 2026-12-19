import type { APIGatewayProxyHandler } from 'aws-lambda';
import { timingSafeEqual } from 'node:crypto';
import { db, must } from '../_lib/data';
import { applyOccupancy, hashKey } from '../api/shelter';

const res = (statusCode: number, body: unknown) => ({
  statusCode,
  headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' },
  body: JSON.stringify(body),
});

/** POST /shelters/{id}/occupancy  — header x-shelter-key, body {bedsOccupied, blanketsInStock}. */
export const handler: APIGatewayProxyHandler = async (event) => {
  const id = event.pathParameters?.id;
  const key = event.headers?.['x-shelter-key'] ?? event.headers?.['X-Shelter-Key'];
  if (!id) return res(400, { error: 'missing_shelter_id' });
  if (!key) return res(401, { error: 'missing_x_shelter_key' });
  const c = await db();
  const stored = must(await c.models.ShelterKey.get({ id }));
  const given = Buffer.from(hashKey(key));
  if (!stored || given.length !== stored.keyHash.length || !timingSafeEqual(given, Buffer.from(stored.keyHash))) return res(403, { error: 'invalid_key' });
  let body: { bedsOccupied?: unknown; blanketsInStock?: unknown };
  try { body = JSON.parse(event.body ?? '{}'); } catch { return res(400, { error: 'invalid_json' }); }
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined);
  const bedsOccupied = num(body.bedsOccupied);
  const blanketsInStock = num(body.blanketsInStock);
  if (bedsOccupied === undefined && blanketsInStock === undefined) return res(400, { error: 'provide bedsOccupied and/or blanketsInStock (non-negative numbers)' });
  const s = await applyOccupancy(id, { bedsOccupied, blanketsInStock }, 'rest_api');
  return res(200, { ok: true, shelterId: s.id, bedsOccupied: s.bedsOccupied, bedsTotal: s.bedsTotal, bedsHeld: s.bedsHeld, blanketsInStock: s.blanketsInStock, lastUpdatedAt: s.lastUpdatedAt });
};
