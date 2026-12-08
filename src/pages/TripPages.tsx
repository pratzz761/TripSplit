import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CalendarDays, ChartNoAxesColumn, CircleDollarSign, MapPin, Plus, ReceiptText, RefreshCw, Settings2, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/Notice";
import { SearchableCombobox } from "@/components/ui/SearchableCombobox";
import { currencyOptions, locationOptions, timezoneOptions } from "@/data/autocomplete-options";
import { useAuth } from "@/auth/AuthProvider";
import { clearPendingAction, consumePendingAction, getPendingAction } from "@/lib/pending-action";
import { acceptInvite, createInvite, createTrip, getInvites, getMembers, getTrip, leaveTrip, listMyTrips, markMemberLeft, revokeInvite, updateTrip, validateInvite, type Trip, type TripInput, type TripMember } from "@/features/trips/trip-service";
import { closeTrip } from "@/features/settlement/settlement-service";
import { TripAiContextPanel } from "@/features/ai/TripAiContextPanel";

const tripKeys = {
  list: ["trips"] as const,
  detail: (id: string) => ["trip", id] as const,
  members: (id: string) => ["trip", id, "members"] as const,
  invites: (id: string) => ["trip", id, "invites"] as const,
};

function QueryError({ message, retry }: { message: string; retry: () => void }) {
  return <div className="grid gap-3"><Notice tone="error">{message}</Notice><Button variant="secondary" onClick={retry}><RefreshCw className="size-4" />Try again</Button></div>;
}

function PageHeader({ eyebrow, title, children }: { eyebrow: string; title: string; children?: React.ReactNode }) {
  return <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="text-xs font-semibold uppercase tracking-[0.13em] text-(--brand-secondary)">{eyebrow}</p><h1 className="mt-2 font-editorial text-5xl leading-tight">{title}</h1></div>{children}</div>;
}

function TripForm({ initial, submitLabel, onSubmit, pending }: { initial?: Partial<TripInput>; submitLabel: string; onSubmit: (values: TripInput) => Promise<void>; pending?: boolean }) {
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [currency, setCurrency] = useState(initial?.base_currency ?? "INR");
  const [origin, setOrigin] = useState(initial?.origin ?? ""); const [destination, setDestination] = useState(initial?.destination ?? "");
  const [timezone, setTimezone] = useState(initial?.timezone ?? "Asia/Kolkata");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (submitting || pending) return; setError(""); setSubmitting(true);
    const data = new FormData(event.currentTarget);
    const values = Object.fromEntries(data.entries()) as unknown as TripInput;
    if (!values.name.trim() || !values.origin.trim() || !values.destination.trim() || !values.start_date || !values.end_date || !currency || !timezone) { setError("Complete each trip field before saving."); setSubmitting(false); return; }
    if (values.end_date < values.start_date) { setError("The end date must be on or after the start date."); setSubmitting(false); return; }
    try { await onSubmit({ ...values, origin, destination, timezone, base_currency: currency.toUpperCase() }); }
    catch (submitError) { setError(submitError instanceof Error ? submitError.message : "Could not save the trip. Try again."); }
    finally { setSubmitting(false); }
  }
  return <form onSubmit={(event) => void submit(event)} className="tallie-card grid gap-5 p-5 sm:p-7">
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Trip name" htmlFor="trip-name"><Input id="trip-name" name="name" required minLength={2} maxLength={100} defaultValue={initial?.name ?? ""} placeholder="Rajasthan with friends" /></Field>
      <Field label="Base currency" htmlFor="trip-currency" hint="Search by currency name or ISO code. INR is the default."><SearchableCombobox id="trip-currency" name="base_currency" value={currency} options={currencyOptions} onChange={setCurrency} required placeholder="Search currency" /></Field>
      <Field label="Origin" htmlFor="trip-origin"><SearchableCombobox id="trip-origin" name="origin" value={origin} options={locationOptions} onChange={setOrigin} allowCustom required maxLength={120} placeholder="Search or enter a place" /></Field>
      <Field label="Destination" htmlFor="trip-destination"><SearchableCombobox id="trip-destination" name="destination" value={destination} options={locationOptions} onChange={setDestination} allowCustom required maxLength={120} placeholder="Search or enter a place" /></Field>
      <Field label="Start date" htmlFor="trip-start"><Input id="trip-start" type="date" name="start_date" required defaultValue={initial?.start_date ?? ""} /></Field>
      <Field label="End date" htmlFor="trip-end"><Input id="trip-end" type="date" name="end_date" required defaultValue={initial?.end_date ?? ""} /></Field>
      <div className="sm:col-span-2"><Field label="Trip timezone" htmlFor="trip-timezone" hint="Search for a place or canonical IANA timezone identifier."><SearchableCombobox id="trip-timezone" name="timezone" value={timezone} options={timezoneOptions} onChange={setTimezone} required placeholder="Search timezone" /></Field></div>
    </div>
    {error && <Notice tone="error">{error}</Notice>}
    <div className="flex flex-wrap gap-3"><Button type="submit" disabled={pending || submitting}>{pending || submitting ? "Saving…" : submitLabel}<ArrowRight className="size-4" /></Button><Link to="/dashboard" className="inline-flex min-h-11 items-center rounded-lg px-4 text-sm text-(--text-secondary) hover:bg-(--surface-elevated)">Cancel</Link></div>
  </form>;
}

export function TripsDashboardPage() {
  const trips = useQuery({ queryKey: tripKeys.list, queryFn: listMyTrips });
  return <>
    <PageHeader eyebrow="Your workspace" title="My trips"><Link to="/trips/new" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-(--brand-primary) px-4 text-sm font-medium text-white hover:bg-(--brand-primary-hover)"><Plus className="size-4" />Create a trip</Link></PageHeader>
    {trips.isPending ? <p className="py-12 text-center text-sm text-(--text-secondary)" role="status">Loading your trips…</p> : trips.isError ? <QueryError message={trips.error.message} retry={() => void trips.refetch()} /> : trips.data.length === 0 ? <section className="tallie-card grid justify-items-center gap-3 px-6 py-14 text-center"><span className="grid size-12 place-items-center rounded-full bg-(--surface-soft) text-(--brand-primary)"><MapPin className="size-5" /></span><h2 className="text-xl font-semibold">Your next trip starts here</h2><p className="max-w-md text-sm leading-6 text-(--text-secondary)">Create a trip to share its dates and route endpoints with your group.</p><Link to="/trips/new" className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-lg bg-(--brand-primary) px-4 text-sm font-medium text-white">Create a trip <ArrowRight className="size-4" /></Link></section> : <div className="grid gap-3">{trips.data.map((trip) => {
      const stops = [...trip.trip_stops].sort((a, b) => a.sort_order - b.sort_order);
      return <Link key={trip.id} to={`/trips/${trip.id}/overview`} className="tallie-card motion-soft flex flex-col gap-4 p-5 hover:border-(--brand-primary)/50 sm:flex-row sm:items-center sm:justify-between"><div><div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-semibold">{trip.name}</h2><span className="rounded-full bg-(--surface-soft) px-2.5 py-1 text-xs capitalize text-(--text-secondary)">{trip.status}</span></div><p className="mt-2 flex items-center gap-2 text-sm text-(--text-secondary)"><MapPin className="size-4 text-(--brand-secondary)" />{stops[0]?.name ?? "Origin"}<span aria-hidden="true">→</span>{stops.at(-1)?.name ?? "Destination"}</p><p className="mt-1 flex items-center gap-2 text-xs text-(--text-muted)"><CalendarDays className="size-3.5" />{trip.start_date} – {trip.end_date} · {trip.base_currency}</p></div><span className="inline-flex items-center gap-2 text-sm font-medium text-(--brand-primary)">Open trip <ArrowRight className="size-4" /></span></Link>;
    })}</div>}
  </>;
}

export function CreateTripPage() {
  const queryClient = useQueryClient(); const navigate = useNavigate();
  const mutation = useMutation({ mutationFn: createTrip, onSuccess: async (id) => { await queryClient.invalidateQueries({ queryKey: tripKeys.list }); navigate(`/trips/${id}/overview`, { replace: true }); } });
  return <><PageHeader eyebrow="New trip" title="Bring everyone together" /><div className="mx-auto max-w-3xl"><TripForm submitLabel="Create trip" pending={mutation.isPending} onSubmit={async (values) => { await mutation.mutateAsync(values); }} /></div></>;
}

function memberRole(trip: Trip, userId?: string) {
  return trip.trip_members.find((member) => member.user_id === userId)?.role ?? "member";
}
function isActiveMember(trip: Trip, userId?: string) {
  return trip.trip_members.some((member) => member.user_id === userId && member.status === "active");
}

export function TripOverviewPage() {
  const { tripId = "" } = useParams(); const queryClient = useQueryClient(); const { user } = useAuth();
  const tripQuery = useQuery({ queryKey: tripKeys.detail(tripId), queryFn: () => getTrip(tripId), enabled: Boolean(tripId) });
  const membersQuery = useQuery({ queryKey: tripKeys.members(tripId), queryFn: () => getMembers(tripId), enabled: Boolean(tripId) });
  const [editing, setEditing] = useState(false); const [leaveError, setLeaveError] = useState("");
  const [closeError, setCloseError] = useState("");
  const leave = useMutation({ mutationFn: () => leaveTrip(tripId), onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: tripKeys.list }); window.location.assign("/dashboard"); }, onError: (error) => setLeaveError(error.message) });
  const close = useMutation({ mutationFn: () => closeTrip(tripId), onSuccess: async () => { setCloseError(""); await queryClient.invalidateQueries({ queryKey: tripKeys.detail(tripId) }); await queryClient.invalidateQueries({ queryKey: tripKeys.list }); }, onError: (error) => setCloseError(error.message) });
  if (tripQuery.isPending) return <p role="status" className="py-12 text-center text-sm text-(--text-secondary)">Loading trip…</p>;
  if (tripQuery.isError) return <QueryError message={tripQuery.error.message} retry={() => void tripQuery.refetch()} />;
  const trip = tripQuery.data; const role = memberRole(trip, user?.id); const activeMember = isActiveMember(trip, user?.id); const stops = [...trip.trip_stops].sort((a, b) => a.sort_order - b.sort_order);
  const initial: TripInput = { name: trip.name, origin: stops[0]?.name ?? "", destination: stops.at(-1)?.name ?? "", start_date: trip.start_date, end_date: trip.end_date, base_currency: trip.base_currency, timezone: trip.timezone };
  return <>
    <PageHeader eyebrow="Trip overview" title={trip.name}><div className="flex flex-wrap gap-2"><TripAiContextPanel tripId={tripId} tripName={trip.name} /><Link to={`/trips/${tripId}/route`} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-(--brand-primary) px-3 text-sm font-medium text-white hover:bg-(--brand-primary-hover)"><MapPin className="size-4" />Route itinerary</Link><Link to={`/trips/${tripId}/expenses`} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-(--border) px-3 text-sm hover:border-(--brand-primary)"><ReceiptText className="size-4" />Expenses</Link><Link to={`/trips/${tripId}/balances`} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-(--border) px-3 text-sm hover:border-(--brand-primary)"><CircleDollarSign className="size-4" />Balances</Link><Link to={`/trips/${tripId}/analytics`} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-(--border) px-3 text-sm hover:border-(--brand-primary)"><ChartNoAxesColumn className="size-4" />Analytics</Link><Link to={`/trips/${tripId}/members`} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-(--border) px-3 text-sm hover:border-(--brand-primary)"><UsersRound className="size-4" />Members</Link>{role === "admin" && activeMember && trip.status !== "closed" && <Button variant="secondary" onClick={() => setEditing((value) => !value)}><Settings2 className="size-4" />{editing ? "Close settings" : "Edit trip"}</Button>}</div></PageHeader>
    {trip.status === "closed" && <Notice>This trip is closed and read-only.</Notice>}
    {closeError && <Notice tone="error">{closeError}</Notice>}
    {editing ? <TripForm initial={initial} submitLabel="Save changes" pending={false} onSubmit={async (values) => { await updateTrip(tripId, values); await queryClient.invalidateQueries({ queryKey: tripKeys.detail(tripId) }); setEditing(false); }} /> : <div className="grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
      <section className="tallie-card p-5 sm:p-6"><div className="flex items-start justify-between"><div><p className="text-xs font-semibold uppercase tracking-[0.12em] text-(--text-muted)">Route endpoints</p><h2 className="mt-1 text-xl font-semibold">{stops[0]?.name} <span className="text-(--brand-secondary)">→</span> {stops.at(-1)?.name}</h2></div><span className="rounded-full bg-(--surface-soft) px-2.5 py-1 text-xs capitalize">{trip.status}</span></div><p className="mt-5 text-sm text-(--text-secondary)"><CalendarDays className="mr-2 inline size-4" />{trip.start_date} – {trip.end_date}</p><div className="mt-2 grid gap-1 text-sm text-(--text-secondary)"><span>Currency · {trip.base_currency}</span><span>Timezone · {trip.timezone}</span></div><Link to={`/trips/${tripId}/route`} className="mt-5 inline-flex min-h-10 items-center gap-2 text-sm font-medium text-(--brand-primary) hover:underline"><MapPin className="size-4" />Open the full itinerary<ArrowRight className="size-4" /></Link></section>
      <section className="tallie-card p-5 sm:p-6"><div className="flex items-center justify-between"><div><h2 className="text-lg font-semibold">People</h2><p className="mt-1 text-sm text-(--text-secondary)">{membersQuery.data?.length ?? 0} trip members</p></div><Link to={`/trips/${tripId}/members`} className="text-sm text-(--brand-primary) hover:underline">Manage</Link></div>{membersQuery.isPending ? <p role="status" className="mt-4 text-sm text-(--text-muted)">Loading members…</p> : membersQuery.isError ? <p role="alert" className="mt-4 text-sm text-(--danger)">{membersQuery.error.message}</p> : <div className="mt-4 grid gap-2">{membersQuery.data.slice(0, 5).map((member) => <MemberRow key={member.id} member={member} />)}</div>}</section>
    </div>}
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-(--text-muted)">{activeMember ? "Shared trip details are visible to trip members only." : "You have left this trip. Your membership history remains read-only."}</p><div className="flex flex-wrap gap-2">{role === "admin" && activeMember && trip.status !== "closed" && <Button variant="secondary" disabled={close.isPending} onClick={() => { if (window.confirm("Close this trip? Route, expense and membership edits will be locked. Actual settlement payments remain available, and outstanding balances will stay visible.")) close.mutate(); }}>{close.isPending ? "Closing trip…" : "Close trip"}</Button>}{activeMember && <Button variant="quiet" disabled={leave.isPending || trip.status === "closed"} onClick={() => { if (window.confirm("Leave this trip? Your membership history will be kept.")) leave.mutate(); }}>{leave.isPending ? "Leaving…" : "Leave trip"}</Button>}</div></div>
    {leaveError && <div className="mt-3"><Notice tone="error">{leaveError}</Notice></div>}
  </>;
}

function MemberRow({ member, actions }: { member: TripMember; actions?: React.ReactNode }) {
  const name = member.profiles?.display_name ?? "Trip member";
  return <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-(--background) px-3 py-3"><div className="flex items-center gap-3"><span className="grid size-9 place-items-center rounded-full bg-(--surface-soft) text-sm font-medium">{name.slice(0,1).toUpperCase()}</span><div><p className="text-sm font-medium">{name}</p><p className="text-xs capitalize text-(--text-muted)">{member.role} · {member.status}{member.left_at ? ` · left ${new Date(member.left_at).toLocaleDateString()}` : ""}</p></div></div>{actions}</div>;
}

export function TripMembersPage() {
  const { tripId = "" } = useParams(); const { user } = useAuth(); const queryClient = useQueryClient(); const location = useLocation();
  const aiTripState = location.state as { aiTripCreated?: boolean; aiInviteCode?: string; aiInviteError?: string } | null;
  const trip = useQuery({ queryKey: tripKeys.detail(tripId), queryFn: () => getTrip(tripId), enabled: Boolean(tripId) });
  const members = useQuery({ queryKey: tripKeys.members(tripId), queryFn: () => getMembers(tripId), enabled: Boolean(tripId) });
  const isAdmin = trip.data ? memberRole(trip.data, user?.id) === "admin" && isActiveMember(trip.data, user?.id) : false;
  const invites = useQuery({ queryKey: tripKeys.invites(tripId), queryFn: () => getInvites(tripId), enabled: Boolean(tripId) && isAdmin });
  const [inviteCode, setInviteCode] = useState(aiTripState?.aiInviteCode ?? ""); const [notice, setNotice] = useState(aiTripState?.aiTripCreated ? "Trip created. The link below is ready to share." : ""); const [memberError, setMemberError] = useState(""); const [inviteActionError, setInviteActionError] = useState("");
  const [expiresDays, setExpiresDays] = useState("7"); const [maxUses, setMaxUses] = useState("");
  const expireMember = useMutation({ mutationFn: markMemberLeft, onSuccess: async () => { setMemberError(""); await queryClient.invalidateQueries({ queryKey: tripKeys.members(tripId) }); }, onError: (error) => setMemberError(error.message) });
  const create = useMutation({ mutationFn: () => createInvite(tripId, new Date(Date.now() + Number(expiresDays) * 86400000).toISOString(), maxUses ? Number(maxUses) : null), onSuccess: async (code) => { setInviteCode(code); await queryClient.invalidateQueries({ queryKey: tripKeys.invites(tripId) }); } });
  const revoke = useMutation({ mutationFn: revokeInvite, onSuccess: async () => { setInviteActionError(""); await queryClient.invalidateQueries({ queryKey: tripKeys.invites(tripId) }); }, onError: (error) => setInviteActionError(error.message) });
  const inviteUrl = useMemo(() => inviteCode ? `${window.location.origin}/join?code=${encodeURIComponent(inviteCode)}` : "", [inviteCode]);
  if (trip.isPending) return <p role="status" className="py-12 text-center text-sm text-(--text-secondary)">Loading trip members…</p>;
  if (trip.isError) return <QueryError message={trip.error.message} retry={() => void trip.refetch()} />;
  async function copyLink() { try { await navigator.clipboard.writeText(inviteUrl); setNotice("Invite link copied."); } catch { setNotice("Copy was unavailable. Select and copy the link above."); } }
  return <>
    <PageHeader eyebrow={trip.data.name} title="Trip members"><Link to={`/trips/${tripId}/overview`} className="text-sm text-(--brand-primary) hover:underline">Back to overview</Link></PageHeader>
    <div className="grid gap-5 lg:grid-cols-[1fr_390px]">
      {memberError && <div className="lg:col-span-2"><Notice tone="error">{memberError}</Notice></div>}{aiTripState?.aiInviteError && <div className="lg:col-span-2"><Notice tone="error">{aiTripState.aiInviteError} You can create a new link from the invite form.</Notice></div>}
      <section className="tallie-card p-5 sm:p-6"><h2 className="text-lg font-semibold">Members</h2><p className="mt-1 text-sm text-(--text-secondary)">Membership dates are recorded by the database.</p>{members.isPending ? <p role="status" className="mt-4 text-sm text-(--text-muted)">Loading members…</p> : members.isError ? <div className="mt-4"><Notice tone="error">{members.error.message}</Notice></div> : members.data.length ? <div className="mt-5 grid gap-2">{members.data.map((member) => <MemberRow key={member.id} member={member} actions={isAdmin && trip.data.status !== "closed" && member.status === "active" && member.user_id !== user?.id ? <Button size="sm" variant="quiet" disabled={expireMember.isPending} onClick={() => { if (window.confirm(`Mark ${member.profiles?.display_name ?? "this member"} as left?`)) expireMember.mutate(member.id); }}>Mark left</Button> : null} />)}</div> : <Notice>No members are available.</Notice>}</section>
      <div className="grid content-start gap-5">
        {isAdmin && trip.data.status !== "closed" && <section className="tallie-card p-5 sm:p-6"><h2 className="text-lg font-semibold">Invite a member</h2><p className="mt-1 text-sm leading-5 text-(--text-secondary)">The code is shown once. Share the link with the person joining.</p><form className="mt-4 grid gap-3" onSubmit={(event) => { event.preventDefault(); setInviteCode(""); setNotice(""); create.mutate(); }}><Field label="Expires in days" htmlFor="invite-expiry"><Input id="invite-expiry" type="number" min="1" max="90" value={expiresDays} onChange={(event) => setExpiresDays(event.target.value)} required /></Field><Field label="Maximum uses (optional)" htmlFor="invite-max-uses"><Input id="invite-max-uses" type="number" min="1" max="500" value={maxUses} onChange={(event) => setMaxUses(event.target.value)} placeholder="No limit" /></Field><Button type="submit" disabled={create.isPending}>{create.isPending ? "Creating…" : "Create invite link"}</Button></form>
          {create.isError && <div className="mt-3"><Notice tone="error">{create.error.message}</Notice></div>}{inviteCode && <div className="mt-4 grid gap-2"><label htmlFor="new-invite-link" className="text-xs font-medium">New invite link</label><Input id="new-invite-link" readOnly value={inviteUrl} onFocus={(event) => event.currentTarget.select()} /><Button variant="secondary" onClick={() => void copyLink()}>Copy invite link</Button><Notice>Keep this link private. It grants the recipient the ability to request membership until it expires or is revoked.</Notice></div>}{notice && <p role="status" className="mt-2 text-xs text-(--brand-primary)">{notice}</p>}</section>}
        {isAdmin && <section className="tallie-card p-5 sm:p-6"><h2 className="text-lg font-semibold">Invitations</h2>{inviteActionError && <div className="mt-3"><Notice tone="error">{inviteActionError}</Notice></div>}{invites.isPending ? <p role="status" className="mt-3 text-sm text-(--text-muted)">Loading invitations…</p> : invites.isError ? <div className="mt-3"><Notice tone="error">{invites.error.message}</Notice></div> : invites.data.length === 0 ? <p className="mt-3 text-sm text-(--text-secondary)">No invitations created.</p> : <div className="mt-4 grid gap-3">{invites.data.map((invite) => <div key={invite.id} className="flex items-center justify-between gap-2 border-t border-(--border) pt-3"><div><p className="text-sm">{invite.revoked_at ? "Revoked" : new Date(invite.expires_at) >= new Date() ? "Expires" : "Expired"} · {new Date(invite.expires_at).toLocaleDateString()}</p><p className="mt-1 text-xs text-(--text-muted)">{invite.used_count}{invite.max_uses ? ` / ${invite.max_uses}` : " uses"}</p></div>{!invite.revoked_at && trip.data.status !== "closed" && <Button size="sm" variant="quiet" onClick={() => revoke.mutate(invite.id)} disabled={revoke.isPending}>Revoke</Button>}</div>)}</div>}</section>}
      </div>
    </div>
  </>;
}

export function PendingJoinPage() {
  const navigate = useNavigate(); const queryClient = useQueryClient(); const { user } = useAuth();
  const [action, setAction] = useState(() => getPendingAction()); const [status, setStatus] = useState<"checking" | "valid" | "invalid" | "error">(() => action?.kind === "invite" ? "checking" : "invalid"); const [message, setMessage] = useState(""); const [joining, setJoining] = useState(false);
  useEffect(() => {
    let active = true;
    if (action?.kind !== "invite") return;
    void validateInvite(action.code).then((result) => { if (active) { setStatus(result === "valid" ? "valid" : "invalid"); if (result !== "valid") setMessage(inviteStatusMessage(result)); } }).catch((error: unknown) => { if (active) { setStatus("error"); setMessage(error instanceof Error ? error.message : "Invite verification failed."); } });
    return () => { active = false; };
  }, [action]);
  async function confirmJoin() {
    if (action?.kind !== "invite") return;
    setJoining(true); setMessage("");
    try { const id = await acceptInvite(action.code); consumePendingAction(); setAction(null); await queryClient.invalidateQueries({ queryKey: tripKeys.list }); navigate(`/trips/${id}/overview`, { replace: true }); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not join this trip. The invitation may have changed."); setStatus("error"); }
    finally { setJoining(false); }
  }
  function cancel() { clearPendingAction(); setAction(null); navigate("/", { replace: true }); }
  return <div className="mx-auto max-w-xl py-8"><PageHeader eyebrow="Invite confirmation" title="Join a trip" />{status === "checking" ? <p role="status" className="text-sm text-(--text-secondary)">Checking this invitation…</p> : status === "valid" ? <div className="grid gap-4"><Notice>The invitation is valid. Confirm below to add your account to the trip.</Notice><div className="tallie-card p-5"><p className="text-sm font-medium">{user?.email}</p><p className="mt-2 text-xs leading-5 text-(--text-secondary)">The trip name and member details stay private until after you join.</p></div><div className="flex flex-wrap gap-3"><Button disabled={joining} onClick={() => void confirmJoin()}>{joining ? "Joining…" : "Confirm and join"}<ArrowRight className="size-4" /></Button><Button variant="secondary" onClick={cancel}>Cancel</Button></div></div> : <div className="grid gap-4"><Notice tone="error">{message || "No pending invitation was found. Enter your invite code to try again."}</Notice><div className="flex gap-3"><Link to="/join" className="inline-flex min-h-11 items-center rounded-lg bg-(--brand-primary) px-4 text-sm font-medium text-white">Enter another code</Link><Button variant="secondary" onClick={cancel}>Cancel</Button></div></div>}</div>;
}

function inviteStatusMessage(status: string) {
  const messages: Record<string, string> = { invalid: "This invite code is not valid.", expired: "This invitation has expired.", revoked: "This invitation was revoked by its admin.", exhausted: "This invitation has reached its use limit.", closed: "This trip is closed." };
  return messages[status] ?? "This invitation is no longer available.";
}
