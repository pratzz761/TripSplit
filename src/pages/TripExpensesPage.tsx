import { useMemo, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CalendarDays, CircleDollarSign, Pencil, Plus, ReceiptText, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/Notice";
import { useAuth } from "@/auth/AuthProvider";
import { datetimeForTripZone } from "@/features/trips/route-domain";
import { getMembers, getTrip, type Trip, type TripMember } from "@/features/trips/trip-service";
import { calculateExpenseShares, expenseSplitTypes, formatPaise, isExpenseEligible, parseAmountToPaise, type ExpenseMember, type ExpenseParticipantInput, type ExpenseSplitType } from "@/features/expenses/expense-domain";
import { createTripExpense, deleteTripExpense, listTripExpenses, updateTripExpense, type ExpenseCategory, type ExpenseInput, type ExpenseRecord } from "@/features/expenses/expense-service";

const categories: { value: ExpenseCategory; label: string }[] = [
  { value: "stay", label: "Stay" }, { value: "food", label: "Food" }, { value: "transport", label: "Transport" },
  { value: "activities", label: "Activities" }, { value: "shopping", label: "Shopping" }, { value: "other", label: "Other" },
];
const expenseKey = (tripId: string) => ["trip", tripId, "expenses"] as const;
const currencyDecimal = (paise: string) => `${BigInt(paise) / 100n}.${(BigInt(paise) % 100n).toString().padStart(2, "0")}`;

function moneyInput(value: string) { try { return parseAmountToPaise(value); } catch { return null; } }
function memberName(member: TripMember) { return member.profiles?.display_name ?? "Trip member"; }
function expenseTime(value: string, timezone: string) {
  return new Intl.DateTimeFormat(undefined, { timeZone: timezone, dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}
function eligibleAtFormTime(member: ExpenseMember, expenseAt: string, timezone: string) {
  try { return isExpenseEligible(member, expenseAt, timezone); } catch { return false; }
}
function expenseSaveError(issue: unknown) {
  const text = issue instanceof Error ? issue.message : "Unknown server error.";
  if (/failed to fetch|network|connection/i.test(text)) return "The expense service could not be reached. Check your connection; your form entries are still here.";
  if (/permission|not authorized|membership required|only .*admin|42501/i.test(text)) return `You do not have permission to save this expense. ${text}`;
  if (/changed|reload/i.test(text)) return `This expense changed elsewhere. Reload it before saving. ${text}`;
  return `The server did not save this expense. ${text}`;
}

export function TripExpensesPage() {
  const { tripId = "" } = useParams(); const { user } = useAuth(); const queryClient = useQueryClient();
  const tripQuery = useQuery({ queryKey: ["trip", tripId], queryFn: () => getTrip(tripId), enabled: Boolean(tripId) });
  const membersQuery = useQuery({ queryKey: ["trip", tripId, "members"], queryFn: () => getMembers(tripId), enabled: Boolean(tripId) });
  const expensesQuery = useQuery({ queryKey: expenseKey(tripId), queryFn: () => listTripExpenses(tripId), enabled: Boolean(tripId) });
  const [categoryFilter, setCategoryFilter] = useState("all"); const [dateFilter, setDateFilter] = useState("");
  const [editing, setEditing] = useState<ExpenseRecord | null>(null); const [formOpen, setFormOpen] = useState(false); const [detail, setDetail] = useState<ExpenseRecord | null>(null);
  const [pageError, setPageError] = useState("");
  const deleteMutation = useMutation({ mutationFn: deleteTripExpense, onSuccess: async () => { setPageError(""); setDetail(null); await queryClient.invalidateQueries({ queryKey: expenseKey(tripId) }); }, onError: (error) => setPageError(error.message) });
  const trip = tripQuery.data; const members = useMemo(() => membersQuery.data ?? [], [membersQuery.data]); const currentRole = trip?.trip_members.find((member) => member.user_id === user?.id && member.status === "active")?.role;
  const isAdmin = currentRole === "admin"; const canCreate = Boolean(currentRole);
  const names = useMemo(() => new Map(members.map((member) => [member.id, memberName(member)])), [members]);
  const filteredExpenses = useMemo(() => (expensesQuery.data ?? []).filter((expense) =>
    (categoryFilter === "all" || expense.category === categoryFilter) &&
    (!dateFilter || datetimeForTripZone(expense.expense_at, trip?.timezone ?? "UTC").slice(0, 10) === dateFilter)), [categoryFilter, dateFilter, expensesQuery.data, trip?.timezone]);

  if (tripQuery.isPending || membersQuery.isPending || expensesQuery.isPending) return <p role="status" className="py-12 text-center text-sm text-(--text-secondary)">Loading trip expenses…</p>;
  if (tripQuery.isError || membersQuery.isError || expensesQuery.isError) return <section className="mx-auto max-w-2xl"><Notice tone="error">{tripQuery.error?.message ?? membersQuery.error?.message ?? expensesQuery.error?.message}</Notice></section>;
  if (!trip) return null;

  const expenseMembers: ExpenseMember[] = members.map((member) => ({ id: member.id, name: memberName(member), joined_at: member.joined_at, left_at: member.left_at }));
  async function saveExpense(input: ExpenseInput) {
    if (editing) await updateTripExpense(editing.id, editing.updated_at, input);
    else await createTripExpense(tripId, input);
    setEditing(null); setFormOpen(false); setPageError("");
    await queryClient.invalidateQueries({ queryKey: expenseKey(tripId) });
  }
  function openCreate() { setEditing(null); setFormOpen(true); }
  function openEdit(expense: ExpenseRecord) { setDetail(null); setEditing(expense); setFormOpen(true); }
  function confirmDelete(expense: ExpenseRecord) {
    if (window.confirm(`Delete “${expense.title}” and its saved shares?`)) deleteMutation.mutate(expense.id);
  }

  return <div className="grid gap-6">
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div><Link to={`/trips/${tripId}/overview`} className="inline-flex items-center gap-1 text-sm text-(--text-secondary) hover:text-(--brand-primary)"><ArrowLeft className="size-4" />Trip overview</Link><p className="mt-4 text-xs font-semibold uppercase tracking-[0.13em] text-(--brand-secondary)">{trip.name}</p><h1 className="mt-1 font-editorial text-5xl">Expenses</h1><p className="mt-2 text-sm text-(--text-secondary)">Saved in {trip.base_currency}; shares remain fixed until an expense is edited.</p></div>
      {canCreate && trip.status !== "closed" && <Button onClick={openCreate}><Plus className="size-4" />Add expense</Button>}
    </div>
    {pageError && <Notice tone="error">{pageError}</Notice>}
    <section className="tallie-card grid gap-4 p-4 sm:p-5" aria-label="Expense filters">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end"><Field label="Category" htmlFor="expense-category-filter"><select id="expense-category-filter" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} className="min-h-11 w-full rounded-lg border border-(--border) bg-(--surface) px-3 text-sm sm:w-56"><option value="all">All categories</option>{categories.map((category) => <option value={category.value} key={category.value}>{category.label}</option>)}</select></Field><Field label="Expense date" htmlFor="expense-date-filter"><Input id="expense-date-filter" type="date" value={dateFilter} onChange={(event) => setDateFilter(event.target.value)} /></Field><p className="pb-3 text-xs text-(--text-muted)">{filteredExpenses.length} expense{filteredExpenses.length === 1 ? "" : "s"}</p></div>
    </section>
    {filteredExpenses.length === 0 ? <section className="tallie-card grid justify-items-center gap-3 px-6 py-14 text-center"><span className="grid size-12 place-items-center rounded-full bg-(--surface-soft) text-(--brand-primary)"><ReceiptText className="size-5" /></span><h2 className="text-lg font-semibold">{expensesQuery.data?.length ? "No expenses match these filters" : "No expenses recorded yet"}</h2><p className="max-w-md text-sm text-(--text-secondary)">{expensesQuery.data?.length ? "Clear a filter to see more trip costs." : "Add a shared cost to start the expense ledger."}</p>{!expensesQuery.data?.length && canCreate && trip.status !== "closed" && <Button variant="secondary" onClick={openCreate}><Plus className="size-4" />Add first expense</Button>}</section> : <section className="tallie-card overflow-hidden" aria-label="Chronological expenses"><div className="hidden grid-cols-[minmax(0,1.5fr)_minmax(110px,0.8fr)_minmax(130px,1fr)_minmax(100px,0.7fr)] gap-4 border-b border-(--border) bg-(--surface-elevated) px-5 py-3 text-xs font-semibold uppercase tracking-wide text-(--text-muted) sm:grid"><span>Expense</span><span>Paid by</span><span>Date</span><span className="text-right">Amount</span></div><div className="divide-y divide-(--border)">{filteredExpenses.map((expense) => <ExpenseRow key={expense.id} expense={expense} trip={trip} payerName={names.get(expense.paid_by_member_id) ?? "Trip member"} onOpen={() => setDetail(expense)} />)}</div></section>}
    {formOpen && <ExpenseDialog trip={trip} members={members} expenseMembers={expenseMembers} isAdmin={isAdmin} userId={user?.id ?? ""} initial={editing} onClose={() => { setEditing(null); setFormOpen(false); }} onSave={saveExpense} />}
    {detail && <ExpenseDetails expense={detail} trip={trip} members={members} names={names} canManage={canCreate && (detail.created_by === user?.id || isAdmin)} deleting={deleteMutation.isPending} onClose={() => setDetail(null)} onEdit={() => openEdit(detail)} onDelete={() => confirmDelete(detail)} />}
  </div>;
}

function ExpenseRow({ expense, trip, payerName, onOpen }: { expense: ExpenseRecord; trip: Trip; payerName: string; onOpen: () => void }) {
  const category = categories.find((item) => item.value === expense.category)?.label ?? expense.category;
  return <button type="button" onClick={onOpen} className="grid w-full gap-3 px-4 py-4 text-left hover:bg-(--surface-elevated) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-(--brand-secondary) sm:grid-cols-[minmax(0,1.5fr)_minmax(110px,0.8fr)_minmax(130px,1fr)_minmax(100px,0.7fr)] sm:items-center sm:gap-4 sm:px-5">
    <span className="min-w-0"><span className="flex flex-wrap items-center gap-2 font-medium text-(--text-primary)">{expense.title}{expense.is_fixed_cost && <span className="rounded-full bg-(--brand-warm)/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-(--brand-secondary)">Fixed</span>}</span><span className="mt-1 block text-xs text-(--text-muted)">{category} · {expense.expense_shares.length} participant{expense.expense_shares.length === 1 ? "" : "s"}</span></span>
    <span className="text-xs text-(--text-secondary)">Paid by {payerName}</span><span className="flex items-center gap-1 text-xs text-(--text-secondary)"><CalendarDays className="size-3.5" />{expenseTime(expense.expense_at, trip.timezone)}</span><span className="text-right text-sm font-semibold tabular-nums text-(--text-primary)">{formatPaise(BigInt(expense.amount_paise), trip.base_currency)}</span>
  </button>;
}

function ExpenseDialog({ trip, members, expenseMembers, isAdmin, userId, initial, onClose, onSave }: {
  trip: Trip; members: TripMember[]; expenseMembers: ExpenseMember[]; isAdmin: boolean; userId: string; initial: ExpenseRecord | null;
  onClose: () => void; onSave: (input: ExpenseInput) => Promise<void>;
}) {
  const initialDate = initial ? datetimeForTripZone(initial.expense_at, trip.timezone) : datetimeForTripZone(new Date().toISOString(), trip.timezone);
  const initialShares = initial?.expense_shares ?? [];
  const defaultIds = initial ? initialShares.map((share) => share.member_id) : expenseMembers.filter((member) => isExpenseEligible(member, initialDate, trip.timezone)).map((member) => member.id);
  const [title, setTitle] = useState(initial?.title ?? ""); const [amount, setAmount] = useState(initial ? currencyDecimal(initial.amount_paise) : "");
  const [category, setCategory] = useState<ExpenseCategory>(initial?.category ?? "other"); const [expenseAt, setExpenseAt] = useState(initialDate);
  const [payer, setPayer] = useState(initial?.paid_by_member_id ?? members.find((member) => member.user_id === userId)?.id ?? "");
  const [splitType, setSplitType] = useState<ExpenseSplitType>(initial?.split_type ?? "equal"); const [fixed, setFixed] = useState(initial?.is_fixed_cost ?? false);
  const [notes, setNotes] = useState(initial?.notes ?? ""); const [selected, setSelected] = useState(defaultIds);
  const [exact, setExact] = useState<Record<string, string>>(Object.fromEntries(initialShares.map((share) => [share.member_id, currencyDecimal(share.share_paise)])));
  const [overrides, setOverrides] = useState<Record<string, { enabled: boolean; reason: string }>>(Object.fromEntries(initialShares.map((share) => [share.member_id, { enabled: share.admin_override, reason: share.override_reason ?? "" }])));
  const [error, setError] = useState(""); const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [amountPaise, previewError] = useMemo(() => {
    try { return [parseAmountToPaise(amount), ""] as const; } catch (issue) { return [null, issue instanceof Error ? issue.message : "Enter an amount."] as const; }
  }, [amount]);
  const preview = useMemo(() => {
    if (!amountPaise) return { shares: [], error: previewError };
    const participants: ExpenseParticipantInput[] = selected.map((memberId) => ({
      member_id: memberId,
      exact_paise: splitType === "exact" ? moneyInput(exact[memberId] ?? "") ?? undefined : undefined,
      admin_override: overrides[memberId]?.enabled ?? false,
      override_reason: overrides[memberId]?.reason ?? "",
    }));
    try { return { shares: calculateExpenseShares({ amountPaise, splitType, participants, members: expenseMembers, localExpenseAt: expenseAt, timezone: trip.timezone, isAdmin, isFixedCost: fixed }), error: "" }; }
    catch (issue) { return { shares: [], error: issue instanceof Error ? issue.message : "Check participants and shares." }; }
  }, [amountPaise, previewError, selected, splitType, exact, overrides, expenseMembers, expenseAt, trip.timezone, isAdmin, fixed]);

  function toggleParticipant(id: string) { setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]); }
  function clearFieldError(field: string) { setFieldErrors((current) => { if (!current[field]) return current; const next = { ...current }; delete next[field]; return next; }); setError(""); }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    const errors: Record<string, string> = {};
    if (!title.trim()) errors.title = "Enter a short title for this expense.";
    if (!amountPaise) errors.amount = previewError || "Enter a valid amount with up to two decimal places.";
    if (!expenseAt) errors.expenseAt = "Choose when this expense occurred in the trip timezone.";
    if (!payer) errors.payer = "Choose the trip member who paid.";
    if (!selected.length) errors.participants = "Select at least one member who shares this expense.";
    if (splitType === "exact") for (const memberId of selected) if (moneyInput(exact[memberId] ?? "") === null) errors[`share-${memberId}`] = "Enter a non-negative amount with up to two decimal places.";
    if (preview.error && !Object.keys(errors).length) errors.shares = preview.error;
    setFieldErrors(errors);
    if (Object.keys(errors).length || !amountPaise || preview.error || !preview.shares.length) return;
    setSaving(true);
    try { await onSave({ title: title.trim(), amount_paise: amountPaise, category, expense_at: expenseAt, paid_by_member_id: payer, split_type: splitType, is_fixed_cost: fixed, notes: notes.trim(), shares: preview.shares }); }
    catch (issue) { setError(expenseSaveError(issue)); }
    finally { setSaving(false); }
  }

  return <div className="fixed inset-0 z-50 flex items-end justify-center bg-(--text-primary)/35 sm:items-center sm:p-5" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="expense-dialog-title" className="max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-t-2xl border border-(--border) bg-(--background) p-4 shadow-2xl sm:rounded-2xl sm:p-6">
      <div className="mb-5 flex items-start justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.12em] text-(--brand-secondary)">{trip.base_currency} · {initial ? "Edit saved expense" : "New expense"}</p><h2 id="expense-dialog-title" className="mt-1 text-2xl font-semibold">{initial ? "Update expense" : "Add expense"}</h2></div><button type="button" onClick={onClose} aria-label="Close expense form" className="grid size-10 place-items-center rounded-lg text-(--text-muted) hover:bg-(--surface-soft)"><X className="size-5" /></button></div>
      <form onSubmit={(event) => void submit(event)} className="grid gap-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Title" htmlFor="expense-title" error={fieldErrors.title}><Input id="expense-title" aria-invalid={Boolean(fieldErrors.title)} maxLength={120} value={title} onChange={(event) => { setTitle(event.target.value); clearFieldError("title"); }} placeholder="Jaipur dinner" /></Field>
          <Field label={`Amount (${trip.base_currency})`} htmlFor="expense-amount" error={fieldErrors.amount} hint={fieldErrors.amount ? undefined : "Enter up to two decimal places; saved as integer paise."}><Input id="expense-amount" aria-invalid={Boolean(fieldErrors.amount)} inputMode="decimal" value={amount} onChange={(event) => { setAmount(event.target.value); clearFieldError("amount"); clearFieldError("shares"); }} placeholder="0.00" /></Field>
          <Field label="Category" htmlFor="expense-category"><select id="expense-category" value={category} onChange={(event) => setCategory(event.target.value as ExpenseCategory)} className="min-h-11 rounded-lg border border-(--border) bg-(--surface) px-3 text-sm">{categories.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></Field>
          <Field label={`Expense date and time · ${trip.timezone}`} htmlFor="expense-at" error={fieldErrors.expenseAt}><Input id="expense-at" type="datetime-local" aria-invalid={Boolean(fieldErrors.expenseAt)} value={expenseAt} onChange={(event) => { setExpenseAt(event.target.value); clearFieldError("expenseAt"); clearFieldError("shares"); }} /></Field>
          <Field label="Paid by" htmlFor="expense-payer" error={fieldErrors.payer}><select id="expense-payer" aria-invalid={Boolean(fieldErrors.payer)} value={payer} onChange={(event) => { setPayer(event.target.value); clearFieldError("payer"); }} className="min-h-11 rounded-lg border border-(--border) bg-(--surface) px-3 text-sm">{members.map((member) => <option value={member.id} key={member.id}>{memberName(member)}{member.status === "left" ? " · left" : ""}</option>)}</select></Field>
          <Field label="Split type" htmlFor="expense-split"><select id="expense-split" value={splitType} onChange={(event) => setSplitType(event.target.value as ExpenseSplitType)} className="min-h-11 rounded-lg border border-(--border) bg-(--surface) px-3 text-sm">{expenseSplitTypes.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></Field>
          {isAdmin && <label className="flex min-h-11 items-center gap-3 rounded-lg border border-(--border) bg-(--surface) px-3 text-sm"><input type="checkbox" checked={fixed} onChange={(event) => setFixed(event.target.checked)} className="size-4 accent-(--brand-primary)" />Advance cost with explicit participants</label>}
          <Field label="Notes (optional)" htmlFor="expense-notes"><textarea id="expense-notes" rows={2} maxLength={2000} value={notes} onChange={(event) => setNotes(event.target.value)} className="min-h-11 w-full rounded-lg border border-(--border) bg-(--surface) px-3 py-2 text-sm" placeholder="Optional details" /></Field>
        </div>
        <section className="grid gap-3 rounded-xl border border-(--border) bg-(--surface) p-4" aria-labelledby="expense-participants-title">
          <div><h3 id="expense-participants-title" className="font-semibold">Who shares this expense?</h3><p className="mt-1 text-xs leading-5 text-(--text-muted)">Default participation follows joined_at ≤ expense time &lt; left_at in the trip timezone.</p></div>
          {members.length === 0 ? <p className="text-sm text-(--text-muted)">No trip members are available.</p> : members.map((member) => {
            const eligible = eligibleAtFormTime(expenseMembers.find((item) => item.id === member.id)!, expenseAt, trip.timezone);
            const checked = selected.includes(member.id); const override = overrides[member.id]?.enabled ?? false;
            return <div key={member.id} className="grid gap-2 border-t border-(--border) pt-3 sm:grid-cols-[minmax(0,1fr)_125px_155px] sm:items-center">
              <label className="flex min-h-10 items-center gap-3 text-sm"><input type="checkbox" checked={checked} onChange={() => toggleParticipant(member.id)} className="size-4 accent-(--brand-primary)" /><span>{memberName(member)} <span className="text-xs text-(--text-muted)">{eligible ? "Eligible" : member.status === "left" ? "Left before this expense" : "Joined after this expense"}</span></span></label>
              {checked && splitType === "exact" && <div><label className="mb-1 block text-xs text-(--text-secondary)" htmlFor={`share-${member.id}`}>{memberName(member)} share</label><Input id={`share-${member.id}`} aria-invalid={Boolean(fieldErrors[`share-${member.id}`])} inputMode="decimal" value={exact[member.id] ?? ""} onChange={(event) => { setExact((current) => ({ ...current, [member.id]: event.target.value })); clearFieldError(`share-${member.id}`); clearFieldError("shares"); }} placeholder="0.00" />{fieldErrors[`share-${member.id}`] && <p className="mt-1 text-xs text-(--danger)" role="alert">{fieldErrors[`share-${member.id}`]}</p>}</div>}
              {checked && isAdmin && !eligible && <label className="flex items-center gap-2 text-xs text-(--text-secondary)"><input type="checkbox" checked={override} onChange={(event) => setOverrides((current) => ({ ...current, [member.id]: { ...current[member.id], enabled: event.target.checked, reason: current[member.id]?.reason ?? "" } }))} className="size-4 accent-(--brand-primary)" />Admin override</label>}
              {checked && override && isAdmin && <div className="sm:col-span-3"><Input aria-label={`Reason for including ${memberName(member)}`} required minLength={3} maxLength={200} value={overrides[member.id]?.reason ?? ""} onChange={(event) => setOverrides((current) => ({ ...current, [member.id]: { enabled: true, reason: event.target.value } }))} placeholder="Reason for including this member" /></div>}
            </div>;
          })}
          {fieldErrors.participants && <p className="text-sm text-(--danger)" role="alert">{fieldErrors.participants}</p>}
          <div className="mt-1 border-t border-(--border) pt-3"><div className="flex items-center gap-2 text-sm font-semibold"><CircleDollarSign className="size-4 text-(--brand-primary)" />Share preview</div>{preview.error ? <p role="alert" className="mt-2 text-sm text-(--danger)">{fieldErrors.shares ?? preview.error}</p> : <div className="mt-2 grid gap-1">{preview.shares.map((share) => <div key={share.member_id} className="flex justify-between gap-3 text-sm"><span>{members.find((member) => member.id === share.member_id)?.profiles?.display_name ?? "Trip member"}{share.admin_override && <span className="ml-2 text-xs text-(--brand-secondary)">Admin override</span>}</span><span className="tabular-nums">{formatPaise(share.share_paise, trip.base_currency)}</span></div>)}</div>}</div>
        </section>
        {error && <Notice tone="error">{error}</Notice>}
        <div className="flex flex-wrap gap-2"><Button type="submit" disabled={saving}>{saving ? "Saving…" : initial ? "Save changes" : "Save expense"}</Button><Button type="button" variant="secondary" disabled={saving} onClick={onClose}>Cancel</Button></div>
      </form>
    </section>
  </div>;
}

function ExpenseDetails({ expense, trip, members, names, canManage, deleting, onClose, onEdit, onDelete }: {
  expense: ExpenseRecord; trip: Trip; members: TripMember[]; names: Map<string, string>; canManage: boolean; deleting: boolean;
  onClose: () => void; onEdit: () => void; onDelete: () => void;
}) {
  const payer = members.find((member) => member.id === expense.paid_by_member_id);
  return <div className="fixed inset-0 z-50 flex items-end justify-center bg-(--text-primary)/35 sm:items-center sm:p-5" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="expense-detail-title" className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-t-2xl border border-(--border) bg-(--background) p-5 shadow-2xl sm:rounded-2xl sm:p-6">
      <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-(--brand-secondary)">{categories.find((item) => item.value === expense.category)?.label} · {expense.is_fixed_cost ? "Fixed expense" : "Shared expense"}</p><h2 id="expense-detail-title" className="mt-1 text-2xl font-semibold">{expense.title}</h2><p className="mt-1 text-sm text-(--text-secondary)">{expenseTime(expense.expense_at, trip.timezone)}</p></div><button type="button" aria-label="Close expense details" onClick={onClose} className="grid size-10 place-items-center rounded-lg hover:bg-(--surface-soft)"><X className="size-5" /></button></div>
      <p className="mt-5 text-3xl font-semibold tabular-nums">{formatPaise(BigInt(expense.amount_paise), trip.base_currency)}</p><p className="mt-1 text-sm text-(--text-secondary)">Paid by {payer ? memberName(payer) : "Trip member"} · {expense.split_type} split</p>
      {expense.notes && <p className="mt-4 whitespace-pre-wrap rounded-lg bg-(--surface-soft) p-3 text-sm leading-6 text-(--text-secondary)">{expense.notes}</p>}
      <h3 className="mt-6 font-semibold">Saved shares</h3><div className="mt-2 divide-y divide-(--border) border-y border-(--border)">{expense.expense_shares.map((share) => <div key={share.id} className="flex items-center justify-between gap-4 py-3"><div><p className="text-sm font-medium">{names.get(share.member_id) ?? "Trip member"}</p><p className="text-xs text-(--text-muted)">{share.admin_override ? `Admin override · ${share.override_reason}` : "Eligible at expense time"}</p></div><p className="text-sm font-semibold tabular-nums">{formatPaise(BigInt(share.share_paise), trip.base_currency)}</p></div>)}</div>
      {canManage && trip.status !== "closed" && <div className="mt-5 flex flex-wrap gap-2"><Button onClick={onEdit}><Pencil className="size-4" />Edit expense</Button><Button variant="quiet" disabled={deleting} onClick={onDelete}><Trash2 className="size-4" />{deleting ? "Deleting…" : "Delete"}</Button></div>}
    </section>
  </div>;
}
