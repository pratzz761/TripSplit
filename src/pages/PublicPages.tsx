import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, Check, LockKeyhole, MapPin, Route, ShieldCheck, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/Notice";
import { useAuth } from "@/auth/AuthProvider";
import { rajasthanDemo } from "@/data/rajasthan-demo";
import { authUrl } from "@/lib/return-path";
import { savePendingAction } from "@/lib/pending-action";
import { validateInvite } from "@/features/trips/trip-service";

export function HomePage() {
  const navigate = useNavigate(); const { user } = useAuth();
  function createTrip() {
    if (user) navigate("/trips/new");
    else navigate(authUrl("/trips/new"));
  }
  return <div className="grid gap-10 pb-7">
    <section className="relative overflow-hidden rounded-[20px] border border-(--border) bg-(--surface) px-5 py-8 sm:px-8 sm:py-10 lg:px-12 lg:py-14">
      <div className="relative z-10 max-w-[680px]">
        <div className="inline-flex items-center gap-2 rounded-full border border-(--brand-secondary)/25 bg-(--brand-secondary)/7 px-3 py-1.5 text-xs text-(--brand-secondary)"><span className="size-1.5 rounded-full bg-(--brand-secondary)" />Shared trip workspace</div>
        <h1 className="mt-6 max-w-[620px] font-editorial text-[clamp(2.8rem,7vw,5.35rem)] leading-[0.98] tracking-[-0.035em] text-(--text-primary)">Plan together.<br /><span className="text-(--brand-secondary)">Settle fairly.</span></h1>
        <p className="mt-6 max-w-[560px] text-base leading-7 text-(--text-secondary) sm:text-lg">A shared place for your route, trip expenses and the final who-owes-whom. Everyone sees the same plan as it takes shape.</p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Button onClick={createTrip}>Create a trip <ArrowRight aria-hidden="true" className="size-4" /></Button>
          <Link to="/join" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-(--border) bg-(--surface-elevated) px-4 text-sm font-medium text-(--text-primary) hover:border-(--brand-secondary)/50"><UsersRound aria-hidden="true" className="size-4 text-(--brand-secondary)" />Join with invite code</Link>
        </div>
        <p className="mt-4 flex items-center gap-2 text-xs text-(--text-muted)"><LockKeyhole aria-hidden="true" className="size-3.5" />Your trips stay private to their members.</p>
      </div>
    </section>

    <section className="grid gap-5 lg:grid-cols-[1.25fr_0.75fr]">
      <div className="tallie-card overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-(--border) px-5 py-5 sm:px-6">
          <div><p className="text-xs font-semibold uppercase tracking-[0.12em] text-(--brand-secondary)">A read-only preview</p><h2 className="mt-1 text-xl font-semibold">Rajasthan, together</h2><p className="mt-1 text-sm text-(--text-secondary)">A sample trip from Delhi to Udaipur</p></div>
          <Link to="/demo" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-(--border) px-3 text-sm text-(--text-primary) hover:border-(--brand-secondary)/50">Explore demo <ArrowRight aria-hidden="true" className="size-4" /></Link>
        </div>
        <div className="grid gap-4 px-5 py-5 sm:px-6 md:grid-cols-[1fr_0.92fr]">
          <div className="rounded-xl border border-(--border) bg-(--background) p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between"><span className="text-xs font-medium text-(--text-secondary)">Route preview</span><span className="rounded-full border border-(--brand-warm)/25 bg-(--brand-warm)/8 px-2.5 py-1 text-[11px] text-(--brand-warm)">5 stops</span></div>
            <div className="grid gap-0">{rajasthanDemo.route.map((stop, index) => <div className="flex gap-3" key={stop.place}><div className="flex w-4 flex-col items-center"><span className={`mt-1 size-2.5 rounded-full border ${index === 0 || index === rajasthanDemo.route.length - 1 ? "border-(--brand-secondary) bg-(--brand-secondary)" : "border-(--brand-warm) bg-(--background)"}`} />{index < rajasthanDemo.route.length - 1 && <span className="my-1 min-h-7 w-px flex-1 bg-(--border)" />}</div><div className="flex min-h-10 flex-1 items-start justify-between gap-3 pb-2"><span className="text-sm font-medium">{stop.place}</span>{stop.modeToNext && <span className="text-xs text-(--text-muted)">{stop.modeToNext} next</span>}</div></div>)}</div>
          </div>
          <div className="grid content-start gap-3">
            <div className="rounded-xl border border-(--border) bg-(--background) p-4"><div className="flex items-center gap-2 text-sm font-medium"><UsersRound aria-hidden="true" className="size-4 text-(--brand-secondary)" />Four travelers</div><p className="mt-2 text-xs leading-5 text-(--text-secondary)">Neha joins on Day 4. The preview keeps earlier trip costs separate from her later participation.</p></div>
            <div className="rounded-xl border border-(--border) bg-(--background) p-4"><div className="flex items-center gap-2 text-sm font-medium"><ShieldCheck aria-hidden="true" className="size-4 text-(--brand-warm)" />Demo data only</div><p className="mt-2 text-xs leading-5 text-(--text-secondary)">These sample entries are not live member expenses and cannot be edited.</p></div>
          </div>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1">
        <ValueCard icon={<Route aria-hidden="true" className="size-4" />} title="Multi-stop routes" text="Keep each stop and travel leg clear." />
        <ValueCard icon={<UsersRound aria-hidden="true" className="size-4" />} title="Shared with the group" text="One trip plan, visible to its members." />
        <ValueCard icon={<Check aria-hidden="true" className="size-4" />} title="Fair expense shares" text="Record who joined and what they shared." />
      </div>
    </section>
    <div className="flex flex-col justify-between gap-4 rounded-xl border border-(--border) bg-(--surface) px-5 py-4 sm:flex-row sm:items-center sm:px-6">
      <div><h2 className="font-medium">Have an invite code?</h2><p className="mt-1 text-sm text-(--text-secondary)">Enter it first; sign in is only part of the join flow.</p></div>
      <Link to="/join" className="inline-flex min-h-10 items-center gap-2 self-start text-sm font-medium text-(--brand-secondary) hover:underline sm:self-auto">Enter invite code <ArrowRight aria-hidden="true" className="size-4" /></Link>
    </div>
  </div>;
}

function ValueCard({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return <div className="tallie-soft-card flex gap-3 p-4"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-(--surface-soft) text-(--brand-secondary)">{icon}</span><div><h3 className="text-sm font-medium">{title}</h3><p className="mt-1 text-xs leading-5 text-(--text-secondary)">{text}</p></div></div>;
}

export function JoinPage() {
  const navigate = useNavigate(); const { user } = useAuth(); const [searchParams] = useSearchParams(); const [code, setCode] = useState(searchParams.get("code") ?? ""); const [error, setError] = useState(""); const [checking, setChecking] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); const entered = code.trim();
    if (!entered) { setError("Enter the invite code to continue."); return; }
    if (entered.length > 128 || [...entered].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) { setError("Invite codes must be 128 characters or fewer and cannot contain control characters."); return; }
    setChecking(true);
    try {
      const result = await validateInvite(entered);
      if (result !== "valid") { const messages: Record<string, string> = { invalid: "This invite code is not valid.", expired: "This invitation has expired.", revoked: "This invitation was revoked.", exhausted: "This invitation has reached its use limit.", closed: "This trip is closed." }; setError(messages[result] ?? "This invitation is unavailable."); return; }
      savePendingAction({ kind: "invite", code: entered });
      navigate(user ? "/join/pending" : authUrl("/join/pending"));
    } catch (validationError) {
      setError(validationError instanceof Error ? validationError.message : "Invite validation is unavailable. Try again.");
    } finally { setChecking(false); }
  }
  return <div className="mx-auto grid max-w-[880px] gap-8 py-5 lg:grid-cols-[1fr_390px] lg:items-center">
    <section><p className="text-xs font-semibold uppercase tracking-[0.14em] text-(--brand-secondary)">Join a trip</p><h1 className="mt-3 font-editorial text-5xl leading-tight">Bring your invite.</h1><p className="mt-4 max-w-lg text-base leading-7 text-(--text-secondary)">Enter the code your trip admin shared with you. TripSplit checks the code before asking you to sign in.</p><div className="mt-6 flex items-start gap-3 text-sm leading-6 text-(--text-muted)"><LockKeyhole aria-hidden="true" className="mt-1 size-4 shrink-0 text-(--brand-secondary)" /><span>Trip details stay private until you confirm joining. A valid invite never adds you automatically.</span></div></section>
    <section className="tallie-card p-5 sm:p-6"><h2 className="text-lg font-semibold">Invite code</h2><p className="mt-1 text-sm text-(--text-secondary)">Invitation codes are case-sensitive.</p><form className="mt-5 grid gap-4" onSubmit={(event) => void submit(event)} noValidate><Field label="Code" htmlFor="invite-code" error={error}><Input id="invite-code" autoComplete="off" spellCheck={false} maxLength={128} value={code} onChange={(event) => setCode(event.target.value)} /></Field><Button type="submit" disabled={checking}>{checking ? "Checking code…" : "Continue"} <ArrowRight aria-hidden="true" className="size-4" /></Button></form></section>
  </div>;
}

export function DemoPage() {
  return <div className="grid gap-6">
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><div className="inline-flex items-center gap-2 rounded-full border border-(--brand-warm)/30 bg-(--brand-warm)/8 px-3 py-1.5 text-xs font-medium text-(--brand-warm)"><MapPin aria-hidden="true" className="size-3.5" />DEMO · READ ONLY</div><h1 className="mt-3 font-editorial text-5xl">{rajasthanDemo.title}</h1><p className="mt-2 text-sm text-(--text-secondary)">{rajasthanDemo.dates} · Sample trip for preview only</p></div><Link to="/join" className="inline-flex min-h-10 items-center gap-2 self-start rounded-lg border border-(--border) px-3 text-sm hover:border-(--brand-secondary)/50 sm:self-auto">Have an invite? <ArrowRight aria-hidden="true" className="size-4" /></Link></div>
    <Notice>Sample Rajasthan data. This page is public and read-only; none of these entries belong to a signed-in member.</Notice>
    <section className="grid gap-5 xl:grid-cols-[1.05fr_0.95fr]">
      <div className="tallie-card p-5 sm:p-6"><div className="flex items-center justify-between"><div><h2 className="text-lg font-semibold">Itinerary</h2><p className="mt-1 text-sm text-(--text-secondary)">Route shared by the sample group</p></div><span className="rounded-full bg-(--surface-soft) px-2.5 py-1 text-xs text-(--text-secondary)">5 stops</span></div><div className="mt-6">{rajasthanDemo.route.map((stop, index) => <div key={stop.place} className="grid grid-cols-[20px_1fr] gap-x-3"><div className="flex flex-col items-center"><span className={`mt-1 size-3 rounded-full border-2 ${index === 0 || index === rajasthanDemo.route.length - 1 ? "border-(--brand-secondary) bg-(--brand-secondary)" : "border-(--brand-warm) bg-(--surface)"}`} />{index < rajasthanDemo.route.length - 1 && <span className="my-1 min-h-10 w-px flex-1 bg-(--border)" />}</div><div className="flex min-h-14 flex-wrap items-start justify-between gap-2 border-b border-(--border)/70 pb-4"><div><h3 className="font-medium">{stop.place}</h3><p className="mt-1 text-xs text-(--text-muted)">{stop.note}</p></div>{stop.modeToNext && <span className="mt-1 rounded-md bg-(--surface-elevated) px-2.5 py-1 text-xs text-(--text-secondary)">{stop.modeToNext} to {rajasthanDemo.route[index + 1]?.place}</span>}</div></div>)}</div></div>
      <div className="grid content-start gap-5">
        <div className="tallie-card p-5 sm:p-6"><h2 className="text-lg font-semibold">Members</h2><p className="mt-1 text-sm text-(--text-secondary)">The example includes a mid-trip join.</p><div className="mt-4 grid gap-2">{rajasthanDemo.members.map((member) => <div key={member.name} className="flex items-center justify-between gap-3 rounded-lg bg-(--background) px-3 py-3"><div className="flex items-center gap-3"><span className="grid size-9 place-items-center rounded-full border border-(--border) bg-(--surface-soft) text-xs font-medium text-(--text-primary)">{member.name.slice(0, 1)}</span><div><p className="text-sm font-medium">{member.name}</p><p className="text-xs text-(--text-muted)">{member.role}</p></div></div><span className="text-xs text-(--text-secondary)">{member.joined}</span></div>)}</div></div>
        <div className="tallie-card p-5 sm:p-6"><div className="flex items-center justify-between"><div><h2 className="text-lg font-semibold">Sample expenses</h2><p className="mt-1 text-sm text-(--text-secondary)">Illustrative entries, not saved transactions</p></div></div><div className="mt-4 divide-y divide-(--border)">{rajasthanDemo.expenses.map((expense) => <div key={expense.title} className="flex items-start justify-between gap-4 py-4 first:pt-0 last:pb-0"><div className="min-w-0"><p className="text-sm font-medium">{expense.title}</p><p className="mt-1 text-xs leading-5 text-(--text-secondary)">{expense.detail}</p><span className="mt-2 inline-flex rounded-md bg-(--surface-soft) px-2 py-1 text-[11px] text-(--text-muted)">{expense.category}</span></div><span className="shrink-0 font-financial text-sm text-(--text-primary)">{expense.amount}</span></div>)}</div></div>
      </div>
    </section>
    <div className="flex flex-col gap-4 rounded-xl border border-(--border) bg-(--surface) p-5 sm:flex-row sm:items-center sm:justify-between"><p className="text-sm text-(--text-secondary)">The demo has no editing controls and is isolated from member trip data.</p><Link to="/" className="inline-flex min-h-10 items-center gap-2 self-start text-sm font-medium text-(--brand-secondary) hover:underline">Back to TripSplit <ArrowRight aria-hidden="true" className="size-4" /></Link></div>
  </div>;
}
