import { type ClientSchema, a, defineData } from '@aws-amplify/backend';
import { chooseRole } from '../functions/choose-role/resource';
import { api } from '../functions/api/resource';
import { ai } from '../functions/ai/resource';
import { speech } from '../functions/speech/resource';
import { sweeps } from '../functions/sweeps/resource';
import { coldNight } from '../functions/cold-night/resource';
import { weeklyReport } from '../functions/weekly-report/resource';
import { occupancyApi } from '../functions/occupancy-api/resource';
import { seed } from '../functions/seed/resource';

const ADMIN = 'ADMIN';
const AUTHORITY = 'AUTHORITY';
const OFFICER = 'OFFICER';
const MANAGER = 'SHELTER_MANAGER';
const DONOR = 'DONOR';

/** Custom operation helpers (all return JSON; Lambdas validate input). */
const apiMutation = () => a.mutation().returns(a.json()).handler(a.handler.function(api));
const apiQuery = () => a.query().returns(a.json()).handler(a.handler.function(api));
const aiMutation = () => a.mutation().returns(a.json()).handler(a.handler.function(ai));

const schema = a
  .schema({
    // ───────────────────────────── Roles / onboarding
    RoleChoice: a.enum(['CITIZEN', 'OFFICER', 'SHELTER_MANAGER', 'DONOR', 'AUTHORITY']),
    ChooseRoleResult: a.customType({ status: a.string().required(), message: a.string(), groups: a.string().array() }),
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
        requestedRole: a.string(),
        emergencyContacts: a.ref('EmergencyContact').array(),
        mohalla: a.string(),
      })
      .authorization((allow) => [allow.owner().identityClaim('sub').to(['create', 'read', 'update']), allow.group(ADMIN)]),

    /** Trust score + points. Lambda-written only, so users can never edit their own score. */
    Trust: a
      .model({
        id: a.id().required(), // = user sub
        owner: a.string(),
        trustScore: a.integer().required(),
        falseReportDates: a.string().array(),
        verifiedReportStreak: a.integer().required(),
        verifiedTotal: a.integer().required(),
        priorityTier: a.enum(['normal', 'low', 'honor']),
        badges: a.string().array(),
        warmthPoints: a.integer().required(),
        mohalla: a.string(),
        displayName: a.string(),
      })
      .authorization((allow) => [allow.owner().identityClaim('sub').to(['read']), allow.group(ADMIN)]),

    // ───────────────────────────── Officer / manager applications
    Application: a
      .model({
        owner: a.string(),
        kind: a.enum(['OFFICER', 'SHELTER_MANAGER']),
        displayName: a.string(),
        ngoName: a.string(),
        darpanId: a.string(),
        designation: a.string(),
        shelterId: a.string(),
        shelterName: a.string(),
        idCardKey: a.string(),
        letterKey: a.string(),
        selfieKey: a.string(),
        status: a.enum(['PENDING', 'APPROVED', 'REJECTED']),
        faceMatchScore: a.float(),
        checklist: a.json(),
        aiExtraction: a.json(),
        adminNote: a.string(),
        decidedBy: a.string(),
        simulated: a.boolean(),
      })
      .authorization((allow) => [allow.owner().identityClaim('sub').to(['read']), allow.group(ADMIN)]),

    OfficerProfile: a
      .model({
        id: a.id().required(), // = user sub
        owner: a.string(),
        displayName: a.string(),
        ngoName: a.string(),
        darpanId: a.string(),
        designation: a.string(),
        verificationStatus: a.enum(['PENDING', 'APPROVED', 'REJECTED']),
        onDuty: a.boolean(),
        dutyPartition: a.string().required(), // "ON" | "OFF"
        lat: a.float(),
        lng: a.float(),
        geohash6: a.string().required(),
        lastSeenAt: a.datetime(),
        blanketsInHand: a.integer(),
        vehicleType: a.enum(['walk', 'two_wheeler', 'car', 'van']),
        activeJobId: a.string(),
        rating: a.float(),
        jobsCompleted: a.integer(),
        coldJobs: a.integer(),
        nightStreak: a.integer(),
        lastJobNight: a.string(),
        language: a.string(),
        simulated: a.boolean(),
      })
      .secondaryIndexes((index) => [index('dutyPartition').sortKeys(['geohash6']).queryField('officersByDuty')])
      .authorization((allow) => [allow.owner().identityClaim('sub').to(['read']), allow.group(ADMIN)]),

    // ───────────────────────────── Shelters
    Shelter: a
      .model({
        nameEn: a.string().required(),
        nameHi: a.string().required(),
        area: a.string(),
        lat: a.float().required(),
        lng: a.float().required(),
        geohash6: a.string(),
        category: a.enum(['men', 'women', 'family', 'special']),
        bedsTotal: a.integer().required(),
        bedsOccupied: a.integer().required(),
        bedsHeld: a.integer().required(),
        blanketsInStock: a.integer().required(),
        hasHotWater: a.boolean(),
        hasToilet: a.boolean(),
        womenStaff: a.boolean(),
        open24h: a.boolean(),
        openTonight: a.boolean(),
        managerUserId: a.string(),
        ngoName: a.string(),
        qualityScore: a.float(),
        ratingSanitation: a.float(),
        ratingSafety: a.float(),
        feedbackCount: a.integer(),
        themes: a.json(),
        lastUpdatedAt: a.datetime(),
        simulated: a.boolean(),
      })
      .authorization((allow) => [allow.guest().to(['read']), allow.authenticated().to(['read']), allow.group(ADMIN)]),

    OccupancyLog: a
      .model({
        shelterId: a.id().required(),
        bedsOccupied: a.integer(),
        bedsTotal: a.integer(),
        blanketsInStock: a.integer(),
        source: a.string(),
        at: a.datetime().required(),
      })
      .secondaryIndexes((index) => [index('shelterId').sortKeys(['at']).queryField('occupancyByShelter')])
      .authorization((allow) => [allow.authenticated().to(['read']), allow.group(ADMIN)]),

    ShelterKey: a
      .model({ id: a.id().required(), keyHash: a.string().required(), createdAt: a.datetime() })
      .authorization((allow) => [allow.group(ADMIN)]),

    BedHold: a
      .model({
        shelterId: a.id().required(),
        reportId: a.id().required(),
        managerOwner: a.string(),
        beds: a.integer().required(),
        needs: a.string().array(),
        officerName: a.string(),
        officerNgo: a.string(),
        landmark: a.string(),
        etaMinutes: a.float(),
        expiresAt: a.datetime().required(),
        status: a.enum(['ACTIVE', 'USED', 'EXPIRED', 'CANCELLED']),
      })
      .secondaryIndexes((index) => [index('shelterId').queryField('holdsByShelter')])
      .authorization((allow) => [allow.ownerDefinedIn('managerOwner').identityClaim('sub').to(['read']), allow.group(ADMIN)]),

    // ───────────────────────────── Reports & dispatch
    Report: a
      .model({
        owner: a.string(), // reporter sub
        lat: a.float().required(),
        lng: a.float().required(),
        geohash6: a.string().required(),
        landmark: a.string(),
        peopleCount: a.integer().required(),
        observedNeeds: a.string().array(),
        note: a.string(),
        status: a.enum([
          'NEW', 'PRECONFIRM', 'OFFERED', 'ASSIGNED', 'EN_ROUTE', 'ARRIVED', 'HANDED_OVER', 'RESOLVED', 'NOT_FOUND',
          'FALSE_REPORT', 'ESCALATED', 'CANCELLED',
        ]),
        priorityScore: a.float(),
        reporterTier: a.string(),
        assignedOfficerId: a.string(),
        officerName: a.string(),
        officerNgo: a.string(),
        officerVehicle: a.string(),
        officerRating: a.float(),
        officerLat: a.float(),
        officerLng: a.float(),
        etaMinutes: a.float(),
        currentOfferId: a.string(),
        offerExpiresAt: a.datetime(),
        offerHistory: a.json(),
        offersMade: a.integer(),
        escalatedAt: a.datetime(),
        lastDispatchAt: a.datetime(),
        assignedAt: a.datetime(),
        arrivedAt: a.datetime(),
        outcome: a.string(),
        wishes: a.string().array(),
        shelterName: a.string(),
        verified: a.boolean(),
        falseReason: a.string(),
        appealed: a.boolean(),
        gratitude: a.string(),
        resolvedAt: a.datetime(),
        nightMinTempC: a.float(),
        ttl: a.integer(), // DynamoDB TTL — exact coordinates expire after 72 h
        demo: a.boolean(),
      })
      .authorization((allow) => [allow.owner().identityClaim('sub').to(['read']), allow.group(ADMIN)]),

    HandoverSecret: a
      .model({ id: a.id().required(), owner: a.string(), code: a.string().required(), ttl: a.integer() })
      .authorization((allow) => [allow.owner().identityClaim('sub').to(['read'])]),

    /** What an officer sees: direct offers, open jobs, pre-confirmations, and the accepted job itself. */
    Offer: a
      .model({
        owner: a.string(), // officer sub
        reportId: a.id().required(),
        kind: a.enum(['DIRECT', 'OPEN', 'PRECONFIRM']),
        landmark: a.string(),
        lat: a.float(),
        lng: a.float(),
        peopleCount: a.integer(),
        needs: a.string().array(),
        note: a.string(),
        etaMinutes: a.float(),
        distanceKm: a.float(),
        priorityScore: a.float(),
        expiresAt: a.datetime(),
        status: a.enum(['PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'CANCELLED', 'TAKEN', 'DONE']),
        jobStatus: a.string(),
        holdId: a.string(),
        holdShelterName: a.string(),
        holdShelterLat: a.float(),
        holdShelterLng: a.float(),
        holdExpiresAt: a.datetime(),
        blanketsGiven: a.integer(),
        arrivedAt: a.datetime(),
        reporterPresent: a.boolean(),
        ttl: a.integer(),
      })
      .secondaryIndexes((index) => [index('reportId').queryField('offersByReport')])
      .authorization((allow) => [allow.owner().identityClaim('sub').to(['read']), allow.group(ADMIN)]),

    Outcome: a
      .model({
        reportId: a.id().required(),
        geohash6: a.string().required(),
        personWish: a.string().array(),
        actionTaken: a.string().array(),
        shelterId: a.string(),
        blanketsGiven: a.integer(),
        peopleCount: a.integer(),
        minutesToDispatch: a.float(),
        minutesToArrival: a.float(),
        nightMinTempC: a.float(),
        needs: a.string().array(),
        status: a.string(),
        unmetBed: a.boolean(),
        hourOfNight: a.integer(),
        createdAt: a.datetime(),
        simulated: a.boolean(),
      })
      .authorization((allow) => [allow.group(AUTHORITY).to(['read']), allow.group(ADMIN)]),

    Appeal: a
      .model({
        owner: a.string(),
        reportId: a.id().required(),
        reason: a.string(),
        officerId: a.string(),
        falseReason: a.string(),
        markedAt: a.string(),
        status: a.enum(['OPEN', 'UPHELD', 'REJECTED']),
      })
      .authorization((allow) => [allow.owner().identityClaim('sub').to(['read']), allow.group(ADMIN)]),

    // ───────────────────────────── Feedback & surveys
    Ratings: a.customType({
      cleanliness: a.integer(),
      sanitation: a.integer(),
      safety: a.integer(),
      warmth: a.integer(),
      staffBehaviour: a.integer(),
      food: a.integer(),
    }),
    Feedback: a
      .model({
        authorId: a.string(),
        authorRole: a.string(),
        subjectType: a.enum(['shelter', 'officer', 'app']),
        subjectId: a.string().required(),
        ratings: a.ref('Ratings'),
        comment: a.string(),
        language: a.string(),
        sentiment: a.string(),
        toxicityFlag: a.boolean(),
        themes: a.string().array(),
        collectedBy: a.enum(['self', 'officer_assisted', 'qr']),
        createdAt: a.datetime(),
        simulated: a.boolean(),
      })
      .secondaryIndexes((index) => [index('subjectId').queryField('feedbackBySubject')])
      .authorization((allow) => [allow.group(AUTHORITY).to(['read']), allow.group(ADMIN)]),

    SurveyQuestion: a.customType({ id: a.string(), textEn: a.string(), textHi: a.string(), type: a.string(), choices: a.json() }),
    Survey: a
      .model({ titleEn: a.string(), titleHi: a.string(), questions: a.ref('SurveyQuestion').array(), active: a.boolean() })
      .authorization((allow) => [allow.authenticated().to(['read']), allow.group(ADMIN)]),
    SurveyResponse: a
      .model({
        surveyId: a.id().required(),
        respondentType: a.string(),
        answers: a.json(),
        geohash6: a.string(),
        collectedByOfficerId: a.string(),
        createdAt: a.datetime(),
      })
      .authorization((allow) => [allow.group(AUTHORITY).to(['read']), allow.group(ADMIN)]),

    // ───────────────────────────── Community
    Post: a
      .model({
        authorId: a.string(),
        authorName: a.string(),
        authorTier: a.string(),
        type: a.enum(['story', 'drive', 'review', 'thanks']),
        textOriginal: a.string().required(),
        language: a.string(),
        textTranslated: a.string(),
        translatedTo: a.string(),
        imageKey: a.string(),
        shelterId: a.string(),
        moderationStatus: a.enum(['APPROVED', 'BLOCKED_FACE', 'BLOCKED_TOXIC', 'BLOCKED_UNSAFE', 'PENDING']),
        moderationReason: a.string(),
        likes: a.integer(),
        cheers: a.integer(),
        warmth: a.integer(),
        kambals: a.integer(),
        commentCount: a.integer(),
        reports: a.integer(),
        createdAt: a.datetime(),
        simulated: a.boolean(),
      })
      .authorization((allow) => [allow.authenticated().to(['read']), allow.group(ADMIN)]),
    Comment: a
      .model({
        postId: a.id().required(),
        authorId: a.string(),
        authorName: a.string(),
        text: a.string().required(),
        moderationStatus: a.string(),
        createdAt: a.datetime(),
      })
      .secondaryIndexes((index) => [index('postId').queryField('commentsByPost')])
      .authorization((allow) => [allow.authenticated().to(['read']), allow.group(ADMIN)]),
    Reaction: a
      .model({ id: a.id().required(), postId: a.string(), userId: a.string(), kind: a.string() })
      .authorization((allow) => [allow.group(ADMIN)]),

    // ───────────────────────────── Donors
    DriveEvent: a
      .model({
        organizerId: a.string(),
        organizerName: a.string(),
        title: a.string().required(),
        date: a.date(),
        timeWindow: a.string(),
        blanketsPlanned: a.integer(),
        targetZones: a.string().array(),
        zoneNames: a.string().array(),
        shelterIds: a.string().array(),
        plan: a.json(),
        status: a.enum(['PLANNED', 'LIVE', 'DONE']),
        volunteerIds: a.string().array(),
        blanketsHandedOver: a.integer(),
        createdAt: a.datetime(),
        simulated: a.boolean(),
      })
      .authorization((allow) => [allow.authenticated().to(['read']), allow.group(ADMIN)]),
    BlanketBatch: a
      .model({
        owner: a.string(), // donor sub
        driveId: a.string(),
        quantity: a.integer().required(),
        qrCode: a.string().required(),
        handedToOfficerId: a.string(),
        handedToShelterId: a.string(),
        holderName: a.string(),
        deliveredCount: a.integer(),
        createdAt: a.datetime(),
      })
      .authorization((allow) => [allow.owner().identityClaim('sub').to(['read']), allow.group(ADMIN)]),
    BlanketJourneyEvent: a
      .model({
        batchId: a.id().required(),
        donorId: a.string(),
        geohash6: a.string(),
        placeName: a.string(),
        count: a.integer(),
        at: a.datetime(),
        nightMinTempC: a.float(),
        kind: a.string(),
      })
      .secondaryIndexes((index) => [index('batchId').queryField('journeyByBatch')])
      .authorization((allow) => [allow.authenticated().to(['read']), allow.group(ADMIN)]),

    // ───────────────────────────── Rewards / notifications / state
    Reward: a
      .model({
        owner: a.string(),
        kind: a.string(),
        points: a.integer(),
        reason: a.string(),
        reportId: a.string(),
        geohash5: a.string(),
        placeName: a.string(),
        nightMinTempC: a.float(),
        summaryEn: a.string(),
        summaryHi: a.string(),
        gratitude: a.string(),
        mohalla: a.string(),
        createdAt: a.datetime(),
      })
      .authorization((allow) => [allow.owner().identityClaim('sub').to(['read']), allow.group(ADMIN)]),

    SosEvent: a
      .model({
        owner: a.string(),
        userName: a.string(),
        role: a.string(),
        lat: a.float(),
        lng: a.float(),
        jobSummary: a.string(),
        at: a.datetime(),
        status: a.enum(['OPEN', 'ACKNOWLEDGED', 'CLOSED']),
        acknowledgedBy: a.string(),
        emailsSent: a.integer(),
        emailsFailed: a.integer(),
      })
      .authorization((allow) => [allow.owner().identityClaim('sub').to(['read']), allow.group(ADMIN)]),

    AdminAlert: a
      .model({
        kind: a.string(),
        titleEn: a.string(),
        titleHi: a.string(),
        bodyEn: a.string(),
        bodyHi: a.string(),
        link: a.string(),
        refId: a.string(),
        resolved: a.boolean(),
        createdAt: a.datetime(),
      })
      .authorization((allow) => [allow.group(ADMIN)]),

    WeeklyReport: a
      .model({
        weekStart: a.date(),
        pdfKey: a.string(),
        htmlEn: a.string(),
        htmlHi: a.string(),
        stats: a.json(),
        sentTo: a.string().array(),
        emailStatus: a.string(),
        generatedBy: a.string(),
        createdAt: a.datetime(),
      })
      .authorization((allow) => [allow.group(AUTHORITY).to(['read']), allow.group(ADMIN)]),

    Notification: a
      .model({
        owner: a.string(),
        kind: a.string(),
        titleEn: a.string(),
        titleHi: a.string(),
        bodyEn: a.string(),
        bodyHi: a.string(),
        link: a.string(),
        read: a.boolean(),
        createdAt: a.datetime(),
        ttl: a.integer(),
      })
      .authorization((allow) => [allow.owner().identityClaim('sub').to(['read', 'update', 'delete']), allow.group(ADMIN)]),

    SystemState: a
      .model({
        id: a.id().required(), // "state"
        coldNightMode: a.boolean(),
        nightMinTempC: a.float(),
        checkedAt: a.datetime(),
        quoteOfTheDayId: a.integer(),
        aiEnabled: a.boolean(),
        demoRunning: a.boolean(),
        demoStep: a.string(),
      })
      .authorization((allow) => [allow.guest().to(['read']), allow.authenticated().to(['read']), allow.group(ADMIN)]),

    LangCache: a
      .model({ id: a.id().required(), text: a.string(), ttl: a.integer() })
      .authorization((allow) => [allow.group(ADMIN)]),

    // ───────────────────────────── Citizen operations
    submitReport: apiMutation()
      .arguments({
        lat: a.float().required(),
        lng: a.float().required(),
        landmark: a.string(),
        peopleCount: a.integer().required(),
        needs: a.string().array(),
        note: a.string(),
      })
      .authorization((allow) => [allow.authenticated()]),
    cancelReport: apiMutation().arguments({ reportId: a.id().required() }).authorization((allow) => [allow.authenticated()]),
    checkOffer: apiMutation().arguments({ reportId: a.id().required() }).authorization((allow) => [allow.authenticated()]),
    appealReport: apiMutation()
      .arguments({ reportId: a.id().required(), reason: a.string().required() })
      .authorization((allow) => [allow.authenticated()]),
    myOverview: apiQuery().authorization((allow) => [allow.authenticated()]),

    // ───────────────────────────── Officer operations
    setDuty: apiMutation()
      .arguments({ onDuty: a.boolean().required(), lat: a.float(), lng: a.float(), vehicleType: a.string(), blanketsInHand: a.integer() })
      .authorization((allow) => [allow.group(OFFICER), allow.group(ADMIN)]),
    pushLocation: apiMutation()
      .arguments({ lat: a.float().required(), lng: a.float().required() })
      .authorization((allow) => [allow.group(OFFICER), allow.group(ADMIN)]),
    setBlankets: apiMutation().arguments({ count: a.integer().required() }).authorization((allow) => [allow.group(OFFICER), allow.group(ADMIN)]),
    respondOffer: apiMutation()
      .arguments({ offerId: a.id().required(), accept: a.boolean().required() })
      .authorization((allow) => [allow.group(OFFICER), allow.group(ADMIN)]),
    jobAction: apiMutation()
      .arguments({
        offerId: a.id().required(),
        action: a.string().required(),
        code: a.string(),
        reason: a.string(),
        note: a.string(),
        count: a.integer(),
        batchCode: a.string(),
        shelterId: a.string(),
        beds: a.integer(),
        wishes: a.string().array(),
        gratitude: a.string(),
      })
      .authorization((allow) => [allow.group(OFFICER), allow.group(ADMIN)]),
    shelterOptions: apiQuery()
      .arguments({ offerId: a.id().required(), beds: a.integer() })
      .authorization((allow) => [allow.group(OFFICER), allow.group(ADMIN)]),

    // ───────────────────────────── Shelter manager operations
    managerUpdate: apiMutation()
      .arguments({
        shelterId: a.id().required(),
        bedsOccupied: a.integer(),
        blanketsInStock: a.integer(),
        bedsTotal: a.integer(),
        openTonight: a.boolean(),
        hasHotWater: a.boolean(),
        hasToilet: a.boolean(),
        womenStaff: a.boolean(),
        open24h: a.boolean(),
        markFull: a.boolean(),
        source: a.string(),
      })
      .authorization((allow) => [allow.group(MANAGER), allow.group(ADMIN)]),
    holdAction: apiMutation()
      .arguments({ holdId: a.id().required(), action: a.string().required() })
      .authorization((allow) => [allow.group(MANAGER), allow.group(ADMIN)]),
    rotateShelterKey: apiMutation().arguments({ shelterId: a.id().required() }).authorization((allow) => [allow.group(ADMIN), allow.group(MANAGER)]),

    // ───────────────────────────── SOS
    triggerSos: apiMutation().arguments({ lat: a.float(), lng: a.float() }).authorization((allow) => [allow.authenticated()]),
    updateSos: apiMutation()
      .arguments({ sosId: a.id().required(), action: a.string().required() })
      .authorization((allow) => [allow.authenticated()]),
    openSos: apiQuery().authorization((allow) => [allow.group(ADMIN), allow.group(OFFICER)]),

    // ───────────────────────────── Feedback / surveys (QR feedback works without login)
    submitFeedback: apiMutation()
      .arguments({
        subjectType: a.string().required(),
        subjectId: a.string().required(),
        ratings: a.json(),
        comment: a.string(),
        language: a.string(),
        collectedBy: a.string(),
      })
      .authorization((allow) => [allow.guest(), allow.authenticated()]),
    submitSurvey: apiMutation()
      .arguments({ surveyId: a.id().required(), respondentType: a.string().required(), answers: a.json().required(), lat: a.float(), lng: a.float() })
      .authorization((allow) => [allow.authenticated()]),
    shelterPublic: apiQuery().arguments({ shelterId: a.id().required() }).authorization((allow) => [allow.guest(), allow.authenticated()]),

    // ───────────────────────────── Community
    publishPost: apiMutation()
      .arguments({ type: a.string().required(), text: a.string().required(), imageKey: a.string(), shelterId: a.string(), language: a.string() })
      .authorization((allow) => [allow.authenticated()]),
    reactPost: apiMutation()
      .arguments({ postId: a.id().required(), kind: a.string().required() })
      .authorization((allow) => [allow.authenticated()]),
    addComment: apiMutation()
      .arguments({ postId: a.id().required(), text: a.string().required() })
      .authorization((allow) => [allow.authenticated()]),
    flagPost: apiMutation().arguments({ postId: a.id().required() }).authorization((allow) => [allow.authenticated()]),
    moderatePost: apiMutation()
      .arguments({ postId: a.id().required(), approve: a.boolean().required() })
      .authorization((allow) => [allow.group(ADMIN)]),

    // ───────────────────────────── Donors
    createDrive: apiMutation()
      .arguments({ title: a.string().required(), date: a.string().required(), blanketsPlanned: a.integer().required(), plan: a.json(), timeWindow: a.string() })
      .authorization((allow) => [allow.group(DONOR), allow.group(ADMIN)]),
    joinDrive: apiMutation().arguments({ driveId: a.id().required() }).authorization((allow) => [allow.authenticated()]),
    createBatches: apiMutation()
      .arguments({ driveId: a.string(), batches: a.integer().required(), perBatch: a.integer().required() })
      .authorization((allow) => [allow.group(DONOR), allow.group(ADMIN)]),
    scanBatch: apiMutation()
      .arguments({ qrCode: a.string().required(), action: a.string().required(), count: a.integer(), shelterId: a.string() })
      .authorization((allow) => [allow.group(OFFICER), allow.group(MANAGER), allow.group(ADMIN)]),
    needMap: apiQuery().authorization((allow) => [allow.authenticated()]),
    batchJourney: apiQuery().authorization((allow) => [allow.group(DONOR), allow.group(ADMIN)]),

    // ───────────────────────────── Rewards
    nightSky: apiQuery().authorization((allow) => [allow.authenticated()]),
    leagues: apiQuery().authorization((allow) => [allow.authenticated(), allow.guest()]),
    verifyCertificate: apiQuery().arguments({ certId: a.string().required() }).authorization((allow) => [allow.guest(), allow.authenticated()]),
    issueCertificate: apiMutation().authorization((allow) => [allow.authenticated()]),

    // ───────────────────────────── Insights / authority / public
    publicStats: apiQuery().authorization((allow) => [allow.guest(), allow.authenticated()]),
    insights: apiQuery().arguments({ days: a.integer() }).authorization((allow) => [allow.group(AUTHORITY), allow.group(ADMIN)]),
    reportLink: apiQuery().arguments({ reportId: a.id().required() }).authorization((allow) => [allow.group(AUTHORITY), allow.group(ADMIN)]),
    generateWeeklyReport: a
      .mutation()
      .returns(a.json())
      .handler(a.handler.function(weeklyReport))
      .authorization((allow) => [allow.group(AUTHORITY), allow.group(ADMIN)]),

    // ───────────────────────────── Verification / admin
    submitApplication: apiMutation()
      .arguments({
        kind: a.string().required(),
        ngoName: a.string(),
        darpanId: a.string(),
        designation: a.string(),
        shelterId: a.string(),
        idCardKey: a.string(),
        letterKey: a.string(),
        selfieKey: a.string(),
        displayName: a.string(),
      })
      .authorization((allow) => [allow.authenticated()]),
    verifyApplication: aiMutation().arguments({ applicationId: a.id().required() }).authorization((allow) => [allow.group(ADMIN)]),
    decideApplication: apiMutation()
      .arguments({ applicationId: a.id().required(), approve: a.boolean().required(), note: a.string(), checklist: a.json() })
      .authorization((allow) => [allow.group(ADMIN)]),
    applicationDocs: apiQuery().arguments({ applicationId: a.id().required() }).authorization((allow) => [allow.group(ADMIN)]),
    decideAppeal: apiMutation()
      .arguments({ appealId: a.id().required(), uphold: a.boolean().required() })
      .authorization((allow) => [allow.group(ADMIN)]),
    adminOverview: apiQuery().authorization((allow) => [allow.group(ADMIN)]),
    aiStatus: aiMutation().authorization((allow) => [allow.group(ADMIN)]),
    runDemo: a
      .mutation()
      .arguments({ action: a.string().required(), params: a.json() })
      .returns(a.json())
      .handler(a.handler.function(seed))
      .authorization((allow) => [allow.group(ADMIN)]),

    // ───────────────────────────── Language tools (Bedrock behind AI_ENABLED, deterministic fallbacks)
    translateText: aiMutation()
      .arguments({ text: a.string().required(), target: a.string().required(), postId: a.string() })
      .authorization((allow) => [allow.authenticated()]),
    parseShelterUpdate: aiMutation()
      .arguments({ text: a.string().required() })
      .authorization((allow) => [allow.group(MANAGER), allow.group(ADMIN)]),
    triageNote: aiMutation().arguments({ text: a.string().required() }).authorization((allow) => [allow.authenticated()]),
    planDrive: aiMutation()
      .arguments({ quantity: a.integer().required(), date: a.string(), area: a.string() })
      .authorization((allow) => [allow.group(DONOR), allow.group(ADMIN)]),
    helperChat: aiMutation()
      .arguments({ messages: a.json().required(), lat: a.float(), lng: a.float(), lang: a.string() })
      .authorization((allow) => [allow.authenticated(), allow.guest()]),

    speak: a
      .query()
      .arguments({ text: a.string().required(), lang: a.string().required() })
      .returns(a.json())
      .handler(a.handler.function(speech))
      .authorization((allow) => [allow.authenticated(), allow.guest()]),
  })
  .authorization((allow) => [
    allow.resource(api),
    allow.resource(ai),
    allow.resource(sweeps),
    allow.resource(coldNight),
    allow.resource(weeklyReport),
    allow.resource(occupancyApi),
    allow.resource(seed),
  ]);

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: {
    defaultAuthorizationMode: 'userPool',
  },
});
