import { z } from "zod";

export const tripAiIntents = [
  "destination_search", "travel_research", "itinerary", "budget", "transport",
  "trip_creation", "out_of_scope", "clarification",
] as const;
export const TripAiIntentSchema = z.enum(tripAiIntents);
export type TripAiIntent = z.infer<typeof TripAiIntentSchema>;

export const TripAiStatusSchema = z.enum(["complete", "needs_clarification", "out_of_scope"]);
export type TripAiStatus = z.infer<typeof TripAiStatusSchema>;

export const AI_DISCLOSURE_VERSION = 3;
export const AI_PRIVACY_DISCLOSURE = "Your messages will be processed by Google's Gemini API. Travel research requests may also be sent to Google Search. If you use TripSplit AI inside a trip, its name, dates, timezone, route stop names, location descriptions, stop notes, and transport modes are sent to Gemini to answer your request. Member lists, expenses, balances, and settlements are not sent. Your conversations and planning drafts are stored privately; only a trip you explicitly create or a route change you explicitly approve is saved to the shared trip. Do not include passwords, sign-in codes, payment details, or private information about other trip members. AI responses and estimates can be inaccurate; check important details with official providers.";

export const TripAiSourceSchema = z.object({
  id: z.string().regex(/^source-[1-9][0-9]*$/),
  title: z.string().trim().min(1).max(300),
  url: z.string().url().refine((value) => { const parsed = new URL(value); return parsed.protocol === "https:" && !parsed.username && !parsed.password; }),
  retrievedAt: z.string().datetime({ offset: true }),
}).strict();
export type TripAiSource = z.infer<typeof TripAiSourceSchema>;

const evidenceSchema = z.object({
  label: z.enum(["source_backed", "estimate", "suggestion"]),
  sourceIds: z.array(TripAiSourceSchema.shape.id).max(10),
}).strict().superRefine((value, context) => {
  if (value.label === "source_backed" && value.sourceIds.length === 0) context.addIssue({ code: "custom", message: "Source-backed content must cite a retrieved source." });
  if (value.label !== "source_backed" && value.sourceIds.length > 0) context.addIssue({ code: "custom", message: "Only source-backed content may cite sources." });
});

const costRangeSchema = z.object({ lowPaise: z.number().int().nonnegative().max(50_000_000_000), highPaise: z.number().int().nonnegative().max(50_000_000_000), assumptions: z.string().trim().max(500) }).strict().refine((value) => value.highPaise >= value.lowPaise);
const itineraryActivitySchema = z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(1).max(180),
  timeBlock: z.string().trim().max(80),
  notes: z.string().trim().max(500),
  suggestedTransport: z.enum(["car_cab", "bus", "train", "flight", "bike", "walking"]).nullable(),
  estimatedTravelMinutes: z.number().int().nonnegative().max(100_000).nullable(),
  costEstimate: costRangeSchema.nullable(),
  evidence: evidenceSchema,
}).strict();
const itineraryStopSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(180),
  locationDescription: z.string().trim().max(300),
  notes: z.string().trim().max(500),
  activities: z.array(itineraryActivitySchema).max(20),
  evidence: evidenceSchema,
}).strict();

export const TripAiItinerarySchema = z.object({
  type: z.literal("itinerary"),
  destination: z.string().trim().min(1).max(180),
  days: z.array(z.object({ dayNumber: z.number().int().min(1).max(60), date: z.string().date().nullable(), stops: z.array(itineraryStopSchema).max(20) }).strict()).min(1).max(60),
}).strict();

export const TripAiBudgetSchema = z.object({
  type: z.literal("budget"),
  currency: z.literal("INR"),
  groupSize: z.number().int().min(1).max(100).nullable(),
  categories: z.array(z.object({ category: z.enum(["accommodation", "transport", "food", "activities", "other"]), estimate: costRangeSchema, evidence: evidenceSchema }).strict()).length(5),
  totalEstimate: costRangeSchema,
  perPersonEstimate: costRangeSchema.nullable(),
  assumptions: z.array(z.string().trim().min(1).max(300)).max(12),
}).strict();

const uuidSchema = z.string().uuid();
const routeModeSchema = z.enum(["car_cab", "bus", "train", "flight", "bike", "walking"]);
export const TripAiRouteProposalSchema = z.object({
  type: z.literal("route_proposal"),
  tripId: z.string().uuid(),
  baseRouteVersion: z.number().int().nonnegative(),
  operation: z.discriminatedUnion("type", [
    z.object({ type: z.literal("reorder"), stopIds: z.array(uuidSchema).min(2).max(50), newSegmentModes: z.array(z.object({ fromStopId: uuidSchema, toStopId: uuidSchema, mode: routeModeSchema }).strict()).max(50) }).strict(),
    z.object({ type: z.literal("insert"), afterStopId: uuidSchema, name: z.string().trim().min(1).max(120), address: z.string().trim().max(240), notes: z.string().trim().max(1800), modes: z.array(routeModeSchema).length(2) }).strict(),
    z.object({ type: z.literal("delete"), stopId: uuidSchema, bridgeMode: routeModeSchema }).strict(),
  ]),
}).strict();

export const TripAiArtifactSchema = z.discriminatedUnion("type", [TripAiItinerarySchema, TripAiBudgetSchema, TripAiRouteProposalSchema]);
export type TripAiArtifact = z.infer<typeof TripAiArtifactSchema>;
export const TripAiModelBudgetSchema = TripAiBudgetSchema.omit({ totalEstimate: true, perPersonEstimate: true });
export const TripAiModelArtifactSchema = z.discriminatedUnion("type", [TripAiItinerarySchema, TripAiModelBudgetSchema, TripAiRouteProposalSchema]);
export type TripAiModelBudget = z.infer<typeof TripAiModelBudgetSchema>;

export const TripAiRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("disclosure"), conversationId: uuidSchema.optional(), tripId: uuidSchema.optional() }).strict(),
  z.object({ action: z.literal("accept_disclosure"), conversationId: uuidSchema }).strict(),
  z.object({ action: z.literal("chat"), conversationId: uuidSchema, message: z.string().trim().min(1).max(4000) }).strict(),
  z.object({ action: z.literal("create_trip"), conversationId: uuidSchema, messageId: uuidSchema, idempotencyKey: uuidSchema, confirmed: z.literal(true), trip: z.object({
    name: z.string().trim().min(2).max(100), origin: z.string().trim().min(1).max(120), destination: z.string().trim().min(1).max(120),
    startDate: z.string().date(), endDate: z.string().date(), baseCurrency: z.string().regex(/^[A-Z]{3}$/), timezone: z.string().min(1).max(100),
    groupSize: z.number().int().min(1).max(100).nullable(), travelPreferences: z.string().trim().max(400), estimatedBudget: TripAiBudgetSchema.nullable(),
    stops: z.array(z.object({ id: uuidSchema, name: z.string().trim().min(1).max(120), address: z.string().trim().max(240), arrival: z.string().max(32), departure: z.string().max(32), stayMinutes: z.number().int().nonnegative().max(43200).nullable(), notes: z.string().trim().max(2000) }).strict()).max(48),
    travelModes: z.array(routeModeSchema).min(1).max(49),
  }).strict() }).strict(),
  z.object({ action: z.literal("create_trip_invite"), conversationId: uuidSchema, tripId: uuidSchema, confirmed: z.literal(true) }).strict(),
  z.object({ action: z.literal("apply_route_proposal"), conversationId: uuidSchema, messageId: uuidSchema, expectedRouteVersion: z.number().int().nonnegative(), confirmed: z.literal(true) }).strict(),
]);
export type TripAiRequest = z.infer<typeof TripAiRequestSchema>;

export const TripAiResponseSchema = z.object({
  conversationId: uuidSchema,
  intent: TripAiIntentSchema,
  message: z.string().trim().min(1).max(5000),
  sources: z.array(TripAiSourceSchema).max(20),
  artifact: TripAiArtifactSchema.nullable().default(null),
  status: TripAiStatusSchema,
}).strict();
export type TripAiResponse = z.infer<typeof TripAiResponseSchema>;

export const TripAiDisclosureResponseSchema = z.object({
  type: z.literal("disclosure"),
  conversationId: uuidSchema,
  disclosure: z.literal(AI_PRIVACY_DISCLOSURE),
}).strict();
export const TripAiConsentResponseSchema = z.object({ type: z.literal("consent_saved"), conversationId: uuidSchema }).strict();
export const TripAiTripCreatedResponseSchema = z.object({ type: z.literal("trip_created"), tripId: uuidSchema }).strict();
export const TripAiInviteCreatedResponseSchema = z.object({ type: z.literal("invite_created"), tripId: uuidSchema, inviteCode: z.string().regex(/^[0-9a-f]{64}$/) }).strict();
export const TripAiRouteAppliedResponseSchema = z.object({ type: z.literal("route_applied"), tripId: uuidSchema, routeVersion: z.number().int().nonnegative() }).strict();
export const TripAiApiResponseSchema = z.union([TripAiResponseSchema, TripAiDisclosureResponseSchema, TripAiConsentResponseSchema, TripAiTripCreatedResponseSchema, TripAiInviteCreatedResponseSchema, TripAiRouteAppliedResponseSchema]);
export type TripAiCreateTripInput = Extract<z.infer<typeof TripAiRequestSchema>, { action: "create_trip" }>;
export type TripAiApplyRouteInput = Extract<z.infer<typeof TripAiRequestSchema>, { action: "apply_route_proposal" }>;
export const TripAiMessageSchema = z.object({
  id: uuidSchema,
  conversation_id: uuidSchema,
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1).max(5000),
  intent: TripAiIntentSchema.nullable(),
  sources: z.array(TripAiSourceSchema).max(20),
  artifact: TripAiArtifactSchema.nullable(),
  created_at: z.string().datetime({ offset: true }),
}).strict();

export const TripAiModelOutputSchema = z.object({
  intent: TripAiIntentSchema,
  message: z.string().trim().min(1).max(5000),
  artifact: TripAiModelArtifactSchema.nullable(),
}).strict();
export type TripAiModelOutput = z.infer<typeof TripAiModelOutputSchema>;

const costJsonProperties = {
  lowPaise: { type: "INTEGER" }, highPaise: { type: "INTEGER" }, assumptions: { type: "STRING" },
} as const;
const evidenceJsonSchema = {
  type: "OBJECT", properties: {
    label: { type: "STRING", enum: ["source_backed", "estimate", "suggestion"] },
    sourceIds: { type: "ARRAY", items: { type: "STRING" } },
  }, required: ["label", "sourceIds"],
} as const;

export const tripAiModelJsonSchema = {
  type: "OBJECT",
  properties: {
    intent: { type: "STRING", enum: tripAiIntents },
    message: { type: "STRING" },
    artifact: {
      type: "OBJECT", nullable: true,
      properties: {
        type: { type: "STRING", enum: ["itinerary", "budget", "route_proposal"] },
        tripId: { type: "STRING" }, baseRouteVersion: { type: "INTEGER" },
        operation: { type: "OBJECT", properties: {
          type: { type: "STRING", enum: ["reorder", "insert", "delete"] }, stopIds: { type: "ARRAY", items: { type: "STRING" } },
          newSegmentModes: { type: "ARRAY", items: { type: "OBJECT", properties: { fromStopId: { type: "STRING" }, toStopId: { type: "STRING" }, mode: { type: "STRING", enum: ["car_cab", "bus", "train", "flight", "bike", "walking"] } } } },
          afterStopId: { type: "STRING" }, stopId: { type: "STRING" }, name: { type: "STRING" }, address: { type: "STRING" }, notes: { type: "STRING" },
          modes: { type: "ARRAY", items: { type: "STRING", enum: ["car_cab", "bus", "train", "flight", "bike", "walking"] } },
          bridgeMode: { type: "STRING", enum: ["car_cab", "bus", "train", "flight", "bike", "walking"] },
        } },
        destination: { type: "STRING" },
        days: { type: "ARRAY", items: { type: "OBJECT", properties: {
          dayNumber: { type: "INTEGER" }, date: { type: "STRING", nullable: true },
          stops: { type: "ARRAY", items: { type: "OBJECT", properties: {
            id: { type: "STRING" }, name: { type: "STRING" }, locationDescription: { type: "STRING" }, notes: { type: "STRING" },
            evidence: evidenceJsonSchema,
            activities: { type: "ARRAY", items: { type: "OBJECT", properties: {
              id: { type: "STRING" }, title: { type: "STRING" }, timeBlock: { type: "STRING" }, notes: { type: "STRING" },
              suggestedTransport: { type: "STRING", enum: ["car_cab", "bus", "train", "flight", "bike", "walking"], nullable: true },
              estimatedTravelMinutes: { type: "INTEGER", nullable: true }, costEstimate: { type: "OBJECT", nullable: true, properties: costJsonProperties }, evidence: evidenceJsonSchema,
            }, required: ["id", "title", "timeBlock", "notes", "suggestedTransport", "estimatedTravelMinutes", "costEstimate", "evidence"] } },
          }, required: ["id", "name", "locationDescription", "notes", "activities", "evidence"] } },
        }, required: ["dayNumber", "date", "stops"] } },
        currency: { type: "STRING", enum: ["INR"] }, groupSize: { type: "INTEGER", nullable: true },
        categories: { type: "ARRAY", items: { type: "OBJECT", properties: {
          category: { type: "STRING", enum: ["accommodation", "transport", "food", "activities", "other"] },
          estimate: { type: "OBJECT", properties: costJsonProperties }, evidence: evidenceJsonSchema,
        }, required: ["category", "estimate", "evidence"] } },
        totalEstimate: { type: "OBJECT", properties: costJsonProperties },
        perPersonEstimate: { type: "OBJECT", nullable: true, properties: costJsonProperties },
        assumptions: { type: "ARRAY", items: { type: "STRING" } },
      },
    },
  },
  required: ["intent", "message", "artifact"],
  propertyOrdering: ["intent", "message", "artifact"],
} as const;
