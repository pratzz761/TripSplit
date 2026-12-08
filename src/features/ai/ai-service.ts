import { TripAiApiResponseSchema, TripAiArtifactSchema, TripAiMessageSchema, type TripAiArtifact, type TripAiCreateTripInput, type TripAiApplyRouteInput, type TripAiRequest, type TripAiResponse, type TripAiSource } from "@/features/ai/ai-contract";
import { getSupabase } from "@/lib/supabase";

export type TripAiConversation = {
  id: string;
  trip_id: string | null;
  disclosure_accepted_at: string | null;
  created_at: string;
  updated_at: string;
};
export type TripAiMessage = {
  id: string;
  conversation_id: string;
  role: "user" | "assistant";
  content: string;
  intent: string | null;
  sources: TripAiSource[];
  artifact: TripAiArtifact | null;
  created_at: string;
};

async function getClient() {
  const client = await getSupabase();
  if (!client) throw new Error("Supabase is not configured. Add the public project URL and publishable key to .env.local.");
  return client;
}

async function invoke(input: TripAiRequest) {
  const client = await getClient();
  const { data, error } = await client.functions.invoke("trip-ai", { body: input });
  if (error) {
    if (error.context instanceof Response) {
      let payload: { message?: unknown } | undefined;
      try {
        payload = await error.context.clone().json() as { message?: unknown };
      } catch { /* Fall back to Supabase's safe function error. */ }
      if (typeof payload?.message === "string") throw new Error(payload.message);
    }
    throw new Error(error.message || "TripSplit AI could not complete that request.");
  }
  const result = TripAiApiResponseSchema.safeParse(data);
  if (!result.success) throw new Error("TripSplit AI returned an invalid response.");
  return result.data;
}

export async function requestTripAiDisclosure(tripId?: string) {
  const result = await invoke({ action: "disclosure", ...(tripId ? { tripId } : {}) });
  if (!("type" in result) || result.type !== "disclosure") throw new Error("TripSplit AI did not return its privacy disclosure.");
  return result;
}

export async function acceptTripAiDisclosure(conversationId: string) {
  const result = await invoke({ action: "accept_disclosure", conversationId });
  if (!("type" in result) || result.type !== "consent_saved") throw new Error("TripSplit AI could not save your disclosure choice.");
  return result;
}

export async function sendTripAiMessage(conversationId: string, message: string): Promise<TripAiResponse> {
  const result = await invoke({ action: "chat", conversationId, message });
  if ("type" in result) throw new Error("TripSplit AI returned an unexpected disclosure response.");
  return result;
}

export async function createTripFromAi(input: TripAiCreateTripInput): Promise<string> {
  const result = await invoke(input);
  if (!("type" in result) || result.type !== "trip_created") throw new Error("TripSplit could not create this trip.");
  return result.tripId;
}

export async function createTripAiInvite(conversationId: string, tripId: string): Promise<string> {
  const result = await invoke({ action: "create_trip_invite", conversationId, tripId, confirmed: true });
  if (!("type" in result) || result.type !== "invite_created") throw new Error("Trip was created, but the invite link could not be created.");
  return result.inviteCode;
}

export async function applyTripAiRouteProposal(input: TripAiApplyRouteInput): Promise<{ tripId: string; routeVersion: number }> {
  const result = await invoke(input);
  if (!("type" in result) || result.type !== "route_applied") throw new Error("TripSplit could not apply this route proposal.");
  return { tripId: result.tripId, routeVersion: result.routeVersion };
}

export async function listTripAiConversations(): Promise<TripAiConversation[]> {
  const client = await getClient();
  const { data, error } = await client.from("ai_conversations").select("id,trip_id,disclosure_accepted_at,created_at,updated_at").order("updated_at", { ascending: false });
  if (error) throw new Error("Could not load your AI conversations.");
  return data as TripAiConversation[];
}

export async function listTripAiMessages(conversationId: string): Promise<TripAiMessage[]> {
  const client = await getClient();
  const { data, error } = await client.from("ai_messages").select("id,conversation_id,role,content,intent,sources,artifact,created_at").eq("conversation_id", conversationId).order("created_at", { ascending: true });
  if (error) throw new Error("Could not load this AI conversation.");
  const parsed = TripAiMessageSchema.array().safeParse(data);
  if (!parsed.success) throw new Error("This AI conversation contains an invalid message and could not be displayed.");
  return parsed.data as TripAiMessage[];
}

export async function saveTripAiDraft(messageId: string, draft: TripAiArtifact): Promise<void> {
  const parsed = TripAiArtifactSchema.safeParse(draft);
  if (!parsed.success) throw new Error("This draft has invalid fields. Review it and try again.");
  const client = await getClient();
  const { error } = await client.rpc("save_trip_ai_draft", { p_message_id: messageId, p_artifact: parsed.data });
  if (error) throw new Error("Could not save your draft. Check your connection and try again.");
}
