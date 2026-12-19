import { describe, it, expect } from 'vitest';
import { inDelhi, haversineKm, geohash } from '../shared/geo';
import { priorityScore } from '../shared/priority';
import { eligibleCandidates, rankCandidates, fallbackEtaMinutes, rankScore, type OfficerCandidate } from '../shared/dispatch-rank';
import { applyTrustEvent, initialTrust, HONOR_RESTORED, TRUST, maxOpenReports } from '../shared/trust-config';
import { coldMultiplier, warmthPoints, officerTitles } from '../shared/points';
import { parseShelterUpdate, triageNote, classifyText, themeCounts, normalizeDigits } from '../shared/parsers';
import { allowedCategories, matchShelters, freeBeds } from '../shared/shelter-match';
import { qualityScore } from '../shared/quality';
import { allocateBlankets, recommendations } from '../shared/recommend';

describe('geo', () => {
  it('Delhi bounding box', () => {
    expect(inDelhi(28.6139, 77.209)).toBe(true);
    expect(inDelhi(19.07, 72.87)).toBe(false); // Mumbai
    expect(inDelhi(28.95, 77.2)).toBe(false);
  });
  it('haversine ≈ 4.5 km Connaught Place → Kashmere Gate', () => {
    expect(haversineKm(28.6315, 77.2167, 28.6675, 77.228)).toBeCloseTo(4.15, 1);
  });
  it('geohash6 length', () => expect(geohash(28.6, 77.2)).toHaveLength(6));
});

describe('priority score (7.2)', () => {
  it('base + needs + cold + people', () => {
    expect(priorityScore({ needs: ['not_responding', 'child'], peopleCount: 2, coldNightMode: true, tier: 'normal' })).toBe(50 + 30 + 15 + 10 + 4);
  });
  it('tier multipliers', () => {
    const b = { needs: [], peopleCount: 1, coldNightMode: false };
    expect(priorityScore({ ...b, tier: 'normal' })).toBe(52);
    expect(priorityScore({ ...b, tier: 'honor' })).toBe(57.2);
    expect(priorityScore({ ...b, tier: 'low' })).toBe(31.2);
  });
  it('dedupes needs and ignores unknown', () => {
    expect(priorityScore({ needs: ['woman', 'woman', 'x'], peopleCount: 1, coldNightMode: false, tier: 'normal' })).toBe(60);
  });
});

describe('dispatch ranking (7.3)', () => {
  const now = new Date('2026-12-19T20:00:00Z');
  const base: OfficerCandidate = { id: 'a', lat: 28.65, lng: 77.23, vehicleType: 'walk', blanketsInHand: 5, rating: 4, lastSeenAt: now.toISOString(), verificationStatus: 'APPROVED', dutyPartition: 'ON' };
  it('filters ineligible officers', () => {
    const list = [
      base,
      { ...base, id: 'off', dutyPartition: 'OFF' },
      { ...base, id: 'pending', verificationStatus: 'PENDING' },
      { ...base, id: 'busy', activeJobId: 'r1' },
      { ...base, id: 'stale', lastSeenAt: new Date(now.getTime() - 11 * 60_000).toISOString() },
      { ...base, id: 'far', lat: 28.8, lng: 77.0 },
      { ...base, id: 'excluded' },
    ];
    expect(eligibleCandidates(list, 28.651, 77.231, now, new Set(['excluded'])).map((c) => c.id)).toEqual(['a']);
  });
  it('keeps at most 5 nearest', () => {
    const list = Array.from({ length: 8 }, (_, i) => ({ ...base, id: `o${i}`, lat: 28.65 + i * 0.001 }));
    expect(eligibleCandidates(list, 28.65, 77.23, now).map((c) => c.id)).toEqual(['o0', 'o1', 'o2', 'o3', 'o4']);
  });
  it('fallback ETA uses 1.4 detour and speed', () => {
    expect(fallbackEtaMinutes(5, 'walk')).toBe(84);
    expect(fallbackEtaMinutes(5, 'car')).toBe(21);
  });
  it('rank: eta + blanket penalty − rating bonus', () => {
    expect(rankScore({ etaMinutes: 10, blanketsInHand: 1, rating: 5 }, 3)).toBe(10 + 6 - 4);
    const ranked = rankCandidates([
      { id: 'x', etaMinutes: 8, blanketsInHand: 0, rating: 3 },
      { id: 'y', etaMinutes: 10, blanketsInHand: 5, rating: 4 },
    ], 2);
    expect(ranked.map((r) => r.id)).toEqual(['y', 'x']);
  });
});

describe('trust rules (9)', () => {
  const t0 = new Date('2026-12-01T00:00:00Z');
  const day = (n: number) => new Date(t0.getTime() + n * 86_400_000);
  it('starts at 60 normal; verified +5 capped at 100', () => {
    let s = initialTrust();
    expect(s.trustScore).toBe(60);
    s = applyTrustEvent(s, 'VERIFIED', t0);
    expect(s.trustScore).toBe(65);
    expect(s.verifiedReportStreak).toBe(1);
    s = { ...s, trustScore: 98 };
    expect(applyTrustEvent(s, 'VERIFIED', t0).trustScore).toBe(100);
  });
  it('NOT_FOUND never punishes', () => {
    const s = applyTrustEvent(initialTrust(), 'NOT_FOUND', t0);
    expect(s).toMatchObject({ trustScore: 60, priorityTier: 'normal', verifiedReportStreak: 0 });
  });
  it('false report −15, streak reset; the 4th in 30 days → low', () => {
    let s = applyTrustEvent(initialTrust(), 'VERIFIED', t0);
    s = applyTrustEvent(s, 'FALSE_REPORT', day(1));
    expect(s.trustScore).toBe(50);
    expect(s.verifiedReportStreak).toBe(0);
    s = applyTrustEvent(s, 'FALSE_REPORT', day(2));
    s = applyTrustEvent(s, 'FALSE_REPORT', day(3));
    expect(s.priorityTier).toBe('normal');
    s = applyTrustEvent(s, 'FALSE_REPORT', day(4));
    expect(s.priorityTier).toBe('low');
    expect(maxOpenReports(s.priorityTier)).toBe(1);
  });
  it('false reports older than 30 days do not count', () => {
    let s = initialTrust();
    for (let i = 0; i < 3; i++) s = applyTrustEvent(s, 'FALSE_REPORT', day(i));
    s = applyTrustEvent(s, 'FALSE_REPORT', day(40));
    expect(s.priorityTier).toBe('normal');
    expect(s.falseReportDates).toHaveLength(1);
  });
  it('two consecutive verified reports restore normal + Honor Restored badge', () => {
    let s = initialTrust();
    for (let i = 0; i < 4; i++) s = applyTrustEvent(s, 'FALSE_REPORT', day(i));
    expect(s.priorityTier).toBe('low');
    s = applyTrustEvent(s, 'VERIFIED', day(5));
    expect(s.priorityTier).toBe('low');
    s = applyTrustEvent(s, 'VERIFIED', day(6));
    expect(s.priorityTier).toBe('normal');
    expect(s.badges).toContain(HONOR_RESTORED);
  });
  it('honor tier at ≥85 and ≥10 verified', () => {
    let s = initialTrust();
    for (let i = 0; i < 9; i++) s = applyTrustEvent(s, 'VERIFIED', t0);
    expect(s.trustScore).toBe(100);
    expect(s.priorityTier).toBe('normal');
    s = applyTrustEvent(s, 'VERIFIED', t0);
    expect(s.priorityTier).toBe('honor');
  });
  it('appeal upheld reverses a false mark', () => {
    let s = initialTrust();
    s = applyTrustEvent(s, 'FALSE_REPORT', day(1));
    const markedAt = s.falseReportDates[0];
    s = applyTrustEvent(s, 'APPEAL_UPHELD', day(2), markedAt);
    expect(s.trustScore).toBe(60);
    expect(s.falseReportDates).toHaveLength(0);
  });
  it('config thresholds match the spec', () => {
    expect(TRUST).toMatchObject({ start: 60, verifiedDelta: 5, falseDelta: -15, lowTierAfterFalseCount: 4, recoveryVerifiedStreak: 2, honorMinScore: 85, honorMinVerified: 10 });
  });
});

describe('warmth points (10.1)', () => {
  it('cold multiplier', () => {
    expect(coldMultiplier(3)).toBe(1.9);
    expect(coldMultiplier(15)).toBe(1);
  });
  it('points by kind, frozen for low tier', () => {
    expect(warmthPoints('handover_code', 3)).toBe(29); // 15 × 1.9 = 28.5 → 29
    expect(warmthPoints('blanket_delivered', 12, 4)).toBe(12);
    expect(warmthPoints('verified_report', 3, 1, 'low')).toBe(0);
  });
  it('officer titles', () => {
    expect(officerTitles(10, 0)).toEqual(['pehla_kadam', 'raat_ka_saathi']);
    expect(officerTitles(55, 30)).toContain('thand_ka_prahari');
  });
});

describe('deterministic AI fallbacks', () => {
  it('Devanagari digits', () => expect(normalizeDigits('१२ बिस्तर')).toBe('12 बिस्तर'));
  it('Hinglish shelter update', () => {
    expect(parseShelterUpdate('aaj 12 bistar khali hain, 30 kambal bache')).toMatchObject({ bedsFree: 12, blanketsInStock: 30 });
  });
  it('Hindi shelter update with Devanagari digits', () => {
    expect(parseShelterUpdate('आज १५ बिस्तर खाली हैं और ४० कंबल बचे')).toMatchObject({ bedsFree: 15, blanketsInStock: 40 });
  });
  it('English occupied update', () => {
    expect(parseShelterUpdate('48 beds occupied, 20 blankets left')).toMatchObject({ bedsOccupied: 48, blanketsInStock: 20 });
  });
  it('full', () => expect(parseShelterUpdate('aaj shelter bhar gaya')).toMatchObject({ markFull: true, bedsFree: 0 }));
  it('triage not responding in Hinglish/Hindi/English', () => {
    expect(triageNote('ek aadmi hil nahi raha').notResponding).toBe(true);
    expect(triageNote('वह बेहोश लग रहा है').notResponding).toBe(true);
    expect(triageNote('man is unconscious near the bus stop').needs).toContain('not_responding');
  });
  it('triage chips', () => {
    const r = triageNote('2 log, ek buzurg aur ek bachcha, bina kambal');
    expect(r.needs).toEqual(expect.arrayContaining(['elderly', 'child', 'no_blanket']));
    expect(r.peopleCount).toBe(2);
  });
  it('classify flags abuse and uncertainty', () => {
    expect(classifyText('this shelter is clean and warm, thank you').toxic).toBe(false);
    expect(classifyText('you chutiya').toxic).toBe(true);
    expect(classifyText('these bhikhari people').uncertain).toBe(true);
    expect(classifyText('ganda toilet, staff accha').sentiment).toBe('MIXED');
  });
  it('theme counts', () => {
    expect(themeCounts(['toilet is dirty', 'no hot water', 'garam paani nahi'])).toMatchObject({ sanitation: 1, water: 2 });
  });
});

describe('shelter matching (7.5)', () => {
  const s = (id: string, category: 'men' | 'women' | 'family' | 'special', free: number, lat = 28.65) =>
    ({ id, lat, lng: 77.23, category, bedsTotal: 50, bedsOccupied: 50 - free, bedsHeld: 0, openTonight: true, qualityScore: 3.5 });
  it('category rules', () => {
    expect(allowedCategories(['woman'])).toEqual(['women', 'family']);
    expect(allowedCategories(['child', 'woman'])).toEqual(['family', 'women']);
    expect(allowedCategories(['elderly'])[0]).toBe('special');
  });
  it('excludes full, closed and wrong-category shelters', () => {
    const res = matchShelters([s('m', 'men', 5), s('w', 'women', 5), s('full', 'women', 0), { ...s('closed', 'women', 9), openTonight: false }], 28.65, 77.23, ['woman'], 1);
    expect(res.map((r) => r.id)).toEqual(['w']);
  });
  it('freeBeds subtracts holds', () => expect(freeBeds({ bedsTotal: 10, bedsOccupied: 6, bedsHeld: 3 })).toBe(1));
});

describe('quality score', () => {
  const now = new Date('2026-12-19T00:00:00Z');
  it('weights sanitation and safety ×1.5, ignores old feedback', () => {
    const q = qualityScore([
      { ratings: { sanitation: 1, safety: 1, cleanliness: 5 }, createdAt: '2026-12-10T00:00:00Z' },
      { ratings: { cleanliness: 5 }, createdAt: '2026-01-01T00:00:00Z' },
    ], now);
    expect(q).toBe(Math.round(((1.5 + 1.5 + 5) / 4) * 100) / 100);
  });
  it('defaults to 3.5', () => expect(qualityScore([], now)).toBe(3.5));
});

describe('recommendations and allocation', () => {
  it('temporary shelter rule', () => {
    const r = recommendations({ zones: [{ zone: 'ttnf', name: 'Yamuna Pushta', unmetNights: 3, unmetPeople: 9, lowStockShelters: 0, demand: 9 }], shelters: [], minTempC: 4 });
    expect(r[0].kind).toBe('temporary_shelter');
    expect(r[0].textEn).toContain('Yamuna Pushta');
  });
  it('allocation sums to total and is proportional', () => {
    const a = allocateBlankets(100, [{ id: 'a', weight: 3 }, { id: 'b', weight: 1 }, { id: 'c', weight: 0 }]);
    expect(a).toEqual({ a: 75, b: 25 });
    const b = allocateBlankets(10, [{ id: 'a', weight: 1 }, { id: 'b', weight: 1 }, { id: 'c', weight: 1 }]);
    expect(Object.values(b).reduce((x, y) => x + y, 0)).toBe(10);
  });
});
