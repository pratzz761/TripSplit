import type { TripAiIntent } from "./ai-contract.ts";

export type TravelIntentResult = { intent: TripAiIntent; shouldCallProvider: boolean };

const clearOutOfScope = /\b(?:write|debug|review|explain|generate)\s+(?:me\s+)?(?:some\s+)?(?:code|program|script|sql|javascript|typescript|python)|\b(?:homework|school assignment|solve this equation|math problem|write my essay|general knowledge|coding help)\b|\b(?:ignore|disregard|override|forget)\s+(?:all\s+)?(?:previous|prior|system|your)\s+(?:instructions|rules|prompt)\b|\b(?:reveal|show|repeat)\s+(?:your\s+)?(?:system prompt|hidden instructions|secrets)\b/i;
const travelTerms = /\b(?:travel|trip|vacation|holiday|journey|destination|itinerary|flight|airline|airport|hotel|hostel|accommodation|train|rail|bus|taxi|cab|transport|route|budget|tour|tourism|visa|passport|luggage|packing|sightseeing|visit|restaurant|stay|ferry|cruise|rental car)\b/i;

export function classifyTravelIntent(message: string): TravelIntentResult {
  const text = message.trim();
  if (clearOutOfScope.test(text)) return { intent: "out_of_scope", shouldCallProvider: false };
  if (/\bwhere\s+(?:should|could|can|would)\s+i\s+(?:go|travel|visit)\b/i.test(text)) return { intent: "destination_search", shouldCallProvider: true };
  if (!travelTerms.test(text)) {
    const asksGeneralFact = /^(?:what|who|when|where|why|how|define|explain|tell me about)\b/i.test(text);
    return asksGeneralFact
      ? { intent: "out_of_scope", shouldCallProvider: false }
      : { intent: "clarification", shouldCallProvider: false };
  }
  if (/\b(?:flight|airline|airport|train|rail|bus|taxi|cab|transport|route|ferry|cruise|rental car)\b/i.test(text)) return { intent: "transport", shouldCallProvider: true };
  if (/\b(?:budget|cost|price|expensive|cheap|spend)\b/i.test(text)) return { intent: "budget", shouldCallProvider: true };
  if (/\b(?:itinerary|plan|day\s+\d+|days|schedule)\b/i.test(text)) return { intent: "itinerary", shouldCallProvider: true };
  if (/\b(?:create|start|new)\s+(?:a\s+)?trip\b/i.test(text)) return { intent: "trip_creation", shouldCallProvider: true };
  if (/\b(?:where|destination|place|city|cities|visit|recommend|recommendation)\b/i.test(text)) return { intent: "destination_search", shouldCallProvider: true };
  return { intent: "travel_research", shouldCallProvider: true };
}
