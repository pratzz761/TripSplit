import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LoaderCircle, Send, Sparkles, X } from "lucide-react";
import { applyTripAiRouteProposal, acceptTripAiDisclosure, listTripAiConversations, listTripAiMessages, requestTripAiDisclosure, sendTripAiMessage } from "@/features/ai/ai-service";
import { TripAiRouteProposalSchema } from "@/features/ai/ai-contract";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/Notice";

export function TripAiContextPanel({ tripId, tripName }: { tripId: string; tripName: string }) {
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = useState(false);
  const [conversationId, setConversationId] = useState("");
  const [disclosure, setDisclosure] = useState<{ conversationId: string; text: string } | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [staleProposalMessageId, setStaleProposalMessageId] = useState("");
  const conversations = useQuery({ queryKey: ["trip-ai-conversations"], queryFn: listTripAiConversations, enabled: expanded });
  const linkedConversationId = conversations.data?.find((item) => item.trip_id === tripId)?.id ?? "";
  const activeConversationId = conversationId || linkedConversationId;
  const messages = useQuery({ queryKey: ["trip-ai-messages", activeConversationId], queryFn: () => listTripAiMessages(activeConversationId), enabled: Boolean(activeConversationId) && expanded });
  const creatingConversation = useRef(false);

  useEffect(() => {
    if (!expanded || conversationId || !conversations.data) return;
    const match = conversations.data.find((item) => item.trip_id === tripId);
    if (match || creatingConversation.current) return;
    creatingConversation.current = true;
    void requestTripAiDisclosure(tripId).then((result) => {
      setConversationId(result.conversationId); setDisclosure({ conversationId: result.conversationId, text: result.disclosure });
      void queryClient.invalidateQueries({ queryKey: ["trip-ai-conversations"] });
    }).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not start the trip assistant."))
      .finally(() => { creatingConversation.current = false; });
  }, [expanded, conversationId, conversations.data, tripId, queryClient]);

  useEffect(() => {
    if (!expanded || !activeConversationId || !conversations.data) return;
    const active = conversations.data.find((item) => item.id === activeConversationId);
    if (!active || active.disclosure_accepted_at || disclosure?.conversationId === activeConversationId) return;
    void requestTripAiDisclosure(activeConversationId).then((result) => setDisclosure({ conversationId: result.conversationId, text: result.disclosure }))
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not load the privacy notice."));
  }, [expanded, activeConversationId, conversations.data, disclosure]);

  async function acceptDisclosure() {
    if (!disclosure) return;
    setBusy(true); setError("");
    try {
      await acceptTripAiDisclosure(disclosure.conversationId);
      await queryClient.invalidateQueries({ queryKey: ["trip-ai-conversations"] });
      setDisclosure(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save your privacy choice."); }
    finally { setBusy(false); }
  }

  async function send() {
    const text = draft.trim();
    if (!activeConversationId || !text || busy || disclosure) return;
    setBusy(true); setError(""); setNotice(""); setDraft("");
    try {
      await sendTripAiMessage(activeConversationId, text);
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["trip-ai-messages", activeConversationId] }), queryClient.invalidateQueries({ queryKey: ["trip-ai-conversations"] })]);
    } catch (cause) { setDraft(text); setError(cause instanceof Error ? cause.message : "The assistant could not complete that request."); }
    finally { setBusy(false); }
  }

  async function applyProposal(messageId: string, baseRouteVersion: number) {
    if (!activeConversationId || busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await applyTripAiRouteProposal({ action: "apply_route_proposal", conversationId: activeConversationId, messageId, expectedRouteVersion: baseRouteVersion, confirmed: true });
      setNotice("Route updated. The saved trip route is now the source of truth.");
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["trip", tripId] }), queryClient.invalidateQueries({ queryKey: ["trip-ai-messages", activeConversationId] })]);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "The route proposal could not be applied.";
      setError(message);
      if (message.toLowerCase().includes("route changed")) {
        setStaleProposalMessageId(messageId);
        await queryClient.invalidateQueries({ queryKey: ["trip", tripId] });
      }
    } finally { setBusy(false); }
  }

  return <>
    <Button type="button" variant="secondary" aria-expanded={expanded} aria-controls={`trip-ai-panel-${tripId}`} onClick={() => { setExpanded((value) => !value); setError(""); }}><Sparkles className="size-4" />{expanded ? "Close trip assistant" : "Ask trip assistant"}</Button>
    {expanded && <>
      <button type="button" aria-label="Close trip assistant overlay" onClick={() => setExpanded(false)} className="fixed inset-0 z-40 bg-black/15 md:bg-transparent" />
      <aside id={`trip-ai-panel-${tripId}`} role="dialog" aria-modal="true" aria-label={`${tripName} AI assistant`} className="fixed inset-x-0 bottom-0 top-[68px] z-50 flex flex-col border-t border-(--border) bg-(--surface) shadow-xl md:inset-y-0 md:left-auto md:right-0 md:top-0 md:w-[min(430px,calc(100vw-72px))] md:border-l md:border-t-0">
        <header className="flex items-center justify-between border-b border-(--border) px-4 py-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-(--brand-secondary)">TripSplit AI</p><h2 className="text-sm font-semibold">{tripName}</h2></div><button type="button" aria-label="Close trip assistant" onClick={() => setExpanded(false)} className="grid size-9 place-items-center rounded-lg hover:bg-(--surface-elevated)"><X className="size-4" /></button></header>
        {error && <div className="px-4 pt-3"><Notice tone="error">{error}</Notice></div>}
        {notice && <div className="px-4 pt-3"><Notice tone="success">{notice}</Notice></div>}
        {disclosure && <section className="m-4 rounded-xl border border-(--brand-warm)/55 bg-(--surface-elevated) p-4"><h3 className="font-semibold">Before using trip context</h3><p className="mt-2 text-sm leading-6 text-(--text-secondary)">{disclosure.text}</p><Button className="mt-4 w-full" disabled={busy} onClick={() => void acceptDisclosure()}>{busy ? "Saving…" : "Accept and continue"}</Button></section>}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          {(conversations.isPending || messages.isPending) && <p role="status" className="text-sm text-(--text-muted)">Loading trip context…</p>}
          {messages.data?.map((message) => {
            const proposal = message.artifact?.type === "route_proposal" ? message.artifact : null;
            return <article key={message.id} className={`rounded-xl p-3 text-sm leading-6 ${message.role === "user" ? "ml-7 bg-(--brand-primary) text-white" : "mr-3 border border-(--border) bg-(--surface-elevated) text-(--text-primary)"}`}>
              <p className="whitespace-pre-wrap">{message.content}</p>
              {message.role === "assistant" && proposal && <RouteProposalCard key={`${message.id}-${staleProposalMessageId === message.id ? "stale" : "current"}`} messageId={message.id} artifact={proposal} pending={busy} onApply={() => void applyProposal(message.id, proposal.baseRouteVersion)} />}
            </article>;
          })}
          {messages.data?.length === 0 && !disclosure && <div className="rounded-xl border border-(--border) bg-(--surface-elevated) p-4 text-sm"><h3 className="font-semibold">Plan with this trip in mind</h3><p className="mt-1 text-(--text-secondary)">Ask for an itinerary summary, activities, an additional stop, or a route improvement. Suggestions are previews until you approve them.</p><p className="mt-3 text-xs text-(--text-muted)">Current route data only is shared; member and financial details are excluded.</p></div>}
        </div>
        <form className="border-t border-(--border) p-3" onSubmit={(event) => { event.preventDefault(); void send(); }}>
          <label className="sr-only" htmlFor={`trip-ai-input-${tripId}`}>Ask about this trip</label>
          <div className="flex items-end gap-2"><textarea id={`trip-ai-input-${tripId}`} value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={4000} rows={2} disabled={busy || Boolean(disclosure)} placeholder="Ask about this itinerary or route…" className="min-h-12 flex-1 resize-y rounded-lg border border-(--border) bg-(--surface-elevated) px-3 py-2 text-sm focus:border-(--brand-primary) focus:outline-none" /><Button type="submit" aria-label="Send to trip assistant" disabled={busy || Boolean(disclosure) || !draft.trim()}><Send className="size-4" /></Button></div>
          {busy && <p role="status" className="mt-2 inline-flex items-center gap-2 text-xs text-(--text-muted)"><LoaderCircle className="size-3 animate-spin" />Working on your travel request…</p>}
        </form>
      </aside>
    </>}
  </>;
}

function RouteProposalCard({ messageId, artifact, pending, onApply }: { messageId: string; artifact: unknown; pending: boolean; onApply: () => void }) {
  const parsed = TripAiRouteProposalSchema.safeParse(artifact);
  const [confirmed, setConfirmed] = useState(false);
  if (!parsed.success) return null;
  const operation = parsed.data.operation;
  const summary = operation.type === "reorder" ? `Reorder ${operation.stopIds.length} stops`
    : operation.type === "insert" ? `Add ${operation.name} after the selected stop`
      : `Remove the intermediate stop ${operation.stopId}`;
  return <section className="mt-3 rounded-lg border border-(--brand-warm)/45 bg-(--surface) p-3" aria-label="Route proposal preview" key={messageId}>
    <p className="text-xs font-semibold uppercase tracking-wide text-(--brand-secondary)">Route proposal · version {parsed.data.baseRouteVersion}</p><p className="mt-1 text-sm font-medium">{summary}</p>
    <p className="mt-1 text-xs leading-5 text-(--text-muted)">Review the route change and transport modes. Trip members and the database will check authorization and route version again before saving.</p>
    <label className="mt-3 flex items-start gap-2 text-xs"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} className="mt-0.5 accent-(--brand-primary)" /><span>I reviewed this route preview and want to apply it.</span></label>
    <Button type="button" className="mt-3 w-full" disabled={pending || !confirmed} onClick={onApply}>{pending ? "Applying…" : "Apply route change"}</Button>
  </section>;
}
