import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatPaise } from "@/features/expenses/expense-domain";
import type { CategoryTotal } from "@/features/settlement/settlement-domain";

type CategoryDatum = { name: string; total: number };
type DayDatum = { day: string; total: number };
type MemberDatum = { name: string; paid: number; consumed: number };

export function AnalyticsCharts({
  categoryData, dayData, peopleData, categoryTotals, categoryNames, currency,
}: {
  categoryData: CategoryDatum[];
  dayData: DayDatum[];
  peopleData: MemberDatum[];
  categoryTotals: CategoryTotal[];
  categoryNames: Record<string, string>;
  currency: string;
}) {
  const formatChartValue = (value: unknown) => formatPaise(BigInt(Math.round(Number(value) * 100)), currency);
  return <>
    <section className="grid gap-5 xl:grid-cols-2">
      <article className="tallie-card min-w-0 p-4 sm:p-5">
        <h2 className="font-semibold">Spending by category</h2>
        <div className="mt-4 h-72" role="img" aria-label="Category-wise trip expenditure chart">
          <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={categoryData} dataKey="total" nameKey="name" outerRadius={100} fill="var(--brand-primary)" label /><Tooltip formatter={formatChartValue} /><Legend /></PieChart></ResponsiveContainer>
        </div>
        <ul className="grid gap-1 text-xs text-(--text-secondary)">{categoryTotals.map((row) => <li key={row.category} className="flex justify-between"><span>{categoryNames[row.category] ?? row.category}</span><span>{formatPaise(row.amountPaise, currency)}</span></li>)}</ul>
      </article>
      <article className="tallie-card min-w-0 p-4 sm:p-5">
        <h2 className="font-semibold">Daily expenditure</h2>
        <div className="mt-4 h-72" role="img" aria-label="Day-wise trip expenditure chart">
          <ResponsiveContainer width="100%" height="100%"><LineChart data={dayData} margin={{ top: 8, right: 8, bottom: 8, left: 0 }}><CartesianGrid stroke="var(--border)" strokeDasharray="3 3" /><XAxis dataKey="day" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} tickFormatter={(value) => `${currency} ${value}`} /><Tooltip formatter={formatChartValue} /><Line type="monotone" dataKey="total" name="Expenses" stroke="var(--brand-secondary)" strokeWidth={3} dot={{ fill: "var(--brand-secondary)" }} /></LineChart></ResponsiveContainer>
        </div>
        <p className="text-xs text-(--text-muted)">Calendar days use the trip timezone.</p>
      </article>
    </section>
    <section className="tallie-card min-w-0 p-4 sm:p-5">
      <h2 className="font-semibold">Paid versus consumed</h2>
      <div className="mt-4 h-80" role="img" aria-label="Member paid versus consumed chart">
        <ResponsiveContainer width="100%" height="100%"><BarChart data={peopleData} margin={{ top: 8, right: 8, bottom: 8, left: 0 }}><CartesianGrid stroke="var(--border)" strokeDasharray="3 3" /><XAxis dataKey="name" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} tickFormatter={(value) => `${currency} ${value}`} /><Tooltip formatter={formatChartValue} /><Legend /><Bar dataKey="paid" name="Paid" fill="var(--brand-primary)" radius={[4, 4, 0, 0]} /><Bar dataKey="consumed" name="Consumed" fill="var(--highlight)" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer>
      </div>
    </section>
  </>;
}
