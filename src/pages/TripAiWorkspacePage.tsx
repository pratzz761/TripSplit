import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, BookmarkCheck, CalendarDays, Check, CircleHelp, Clock3, LoaderCircle, MapPin, Plus, RotateCcw, Send, Sparkles, Trash2, X } from "lucide-react";
import {
  TripAiArtifactSchema,
  type TripAiArtifact,
} from "@/features/ai/ai-contract";
import {
  acceptTripAiDisclosure,
  createTripAiInvite,
  createTripFromAi,
  listTripAiConversations,
  listTripAiMessages,
  requestTripAiDisclosure,
  saveTripAiDraft,
  sendTripAiMessage,
  type TripAiMessage,
} from "@/features/ai/ai-service";
import { paisePerPerson, recalculateBudgetTotals } from "@/features/ai/budget-domain";
import { TripCreationPreview } from "@/features/ai/TripCreationPreview";

type EditableArtifact = Extract<TripAiArtifact, { type: "itinerary" | "budget" }>;

const starters = [
  { icon: MapPin, label: "Find a destination", prompt: "Recommend a few destinations in India for a 5-day trip with a budget of ₹25,000 per person." },
  { icon: CalendarDays, label: "Build an itinerary", prompt: "Create a relaxed 3-day itinerary for Jaipur with local food, historic places, and time to rest." },
  { icon: CircleHelp, label: "Compare places", prompt: "Compare Udaipur and Jodhpur for a 4-day family trip. Include practical travel information and sources." },
  { icon: Clock3, label: "Plan a budget", prompt: "Estimate a 4-day Jaipur trip budget for 3 people, including stay, transport, food, activities, and other costs. State assumptions." },
];

function formatPaise(paise: number) {
  const rupees = Math.trunc(paise / 100);
  const remainder = String(paise % 100).padStart(2, "0");
  return `₹${rupees.toLocaleString("en-IN")}.${remainder}`;
}

function titleForConversation(messages: TripAiMessage[] | undefined) {
  return messages?.find((message) => message.role === "user")?.content.slice(0, 52) || "New planning session";
}

function EvidenceBadge({ label }: { label: "source_backed" | "estimate" | "suggestion" }) {
  const copy = label === "source_backed" ? "Source-backed fact" : label === "estimate" ? "Approximate estimate" : "Planning suggestion";
  return <span className="inline-flex rounded-full border border-(--border) bg-(--surface-elevated) px-2.5 py-1 text-[11px] font-medium text-(--text-secondary)">{copy}</span>;
}

export function TripAiWorkspacePage() {
  const { conversationId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [draftText, setDraftText] = useState("");
  const [pendingPrompt, setPendingPrompt] = useState("");
  const [disclosure, setDisclosure] = useState<{ conversationId: string; text: string } | null>(null);
  const [accepting, setAccepting] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [serviceError, setServiceError] = useState("");
  const [showHistoryOnMobile, setShowHistoryOnMobile] = useState(false);
  const [editableDrafts, setEditableDrafts] = useState<Record<string, EditableArtifact>>({});
  const [savingDraftId, setSavingDraftId] = useState("");
  const [savedDraftIds, setSavedDraftIds] = useState<string[]>([]);
  const [tripPreviewMessageId, setTripPreviewMessageId] = useState("");
  const [creatingTrip, setCreatingTrip] = useState(false);
  const [createTripError, setCreateTripError] = useState("");

  const conversationsQuery = useQuery({ queryKey: ["trip-ai-conversations"], queryFn: listTripAiConversations });
  const messagesQuery = useQuery({ queryKey: ["trip-ai-messages", conversationId], queryFn: () => listTripAiMessages(conversationId!), enabled: Boolean(conversationId) });
  const messages = messagesQuery.data ?? [];
  const activeConversation = conversationsQuery.data?.find((conversation) => conversation.id === conversationId);
  const consentAccepted = Boolean(activeConversation?.disclosure_accepted_at);

  useEffect(() => {
    if (!conversationId || !activeConversation || activeConversation.disclosure_accepted_at || disclosure?.conversationId === conversationId) return;
    let active = true;
    void requestTripAiDisclosure(conversationId).then((result) => {
      if (active) { setDisclosure({ conversationId: result.conversationId, text: result.disclosure }); setServiceError(""); }
    }).catch((error: unknown) => {
      if (active) setServiceError(error instanceof Error ? error.message : "Could not load the privacy notice.");
    });
    return () => { active = false; };
  }, [conversationId, activeConversation, disclosure]);

  async function startConversation(prompt = "") {
    setPendingPrompt(prompt);
    setDraftText(prompt);
    try {
      const result = await requestTripAiDisclosure();
      setDisclosure({ conversationId: result.conversationId, text: result.disclosure });
      await queryClient.invalidateQueries({ queryKey: ["trip-ai-conversations"] });
      navigate(`/assistant/${result.conversationId}`);
    } catch (error) {
      setServiceError(error instanceof Error ? error.message : "Could not start a planning session.");
    }
  }

  async function createConversation() {
    try {
      const result = await requestTripAiDisclosure();
      setDisclosure({ conversationId: result.conversationId, text: result.disclosure });
      setPendingPrompt("");
      setDraftText("");
      await queryClient.invalidateQueries({ queryKey: ["trip-ai-conversations"] });
      navigate(`/assistant/${result.conversationId}`);
    } catch (error) {
      setServiceError(error instanceof Error ? error.message : "Could not start a planning session.");
    }
  }

  async function acceptDisclosure() {
    if (!disclosure) return;
    setAccepting(true);
    try {
      await acceptTripAiDisclosure(disclosure.conversationId);
      await queryClient.invalidateQueries({ queryKey: ["trip-ai-conversations"] });
      setDisclosure(null);
      if (pendingPrompt.trim()) await sendMessage(pendingPrompt.trim(), disclosure.conversationId);
    } catch (error) {
      setServiceError(error instanceof Error ? error.message : "Could not save your privacy choice.");
    } finally {
      setAccepting(false);
    }
  }

  async function sendMessage(text = draftText.trim(), id = conversationId) {
    if (!id || !text || sending) return;
    setSending(true);
    setSendError("");
    setServiceError("");
    setDraftText("");
    setPendingPrompt("");
    try {
      await sendTripAiMessage(id, text);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["trip-ai-messages", id] }),
        queryClient.invalidateQueries({ queryKey: ["trip-ai-conversations"] }),
      ]);
    } catch (error) {
      setDraftText(text);
      setSendError(error instanceof Error ? error.message : "Your request did not finish. Please try again.");
    } finally {
      setSending(false);
    }
  }

  async function submitPrompt(prompt: string) {
    if (!conversationId) {
      await startConversation(prompt);
      return;
    }
    if (!consentAccepted) {
      setPendingPrompt(prompt);
      setDraftText(prompt);
      return;
    }
    await sendMessage(prompt);
  }

  function replaceDraft(messageId: string, draft: EditableArtifact) {
    const parsed = TripAiArtifactSchema.safeParse(draft);
    if (parsed.success && (parsed.data.type === "itinerary" || parsed.data.type === "budget")) {
      const nextDraft: EditableArtifact = parsed.data;
      setEditableDrafts((current) => ({ ...current, [messageId]: nextDraft }));
    }
  }

  async function saveDraft(messageId: string, original: EditableArtifact) {
    const draft = editableDrafts[messageId] ?? original;
    setSavingDraftId(messageId);
    setServiceError("");
    try {
      await saveTripAiDraft(messageId, draft);
      await queryClient.invalidateQueries({ queryKey: ["trip-ai-messages", conversationId] });
      setSavedDraftIds((current) => [...new Set([...current, messageId])]);
    } catch (error) {
      setServiceError(error instanceof Error ? error.message : "Could not save your draft.");
    } finally {
      setSavingDraftId("");
    }
  }

  async function confirmTripCreation(messageId: string, value: { idempotencyKey: string; trip: Parameters<typeof createTripFromAi>[0]["trip"] }) {
    if (!conversationId || creatingTrip) return;
    setCreatingTrip(true); setCreateTripError("");
    try {
      const tripId = await createTripFromAi({ action: "create_trip", conversationId, messageId, confirmed: true, idempotencyKey: value.idempotencyKey, trip: value.trip });
      await queryClient.invalidateQueries({ queryKey: ["trips"] });
      try {
        const inviteCode = await createTripAiInvite(conversationId, tripId);
        navigate(`/trips/${tripId}/members`, { replace: true, state: { aiTripCreated: true, aiInviteCode: inviteCode } });
      } catch (inviteError) {
        navigate(`/trips/${tripId}/members`, { replace: true, state: { aiTripCreated: true, aiInviteError: inviteError instanceof Error ? inviteError.message : "The trip was created, but its invitation link is unavailable." } });
      }
    } catch (error) {
      setCreateTripError(error instanceof Error ? error.message : "TripSplit could not create this trip.");
    } finally { setCreatingTrip(false); }
  }

  return <div className="-mx-4 -my-6 relative flex min-h-[calc(100vh-138px)] w-[calc(100%+2rem)] overflow-hidden bg-(--background) sm:-mx-6 sm:w-[calc(100%+3rem)] md:-mx-8 md:-my-9 md:min-h-[calc(100vh-137px)] md:w-[calc(100%+4rem)]">
    <aside className={`${showHistoryOnMobile ? "flex fixed inset-x-0 bottom-0 top-[68px] z-30" : "hidden"} flex-col border-r border-(--border) bg-(--surface) md:static md:flex md:w-[280px] md:shrink-0`} aria-label="Conversation history">
      <div className="flex items-center justify-between border-b border-(--border) px-4 py-4">
        <div><p className="text-xs font-semibold uppercase tracking-[0.12em] text-(--text-muted)">Your workspace</p><h1 className="mt-1 text-lg font-semibold">Travel assistant</h1></div>
        <div className="flex items-center gap-1"><button type="button" onClick={() => void createConversation()} aria-label="Start a new conversation" className="grid size-10 place-items-center rounded-lg border border-(--border) text-(--brand-primary) hover:bg-(--surface-soft)"><Plus className="size-5" /></button><button type="button" onClick={() => setShowHistoryOnMobile(false)} aria-label="Close conversation history" className="grid size-10 place-items-center rounded-lg text-(--text-muted) md:hidden"><X className="size-5" /></button></div>
      </div>
      <div className="flex-1 overflow-y-auto p-3">
        {conversationsQuery.isLoading && <p role="status" className="px-2 py-4 text-sm text-(--text-muted)">Loading conversations…</p>}
        {conversationsQuery.isError && <p role="alert" className="px-2 py-4 text-sm text-(--danger)">Conversation history could not load. Refresh to try again.</p>}
        {(conversationsQuery.data ?? []).map((conversation) => <ConversationHistoryItem key={conversation.id} conversationId={conversation.id} active={conversation.id === conversationId} onSelect={() => { setDisclosure(null); setPendingPrompt(""); setDraftText(""); setSendError(""); navigate(`/assistant/${conversation.id}`); setShowHistoryOnMobile(false); }} />)}
        {conversationsQuery.data?.length === 0 && <p className="px-2 py-4 text-sm leading-6 text-(--text-muted)">Your saved planning conversations will appear here.</p>}
      </div>
      <p className="border-t border-(--border) px-4 py-3 text-xs leading-5 text-(--text-muted)">AI ideas are drafts. Check important details with official sources.</p>
    </aside>

    <section className="flex min-w-0 flex-1 flex-col">
      <div className="flex h-[60px] shrink-0 items-center justify-between border-b border-(--border) bg-(--surface)/80 px-4 md:hidden">
        <button type="button" onClick={() => setShowHistoryOnMobile(true)} className="inline-flex items-center gap-2 text-sm font-medium text-(--text-primary)"><ArrowLeft className="size-4" /> History</button>
        <span className="text-sm font-medium">Travel assistant</span>
        <button type="button" onClick={() => void createConversation()} aria-label="Start a new conversation" className="grid size-9 place-items-center rounded-lg border border-(--border) text-(--brand-primary)"><Plus className="size-5" /></button>
      </div>

      {serviceError && <div role="alert" className="mx-4 mt-4 rounded-lg border border-(--danger)/30 bg-(--danger)/5 p-3 text-sm text-(--danger) md:mx-8">{serviceError}</div>}
      {disclosure && <div className="mx-auto mt-6 w-[min(760px,calc(100%-2rem))] rounded-2xl border border-(--brand-warm)/55 bg-(--surface) p-5 shadow-sm sm:p-7" role="dialog" aria-labelledby="ai-privacy-title" aria-modal="true">
        <div className="grid size-11 place-items-center rounded-xl bg-(--surface-soft) text-(--brand-primary)"><CircleHelp aria-hidden="true" className="size-5" /></div>
        <h2 id="ai-privacy-title" className="mt-4 text-xl font-semibold">Before we plan together</h2>
        <p className="mt-3 text-sm leading-6 text-(--text-secondary)">{disclosure.text}</p>
        <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" onClick={() => { setDisclosure(null); setPendingPrompt(""); setDraftText(""); navigate("/assistant", { replace: true }); }} className="min-h-11 rounded-lg border border-(--border) px-4 text-sm font-medium text-(--text-secondary)">Not now</button>
          <button type="button" onClick={() => void acceptDisclosure()} disabled={accepting} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-(--brand-primary) px-4 text-sm font-medium text-white hover:bg-(--brand-primary-hover) disabled:opacity-60">{accepting && <LoaderCircle className="size-4 animate-spin" />}Accept and continue</button>
        </div>
      </div>}

      <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6 md:px-8">
        {messagesQuery.isLoading && <p role="status" className="mx-auto mt-14 max-w-xl text-center text-sm text-(--text-muted)">Loading this conversation…</p>}
        {messagesQuery.isError && <div className="mx-auto mt-14 max-w-xl rounded-xl border border-(--danger)/30 bg-(--surface) p-5 text-center"><p role="alert" className="text-sm text-(--danger)">This conversation could not be loaded.</p><button type="button" onClick={() => void messagesQuery.refetch()} className="mt-3 text-sm font-medium text-(--brand-primary) underline">Try again</button></div>}
        {!conversationId && <Welcome onPrompt={(prompt) => void submitPrompt(prompt)} />}
        {conversationId && !messagesQuery.isLoading && !messagesQuery.isError && messages.length === 0 && !disclosure && <Welcome onPrompt={(prompt) => void submitPrompt(prompt)} compact />}
        <div className="mx-auto max-w-[860px] space-y-5">
          {messages.map((message) => <article key={message.id} className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}>
            <div className={`w-full max-w-[760px] ${message.role === "user" ? "rounded-2xl rounded-br-md bg-(--brand-primary) px-4 py-3 text-white sm:w-auto" : "rounded-2xl border border-(--border) bg-(--surface) p-4 shadow-[0_2px_12px_rgba(41,45,39,0.035)] sm:p-5"}`}>
              {message.role === "assistant" && <div className="mb-3 flex flex-wrap items-center gap-2 text-xs font-semibold text-(--brand-primary)"><Sparkles className="size-4" /> TripSplit travel assistant <span className="font-normal text-(--text-muted)">· {message.artifact ? "Editable planning draft" : message.sources.length ? "Research summary · source links attached" : "Unverified planning suggestion"}</span></div>}
              <p className={`whitespace-pre-wrap text-sm leading-6 ${message.role === "user" ? "text-white" : "text-(--text-primary)"}`}>{message.content}</p>
              {message.role === "assistant" && message.sources.length > 0 && <section className="mt-4 border-t border-(--border) pt-3" aria-label="Retrieved sources">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-(--text-muted)">Retrieved sources</p>
                <ul className="grid gap-2 sm:grid-cols-2">{message.sources.map((source) => <li key={source.id} className="rounded-lg border border-(--border) bg-(--surface-elevated) p-3">
                  <a href={source.url} target="_blank" rel="noreferrer" className="text-sm font-medium text-(--brand-primary) underline decoration-(--brand-primary)/35 underline-offset-2">{source.title}</a>
                  <p className="mt-1 break-all text-[11px] text-(--text-muted)">{source.url}</p>
                  <p className="mt-1 text-[11px] text-(--text-muted)">Retrieved {new Date(source.retrievedAt).toLocaleString()}</p>
                </li>)}</ul>
              </section>}
              {!message.sources.length && message.role === "assistant" && message.intent && !["out_of_scope", "clarification"].includes(message.intent) && <p className="mt-3 text-xs text-(--text-muted)">No verifiable web source was returned for this answer. Treat details as suggestions and check current information with official providers.</p>}
              {message.role === "assistant" && message.artifact && message.artifact.type !== "route_proposal" && <DraftEditor messageId={message.id} original={message.artifact as EditableArtifact} draft={editableDrafts[message.id] ?? message.artifact as EditableArtifact} onChange={(value) => replaceDraft(message.id, value)} onSave={() => void saveDraft(message.id, message.artifact as EditableArtifact)} onRegenerate={(prompt) => void sendMessage(prompt)} saving={savingDraftId === message.id} saved={savedDraftIds.includes(message.id)} />}
              {message.role === "assistant" && message.artifact?.type === "itinerary" && <div className="mt-4"><button type="button" onClick={() => { setTripPreviewMessageId((current) => current === message.id ? "" : message.id); setCreateTripError(""); }} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-(--brand-primary) px-3.5 text-sm font-medium text-white hover:bg-(--brand-primary-hover)"><Plus className="size-4" />{tripPreviewMessageId === message.id ? "Close trip preview" : "Use itinerary to create trip"}</button>{tripPreviewMessageId === message.id && conversationId && <TripCreationPreview itinerary={editableDrafts[message.id]?.type === "itinerary" ? editableDrafts[message.id] as Extract<TripAiArtifact, { type: "itinerary" }> : message.artifact as Extract<TripAiArtifact, { type: "itinerary" }>} budget={[...messages].reverse().find((item) => item.artifact?.type === "budget")?.artifact as Extract<TripAiArtifact, { type: "budget" }> | undefined} pending={creatingTrip} error={createTripError} onCancel={() => setTripPreviewMessageId("")} onCreate={(value) => void confirmTripCreation(message.id, value)} />}</div>}
              {message.role === "assistant" && message.artifact?.type === "route_proposal" && <p className="mt-4 rounded-lg bg-(--surface-elevated) p-3 text-xs text-(--text-secondary)">This is a contextual route suggestion. Open it from the trip assistant panel to review and apply it safely.</p>}
            </div>
          </article>)}
          {sending && <div role="status" className="flex items-center gap-3 rounded-xl border border-(--border) bg-(--surface) px-4 py-3 text-sm text-(--text-secondary)"><LoaderCircle className="size-4 animate-spin text-(--brand-primary)" />Searching travel sources and preparing your plan…</div>}
          {sendError && <div role="alert" className="rounded-xl border border-(--danger)/30 bg-(--surface) p-4 text-sm text-(--danger)"><p>{sendError}</p><button type="button" onClick={() => void sendMessage(draftText)} disabled={sending} className="mt-3 inline-flex items-center gap-2 font-medium underline"><RotateCcw className="size-4" /> Retry request</button></div>}
        </div>
      </div>

      <div className="border-t border-(--border) bg-(--surface) px-3 py-3 sm:px-5 md:px-8 md:py-4">
        <form className="mx-auto max-w-[860px]" onSubmit={(event) => { event.preventDefault(); if (!conversationId) void startConversation(draftText.trim()); else if (consentAccepted) void sendMessage(); else setPendingPrompt(draftText.trim()); }}>
          <label htmlFor="trip-ai-message" className="sr-only">Ask about travel planning</label>
          <div className="flex items-end gap-2 rounded-2xl border border-(--border) bg-(--surface-elevated) p-2 focus-within:border-(--brand-primary)/65">
            <textarea id="trip-ai-message" value={draftText} onChange={(event) => setDraftText(event.target.value)} maxLength={4000} rows={2} placeholder="Ask about destinations, a route, an itinerary, or a trip budget…" disabled={sending || Boolean(disclosure)} className="min-h-[54px] max-h-40 min-w-0 flex-1 resize-y bg-transparent px-2 py-2 text-sm leading-6 text-(--text-primary) placeholder:text-(--text-muted) focus:outline-none disabled:opacity-55" />
            <button type="submit" aria-label="Send travel request" disabled={!draftText.trim() || sending || Boolean(disclosure)} className="grid size-11 shrink-0 place-items-center rounded-xl bg-(--brand-primary) text-white hover:bg-(--brand-primary-hover) disabled:cursor-not-allowed disabled:opacity-50"><Send className="size-4" /></button>
          </div>
          <div className="mt-2 flex flex-col justify-between gap-1 px-1 text-[11px] text-(--text-muted) sm:flex-row"><span>AI plans are drafts; check important details before you travel.</span><span>{draftText.length}/4000</span></div>
        </form>
      </div>
    </section>
  </div>;
}

function ConversationHistoryItem({ conversationId, active, onSelect }: { conversationId: string; active: boolean; onSelect: () => void }) {
  const query = useQuery({ queryKey: ["trip-ai-history-preview", conversationId], queryFn: () => listTripAiMessages(conversationId), staleTime: 60_000 });
  return <button type="button" onClick={onSelect} className={`mb-1 w-full rounded-lg px-3 py-3 text-left ${active ? "bg-(--surface-soft)" : "hover:bg-(--surface-elevated)"}`}>
    <span className="block truncate text-sm font-medium text-(--text-primary)">{titleForConversation(query.data)}</span>
    <span className="mt-1 block text-xs text-(--text-muted)">{query.data?.at(-1)?.created_at ? new Date(query.data.at(-1)!.created_at).toLocaleDateString() : "Planning session"}</span>
  </button>;
}

function Welcome({ onPrompt, compact = false }: { onPrompt: (prompt: string) => void; compact?: boolean }) {
  return <section className={`mx-auto max-w-[780px] ${compact ? "mb-8" : "py-8 sm:py-14"}`}>
    <span className="inline-flex items-center gap-2 rounded-full border border-(--brand-primary)/20 bg-(--surface-soft) px-3 py-1.5 text-xs font-medium text-(--brand-primary)"><Sparkles className="size-3.5" /> Your travel planning companion</span>
    <h2 className="mt-5 max-w-[680px] font-editorial text-4xl leading-[1.04] tracking-[-0.025em] text-(--text-primary) sm:text-5xl">A little inspiration.<br />A plan that feels like yours.</h2>
    <p className="mt-4 max-w-[610px] text-sm leading-6 text-(--text-secondary) sm:text-base">Explore places, compare ideas, sketch out each day, and shape a budget. Review an itinerary and choose whether to turn it into a shared TripSplit trip.</p>
    <div className="mt-7 grid gap-3 sm:grid-cols-2">{starters.map(({ icon: Icon, label, prompt }) => <button key={label} type="button" onClick={() => onPrompt(prompt)} className="motion-soft flex min-h-[94px] items-start gap-3 rounded-xl border border-(--border) bg-(--surface) p-4 text-left hover:border-(--brand-primary)/45 hover:shadow-sm">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-(--surface-soft) text-(--brand-primary)"><Icon className="size-4" /></span><span><span className="block text-sm font-semibold text-(--text-primary)">{label}</span><span className="mt-1 line-clamp-2 block text-xs leading-5 text-(--text-muted)">{prompt}</span></span>
    </button>)}</div>
    {compact && <p className="mt-5 text-xs text-(--text-muted)">You can also type your own request below.</p>}
  </section>;
}

function DraftEditor({ messageId, original, draft, onChange, onSave, onRegenerate, saving, saved }: { messageId: string; original: EditableArtifact; draft: EditableArtifact; onChange: (value: EditableArtifact) => void; onSave: () => void; onRegenerate: (prompt: string) => void; saving: boolean; saved: boolean }) {
  if (draft.type === "itinerary") return <section className="mt-5 border-t border-(--border) pt-4" aria-label="Editable itinerary draft">
    <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-base font-semibold">Itinerary draft · {draft.destination}</h3><p className="mt-1 text-xs text-(--text-muted)">Edit the draft here, or open its trip preview for review and confirmation.</p></div><div className="flex items-center gap-2"><button type="button" onClick={() => onRegenerate(`Regenerate itinerary suggestions for ${draft.destination}. Keep the new result as a separate editable draft.`)} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-(--border) px-3 text-xs font-medium text-(--text-secondary)"><RotateCcw className="size-3.5" />Regenerate</button><button type="button" onClick={onSave} disabled={saving || JSON.stringify(draft) === JSON.stringify(original)} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-(--border) px-3 text-xs font-medium text-(--brand-primary) disabled:opacity-50">{saving ? <LoaderCircle className="size-3.5 animate-spin" /> : saved ? <Check className="size-3.5" /> : <BookmarkCheck className="size-3.5" />}{saving ? "Saving" : saved ? "Saved" : "Save draft"}</button></div></div>
    <div className="mt-4 space-y-4">{draft.days.map((day, dayIndex) => <div key={`${messageId}-${day.dayNumber}`} className="rounded-xl border border-(--border) bg-(--surface-elevated) p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-2"><span className="grid size-7 place-items-center rounded-full bg-(--brand-primary) text-xs font-semibold text-white">{day.dayNumber}</span><h4 className="font-semibold">Day {day.dayNumber}</h4><input aria-label={`Day ${day.dayNumber} date`} type="date" value={day.date ?? ""} onChange={(event) => { const days = [...draft.days]; days[dayIndex] = { ...day, date: event.target.value || null }; onChange({ ...draft, days }); }} className="ml-auto min-h-9 rounded-md border border-(--border) bg-(--surface) px-2 text-xs" /></div>
        <div className="mt-3 space-y-3">{day.stops.map((stop, stopIndex) => <div key={stop.id} className="border-l-2 border-(--brand-secondary)/55 pl-3">
        <div className="flex items-center gap-2"><MapPin className="size-4 shrink-0 text-(--brand-secondary)" /><input aria-label="Itinerary stop" value={stop.name} onChange={(event) => { const days = [...draft.days]; const stops = [...day.stops]; stops[stopIndex] = { ...stop, name: event.target.value }; days[dayIndex] = { ...day, stops }; onChange({ ...draft, days }); }} className="min-w-0 flex-1 rounded-md border border-(--border) bg-(--surface) px-2 py-1.5 text-sm font-medium" /><button type="button" aria-label={`Remove ${stop.name}`} onClick={() => { const days = [...draft.days]; days[dayIndex] = { ...day, stops: day.stops.filter((_, index) => index !== stopIndex) }; onChange({ ...draft, days }); }} className="grid size-8 place-items-center rounded-md text-(--text-muted) hover:bg-(--surface)"><Trash2 className="size-4" /></button></div>
        <input aria-label="Stop location description" value={stop.locationDescription} onChange={(event) => { const days = [...draft.days]; const stops = [...day.stops]; stops[stopIndex] = { ...stop, locationDescription: event.target.value }; days[dayIndex] = { ...day, stops }; onChange({ ...draft, days }); }} className="ml-6 mt-1 w-[calc(100%-1.5rem)] rounded-md border border-(--border) bg-(--surface) px-2 py-1.5 text-xs" placeholder="Area or location details" />
        <textarea aria-label="Stop notes" value={stop.notes} onChange={(event) => { const days = [...draft.days]; const stops = [...day.stops]; stops[stopIndex] = { ...stop, notes: event.target.value }; days[dayIndex] = { ...day, stops }; onChange({ ...draft, days }); }} maxLength={500} rows={2} className="ml-6 mt-2 w-[calc(100%-1.5rem)] resize-y rounded-md border border-(--border) bg-(--surface) px-2 py-1.5 text-xs" placeholder="Notes for this stop" />
        <div className="ml-6 mt-2"><EvidenceBadge label={stop.evidence.label} /></div>
        <div className="ml-6 mt-2 space-y-2">{stop.activities.map((activity, activityIndex) => <div key={activity.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-(--surface) p-2">
          <input aria-label="Activity" value={activity.title} onChange={(event) => { const days = [...draft.days]; const stops = [...day.stops]; const activities = [...stop.activities]; activities[activityIndex] = { ...activity, title: event.target.value }; stops[stopIndex] = { ...stop, activities }; days[dayIndex] = { ...day, stops }; onChange({ ...draft, days }); }} className="min-w-[150px] flex-1 rounded-md border border-(--border) px-2 py-1.5 text-xs" />
          <input aria-label="Suggested time" value={activity.timeBlock} onChange={(event) => { const days = [...draft.days]; const stops = [...day.stops]; const activities = [...stop.activities]; activities[activityIndex] = { ...activity, timeBlock: event.target.value }; stops[stopIndex] = { ...stop, activities }; days[dayIndex] = { ...day, stops }; onChange({ ...draft, days }); }} className="w-[130px] rounded-md border border-(--border) px-2 py-1.5 text-xs" placeholder="Suggested time" />
          <select aria-label="Suggested transport" value={activity.suggestedTransport ?? ""} onChange={(event) => { const days = [...draft.days]; const stops = [...day.stops]; const activities = [...stop.activities]; activities[activityIndex] = { ...activity, suggestedTransport: (event.target.value || null) as typeof activity.suggestedTransport }; stops[stopIndex] = { ...stop, activities }; days[dayIndex] = { ...day, stops }; onChange({ ...draft, days }); }} className="min-h-8 rounded-md border border-(--border) bg-(--surface) px-2 text-xs"><option value="">Transport</option><option value="car_cab">Car/Cab</option><option value="bus">Bus</option><option value="train">Train</option><option value="flight">Flight</option><option value="bike">Bike</option><option value="walking">Walking</option></select>
          <input aria-label="Estimated travel duration in minutes" type="number" min={0} max={100000} value={activity.estimatedTravelMinutes ?? ""} onChange={(event) => { const days = [...draft.days]; const stops = [...day.stops]; const activities = [...stop.activities]; activities[activityIndex] = { ...activity, estimatedTravelMinutes: event.target.value ? Number(event.target.value) : null }; stops[stopIndex] = { ...stop, activities }; days[dayIndex] = { ...day, stops }; onChange({ ...draft, days }); }} className="w-24 rounded-md border border-(--border) px-2 py-1.5 text-xs" placeholder="Minutes" />
          <EvidenceBadge label={activity.evidence.label} />
          <button type="button" aria-label="Remove activity" onClick={() => { const days = [...draft.days]; const stops = [...day.stops]; stops[stopIndex] = { ...stop, activities: stop.activities.filter((_, index) => index !== activityIndex) }; days[dayIndex] = { ...day, stops }; onChange({ ...draft, days }); }} className="grid size-7 place-items-center rounded text-(--text-muted) hover:bg-(--surface-elevated)"><Trash2 className="size-3.5" /></button>
          <input aria-label="Activity notes" value={activity.notes} onChange={(event) => { const days = [...draft.days]; const stops = [...day.stops]; const activities = [...stop.activities]; activities[activityIndex] = { ...activity, notes: event.target.value }; stops[stopIndex] = { ...stop, activities }; days[dayIndex] = { ...day, stops }; onChange({ ...draft, days }); }} maxLength={500} className="w-full rounded-md border border-(--border) px-2 py-1.5 text-xs" placeholder="Activity notes" />
          {activity.costEstimate && <p className="w-full text-xs text-(--text-secondary)">Approximate cost: {formatPaise(activity.costEstimate.lowPaise)}–{formatPaise(activity.costEstimate.highPaise)} · {activity.costEstimate.assumptions || "Assumptions not supplied"}</p>}
        </div>)}
          <button type="button" onClick={() => { const days = [...draft.days]; const stops = [...day.stops]; stops[stopIndex] = { ...stop, activities: [...stop.activities, { id: crypto.randomUUID(), title: "New activity", timeBlock: "", notes: "", suggestedTransport: null, estimatedTravelMinutes: null, costEstimate: null, evidence: { label: "suggestion", sourceIds: [] } }] }; days[dayIndex] = { ...day, stops }; onChange({ ...draft, days }); }} className="inline-flex items-center gap-1 text-xs font-medium text-(--brand-primary)"><Plus className="size-3.5" /> Add activity</button>
        </div>
      </div>)}</div>
      <button type="button" onClick={() => { const days = [...draft.days]; days[dayIndex] = { ...day, stops: [...day.stops, { id: crypto.randomUUID(), name: "New stop", locationDescription: "", notes: "", activities: [], evidence: { label: "suggestion", sourceIds: [] } }] }; onChange({ ...draft, days }); }} className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-(--brand-primary)"><Plus className="size-3.5" /> Add stop</button>
    </div>)}</div>
  </section>;
  return <section className="mt-5 border-t border-(--border) pt-4" aria-label="Editable budget estimate">
    <div className="flex items-center justify-between gap-3"><div><h3 className="text-base font-semibold">Approximate trip budget</h3><p className="mt-1 text-xs text-(--text-muted)">Estimates only. Assumptions are shown below.</p></div><div className="flex gap-2"><button type="button" onClick={() => onRegenerate("Regenerate the budget estimate with clearly stated assumptions and the same group size if known.")} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-(--border) px-3 text-xs font-medium text-(--text-secondary)"><RotateCcw className="size-3.5" />Regenerate</button><button type="button" onClick={onSave} disabled={saving || JSON.stringify(draft) === JSON.stringify(original)} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-(--border) px-3 text-xs font-medium text-(--brand-primary) disabled:opacity-50">{saving ? <LoaderCircle className="size-3.5 animate-spin" /> : <BookmarkCheck className="size-3.5" />}{saving ? "Saving" : saved ? "Saved" : "Save draft"}</button></div></div>
    <div className="mt-3 divide-y divide-(--border) rounded-xl border border-(--border) bg-(--surface-elevated) px-3">{draft.categories.map((category, index) => <div key={category.category} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"><span className="capitalize">{category.category}</span><div className="flex items-center gap-1"><input aria-label={`${category.category} low estimate in paise`} type="number" min={0} step={100} value={category.estimate.lowPaise} onChange={(event) => { const categories = [...draft.categories]; categories[index] = { ...category, estimate: { ...category.estimate, lowPaise: Number(event.target.value) } }; onChange(recalculateBudgetTotals({ ...draft, categories })); }} className="w-28 rounded border border-(--border) bg-(--surface) px-2 py-1 text-xs" /><span className="text-xs">–</span><input aria-label={`${category.category} high estimate in paise`} type="number" min={0} step={100} value={category.estimate.highPaise} onChange={(event) => { const categories = [...draft.categories]; categories[index] = { ...category, estimate: { ...category.estimate, highPaise: Number(event.target.value) } }; onChange(recalculateBudgetTotals({ ...draft, categories })); }} className="w-28 rounded border border-(--border) bg-(--surface) px-2 py-1 text-xs" /></div></div>)}</div>
    <p className="mt-3 text-sm font-semibold">Estimated total: {formatPaise(draft.totalEstimate.lowPaise)}–{formatPaise(draft.totalEstimate.highPaise)}</p>
    {draft.groupSize && <p className="mt-1 text-xs text-(--text-secondary)">Per person for {draft.groupSize}: {formatPaise(paisePerPerson(draft.totalEstimate.lowPaise, draft.groupSize))}–{formatPaise(paisePerPerson(draft.totalEstimate.highPaise, draft.groupSize))}</p>}
    {draft.assumptions.length > 0 && <ul className="mt-3 list-disc space-y-1 pl-5 text-xs leading-5 text-(--text-muted)">{draft.assumptions.map((assumption) => <li key={assumption}>{assumption}</li>)}</ul>}
  </section>;
}
