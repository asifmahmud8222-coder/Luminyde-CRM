"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowDownToLine, ArrowUpRight, BadgePercent, CalendarDays, CheckCircle2, CircleDollarSign, Clock3, CreditCard, Package, Plus, Search, UsersRound, Wallet, XCircle } from "lucide-react";
import * as XLSX from "xlsx";
import { useCRM } from "@/components/crm-provider";
import { RevenueFormDialog } from "@/components/revenue-form-dialog";
import { RevenueProductDialog } from "@/components/revenue-product-dialog";
import { Avatar, Button, EmptyState, Input, Modal, PageHeader, Select } from "@/components/ui";
import { formatCurrency, formatDate, formatTime } from "@/lib/format";
import type { RevenueBillingCycle, RevenueEntry, RevenueProduct, RevenueStatus } from "@/lib/types";

const TIMEZONES = { timeZone: "Asia/Kolkata" } as const;
const DATE_PRESETS = ["Last 24 hours", "Today", "Yesterday", "Last 7 days", "Last week", "Last 30 days", "This month", "Last month", "This quarter", "This year", "All time", "Custom"] as const;
type DatePreset = typeof DATE_PRESETS[number];
type DateRange = { from: string | null; to: string | null };
type TrendPoint = { key: string; label: string; value: number };

function istDateKey(value: Date | string) {
  const parts = new Intl.DateTimeFormat("en-US", { ...TIMEZONES, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(value));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function shiftDateKey(value: string, days: number) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function monthKey(year: number, month: number) {
  return `${year}-${String(month).padStart(2, "0")}-01`;
}

function getDateRange(preset: DatePreset, customFrom: string, customTo: string): DateRange {
  const today = istDateKey(new Date());
  const [year, month] = today.split("-").map(Number);
  if (preset === "Today") return { from: today, to: today };
  if (preset === "Yesterday") return { from: shiftDateKey(today, -1), to: shiftDateKey(today, -1) };
  if (preset === "Last 7 days") return { from: shiftDateKey(today, -6), to: today };
  if (preset === "Last 30 days") return { from: shiftDateKey(today, -29), to: today };
  if (preset === "Last week") {
    const currentMonday = shiftDateKey(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
    return { from: shiftDateKey(currentMonday, -7), to: shiftDateKey(currentMonday, -1) };
  }
  if (preset === "This month") return { from: monthKey(year, month), to: today };
  if (preset === "Last month") {
    const start = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 10);
    return { from: start, to: shiftDateKey(monthKey(year, month), -1) };
  }
  if (preset === "This quarter") return { from: monthKey(year, Math.floor((month - 1) / 3) * 3 + 1), to: today };
  if (preset === "This year") return { from: `${year}-01-01`, to: today };
  if (preset === "Custom") return { from: customFrom || null, to: customTo || null };
  return { from: null, to: null };
}

function inDateRange(entry: RevenueEntry, preset: DatePreset, range: DateRange) {
  const time = new Date(entry.bookedAt).getTime();
  if (preset === "Last 24 hours") return time >= Date.now() - 86_400_000 && time <= Date.now();
  const key = istDateKey(entry.bookedAt);
  return (!range.from || key >= range.from) && (!range.to || key <= range.to);
}

function compactCurrency(value: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", notation: "compact", maximumFractionDigits: 1 }).format(value);
}

function trendPoints(entries: RevenueEntry[], preset: DatePreset, range: DateRange): TrendPoint[] {
  const revenueEntries = entries.filter((entry) => entry.status !== "cancelled");
  const now = new Date();
  if (preset === "Last 24 hours") {
    const start = Date.now() - 86_400_000;
    const size = 3 * 60 * 60 * 1000;
    return Array.from({ length: 8 }, (_, index) => {
      const bucketStart = start + index * size;
      const bucketEnd = bucketStart + size;
      const labelDate = new Intl.DateTimeFormat("en-IN", { ...TIMEZONES, hour: "numeric" }).format(new Date(bucketStart));
      return { key: String(index), label: labelDate, value: revenueEntries.filter((entry) => { const value = new Date(entry.bookedAt).getTime(); return value >= bucketStart && value < bucketEnd; }).reduce((sum, entry) => sum + entry.amount, 0) };
    });
  }

  let from = range.from ?? (revenueEntries.length ? revenueEntries.reduce((min, entry) => istDateKey(entry.bookedAt) < min ? istDateKey(entry.bookedAt) : min, istDateKey(revenueEntries[0].bookedAt)) : istDateKey(now));
  const to = range.to ?? istDateKey(now);
  const days = Math.floor((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
  if (days <= 62) {
    return Array.from({ length: Math.max(1, days) }, (_, index) => {
      const key = shiftDateKey(from, index);
      const label = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", day: "numeric", month: "short" }).format(new Date(`${key}T00:00:00Z`));
      return { key, label, value: revenueEntries.filter((entry) => istDateKey(entry.bookedAt) === key).reduce((sum, entry) => sum + entry.amount, 0) };
    });
  }

  const startParts = from.split("-").map(Number);
  const endParts = to.split("-").map(Number);
  let startYear = startParts[0];
  let startMonth = startParts[1];
  const endIndex = endParts[0] * 12 + endParts[1] - 1;
  if (endIndex - (startYear * 12 + startMonth - 1) > 23) {
    const trailingStart = endIndex - 23;
    startYear = Math.floor(trailingStart / 12);
    startMonth = trailingStart % 12 + 1;
    from = monthKey(startYear, startMonth);
  }
  const firstIndex = startYear * 12 + startMonth - 1;
  const count = Math.max(1, Math.min(24, endIndex - firstIndex + 1));
  return Array.from({ length: count }, (_, index) => {
    const absoluteMonth = firstIndex + index;
    const y = Math.floor(absoluteMonth / 12);
    const m = absoluteMonth % 12 + 1;
    const key = monthKey(y, m);
    const label = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", month: "short", year: "2-digit" }).format(new Date(`${key}T00:00:00Z`));
    return { key, label, value: revenueEntries.filter((entry) => istDateKey(entry.bookedAt).slice(0, 7) === key.slice(0, 7)).reduce((sum, entry) => sum + entry.amount, 0) };
  });
}

function RevenueTrendChart({ points }: { points: TrendPoint[] }) {
  const width = 720; const height = 230; const left = 62; const right = 18; const top = 18; const bottom = 38;
  const plotWidth = width - left - right; const plotHeight = height - top - bottom;
  const max = Math.max(1, ...points.map((point) => point.value));
  const coords = points.map((point, index) => ({ x: left + (points.length <= 1 ? plotWidth / 2 : (index / (points.length - 1)) * plotWidth), y: top + plotHeight - (point.value / max) * plotHeight }));
  const line = coords.map((point) => `${point.x},${point.y}`).join(" ");
  const area = coords.length ? `${coords[0].x},${top + plotHeight} ${line} ${coords[coords.length - 1].x},${top + plotHeight}` : "";
  const tickIndexes = [...new Set([0, Math.floor((points.length - 1) / 4), Math.floor((points.length - 1) / 2), Math.floor(((points.length - 1) * 3) / 4), points.length - 1].filter((index) => index >= 0))];
  return <div className="revenue-chart-wrap"><svg className="revenue-trend-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Revenue trend chart">
    {[0, 1, 2, 3].map((step) => { const y = top + (plotHeight * step) / 3; const value = max * (1 - step / 3); return <g key={step}><line x1={left} x2={width - right} y1={y} y2={y} className="chart-gridline" /><text x={left - 9} y={y + 3} className="chart-axis-label" textAnchor="end">{compactCurrency(value)}</text></g>; })}
    {coords.length > 1 && <polygon points={area} className="chart-area" />}
    {coords.length > 1 && <polyline points={line} className="chart-line" />}
    {coords.map((point, index) => <circle key={points[index].key} cx={point.x} cy={point.y} r="3.4" className="chart-point"><title>{points[index].label}: {formatCurrency(points[index].value)}</title></circle>)}
    {tickIndexes.map((index) => <text key={`tick-${index}`} x={coords[index]?.x ?? 0} y={height - 12} className="chart-axis-label" textAnchor="middle">{points[index]?.label}</text>)}
  </svg></div>;
}

function RevenueProductChart({ rows }: { rows: { name: string; amount: number; count: number }[] }) {
  const max = Math.max(1, ...rows.map((row) => row.amount));
  return <div className="revenue-bar-list">{rows.length ? rows.map((row) => <div className="revenue-bar-row" key={row.name}><div className="revenue-bar-head"><b title={row.name}>{row.name}</b><span>{formatCurrency(row.amount)}</span></div><div className="revenue-bar-track"><i style={{ width: `${Math.max(2, row.amount / max * 100)}%` }} /></div><small>{row.count} deal{row.count === 1 ? "" : "s"}</small></div>) : <div className="empty-mini">No product revenue in this period.</div>}</div>;
}

function TeamPerformanceChart({ rows }: { rows: { id: string; name: string; color?: string; amount: number; count: number }[] }) {
  const max = Math.max(1, ...rows.map((row) => row.amount));
  return <div className="revenue-team-list">{rows.length ? rows.map((row) => <div className="revenue-team-row" key={row.id}><Avatar name={row.name} color={row.color} size="sm" /><div className="revenue-team-copy"><div className="revenue-bar-head"><b>{row.name}</b><span>{formatCurrency(row.amount)}</span></div><div className="revenue-bar-track"><i style={{ width: `${Math.max(row.amount ? 2 : 0, row.amount / max * 100)}%` }} /></div><small>{row.count} deal{row.count === 1 ? "" : "s"}</small></div></div>) : <div className="empty-mini">No team revenue in this period.</div>}</div>;
}

function RevenueStatusChart({ entries }: { entries: RevenueEntry[] }) {
  const rows: { status: RevenueStatus; title: string; icon: typeof CheckCircle2 }[] = [
    { status: "paid", title: "Paid", icon: CheckCircle2 },
    { status: "booked", title: "Booked", icon: Clock3 },
    { status: "cancelled", title: "Cancelled", icon: XCircle },
  ];
  const total = Math.max(1, entries.length);
  return <div className="revenue-status-list">{rows.map(({ status, title, icon: Icon }) => {
    const matching = entries.filter((entry) => entry.status === status);
    const value = matching.reduce((sum, entry) => sum + entry.amount, 0);
    return <div className="revenue-status-row" key={status}><div className={`revenue-status-icon status-${status}`}><Icon size={14} /></div><div className="revenue-status-copy"><div className="revenue-bar-head"><b>{title}</b><span>{formatCurrency(value)}</span></div><div className="revenue-bar-track"><i className={`bar-${status}`} style={{ width: `${matching.length / total * 100}%` }} /></div><small>{matching.length} record{matching.length === 1 ? "" : "s"}</small></div></div>;
  })}</div>;
}

export default function RevenuePage() {
  const { users, leads, revenueProducts, revenues, currentUser, workspace, updateRevenueProduct, updateRevenueStatus } = useCRM();
  const isAdmin = currentUser.role === "admin";
  const [selectedUser, setSelectedUser] = useState("all");
  const [selectedProduct, setSelectedProduct] = useState("all");
  const [selectedCycle, setSelectedCycle] = useState("all");
  const [selectedStatus, setSelectedStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [datePreset, setDatePreset] = useState<DatePreset>("Last 30 days");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [showRevenueForm, setShowRevenueForm] = useState(false);
  const [showProductManager, setShowProductManager] = useState(false);
  const [showProductForm, setShowProductForm] = useState(false);
  const [editingProduct, setEditingProduct] = useState<RevenueProduct | undefined>();
  const [updatingRevenueId, setUpdatingRevenueId] = useState("");
  const [error, setError] = useState("");
  const dateRange = useMemo(() => getDateRange(datePreset, customFrom, customTo), [datePreset, customFrom, customTo]);
  const filteredEntries = useMemo(() => {
    const query = search.trim().toLowerCase();
    return revenues.filter((entry) => {
      const lead = leads.find((item) => item.id === entry.leadId);
      const rep = users.find((user) => user.id === entry.salesRepId);
      const visibleToUser = isAdmin ? selectedUser === "all" || entry.salesRepId === selectedUser : entry.salesRepId === currentUser.id;
      const queryMatch = !query || [entry.productName, lead?.name ?? "", lead?.company ?? "", rep?.name ?? "", entry.notes].some((value) => value.toLowerCase().includes(query));
      return visibleToUser && inDateRange(entry, datePreset, dateRange) &&
        (selectedProduct === "all" || entry.productId === selectedProduct) &&
        (selectedCycle === "all" || entry.billingCycle === selectedCycle) &&
        (selectedStatus === "all" || entry.status === selectedStatus) && queryMatch;
    }).sort((a, b) => b.bookedAt.localeCompare(a.bookedAt));
  }, [revenues, leads, users, isAdmin, selectedUser, currentUser.id, datePreset, dateRange, selectedProduct, selectedCycle, selectedStatus, search]);

  const activeEntries = filteredEntries.filter((entry) => entry.status !== "cancelled");
  const netRevenue = activeEntries.reduce((sum, entry) => sum + entry.amount, 0);
  const grossRevenue = activeEntries.reduce((sum, entry) => sum + entry.unitPrice, 0);
  const paidRevenue = activeEntries.filter((entry) => entry.status === "paid").reduce((sum, entry) => sum + entry.amount, 0);
  const bookedRevenue = activeEntries.filter((entry) => entry.status === "booked").reduce((sum, entry) => sum + entry.amount, 0);
  const discountsGiven = grossRevenue - netRevenue;
  const averageDeal = activeEntries.length ? netRevenue / activeEntries.length : 0;
  const points = useMemo(() => trendPoints(filteredEntries, datePreset, dateRange), [filteredEntries, datePreset, dateRange]);
  const productChartRows = useMemo(() => {
    const grouped = new Map<string, { name: string; amount: number; count: number }>();
    activeEntries.forEach((entry) => { const current = grouped.get(entry.productName) ?? { name: entry.productName, amount: 0, count: 0 }; current.amount += entry.amount; current.count += 1; grouped.set(entry.productName, current); });
    return [...grouped.values()].sort((a, b) => b.amount - a.amount).slice(0, 8);
  }, [activeEntries]);
  const teamChartRows = useMemo(() => users.filter((user) => selectedUser === "all" || user.id === selectedUser).map((user) => {
    const userEntries = activeEntries.filter((entry) => entry.salesRepId === user.id);
    return { id: user.id, name: user.name, color: user.color, amount: userEntries.reduce((sum, entry) => sum + entry.amount, 0), count: userEntries.length };
  }).sort((a, b) => b.amount - a.amount), [users, activeEntries, selectedUser]);
  const pageCount = Math.max(1, Math.ceil(filteredEntries.length / pageSize));
  const visibleEntries = filteredEntries.slice((page - 1) * pageSize, page * pageSize);
  const dateSummary = datePreset === "Custom" ? `${customFrom || "Any date"} – ${customTo || "Any date"}` : datePreset;
  const selectedUserName = selectedUser === "all" ? "All team members" : users.find((user) => user.id === selectedUser)?.name ?? "Team member";

  function exportReport() {
    const selectedRows = filteredEntries.map((entry) => {
      const lead = leads.find((item) => item.id === entry.leadId);
      const rep = users.find((user) => user.id === entry.salesRepId);
      return {
        "Deal Date": formatDate(entry.bookedAt), "Deal Time": formatTime(entry.bookedAt), Customer: lead?.name ?? "",
        Company: lead?.company ?? "", Product: entry.productName, "Billing Cycle": entry.billingCycle,
        "Sales Owner": rep?.name ?? "", "List Price (INR)": entry.unitPrice, "Discount (%)": entry.discountPercent,
        "Net Revenue (INR)": entry.amount, Status: entry.status, Notes: entry.notes,
      };
    });
    const summary = [
      { Metric: "Date filter", Value: dateSummary }, { Metric: "Team filter", Value: isAdmin ? selectedUserName : currentUser.name },
      { Metric: "Net revenue (INR)", Value: netRevenue }, { Metric: "Paid revenue (INR)", Value: paidRevenue },
      { Metric: "Booked revenue (INR)", Value: bookedRevenue }, { Metric: "Gross revenue before discount (INR)", Value: grossRevenue },
      { Metric: "Discounts given (INR)", Value: discountsGiven }, { Metric: "Completed deals", Value: activeEntries.length },
      { Metric: "Cancelled deals", Value: filteredEntries.filter((entry) => entry.status === "cancelled").length },
    ];
    const byProduct = productChartRows.map((row) => ({ Product: row.name, "Net Revenue (INR)": row.amount, Deals: row.count }));
    const byTeam = isAdmin ? teamChartRows.map((row) => ({ "Sales Owner": row.name, "Net Revenue (INR)": row.amount, Deals: row.count })) : [];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(summary), "Summary");
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(selectedRows), "Transactions");
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(byProduct), "By Product");
    if (isAdmin) XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(byTeam), "Team Performance");
    XLSX.writeFile(workbook, `luminyde-revenue-${istDateKey(new Date())}.xlsx`);
  }

  async function changeStatus(entryId: string, nextStatus: RevenueStatus) {
    setUpdatingRevenueId(entryId); setError("");
    try { await updateRevenueStatus(entryId, nextStatus); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not update this revenue record."); }
    finally { setUpdatingRevenueId(""); }
  }

  async function toggleProductActive(product: RevenueProduct) {
    setError("");
    try { await updateRevenueProduct(product.id, { active: !product.active }); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not update this product."); }
  }

  return <>
    <PageHeader eyebrow="Sales performance" title="Revenue" description={isAdmin ? "Track company revenue, team performance, discounts and deal status." : "Track your revenue, discounts and deal status."} actions={<>
      <Button icon={<ArrowDownToLine size={14} />} onClick={exportReport}>Download Excel</Button>
      {isAdmin && <Button icon={<Package size={14} />} onClick={() => { setError(""); setShowProductManager(true); }}>Manage products</Button>}
      <Button variant="primary" icon={<Plus size={14} />} onClick={() => { setError(""); setShowRevenueForm(true); }}>Add revenue</Button>
    </>} />

    {error && <div className="revenue-alert" role="alert">{error}<button onClick={() => setError("")}>Dismiss</button></div>}
    <section className="panel revenue-filter-panel">
      <div className="revenue-filter-title"><div><b><CalendarDays size={15} />Revenue filters</b><small>{isAdmin ? selectedUserName : `Showing only revenue owned by ${currentUser.name}`}</small></div><span>{filteredEntries.length} matching records</span></div>
      <div className="revenue-filters">
        {isAdmin && <label className="form-field"><span>Team member</span><Select value={selectedUser} onChange={(event) => { setSelectedUser(event.target.value); setPage(1); }}><option value="all">All team members</option>{users.map((user) => <option value={user.id} key={user.id}>{user.name}</option>)}</Select></label>}
        <label className="form-field"><span>Date range</span><Select value={datePreset} onChange={(event) => { setDatePreset(event.target.value as DatePreset); setPage(1); }}>{DATE_PRESETS.map((preset) => <option key={preset}>{preset}</option>)}</Select></label>
        <label className="form-field"><span>Product</span><Select value={selectedProduct} onChange={(event) => { setSelectedProduct(event.target.value); setPage(1); }}><option value="all">All products</option>{revenueProducts.map((product) => <option value={product.id} key={product.id}>{product.name}{product.active ? "" : " (inactive)"}</option>)}</Select></label>
        <label className="form-field"><span>Billing cycle</span><Select value={selectedCycle} onChange={(event) => { setSelectedCycle(event.target.value); setPage(1); }}><option value="all">Monthly and yearly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option></Select></label>
        <label className="form-field"><span>Status</span><Select value={selectedStatus} onChange={(event) => { setSelectedStatus(event.target.value); setPage(1); }}><option value="all">All statuses</option><option value="paid">Paid</option><option value="booked">Booked</option><option value="cancelled">Cancelled</option></Select></label>
        <label className="form-field revenue-search"><span>Search deals</span><div className="revenue-search-box"><Search size={14} /><Input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Customer, company, product…" /></div></label>
      </div>
      {datePreset === "Custom" && <div className="revenue-custom-dates"><label className="form-field"><span>From</span><Input type="date" value={customFrom} onChange={(event) => { setCustomFrom(event.target.value); setPage(1); }} /></label><label className="form-field"><span>To</span><Input type="date" value={customTo} onChange={(event) => { setCustomTo(event.target.value); setPage(1); }} /></label></div>}
    </section>

    <section className="grid revenue-stats-grid">
      <RevenueMetric title="Net revenue" value={formatCurrency(netRevenue)} caption={`${dateSummary} · cancelled deals excluded`} icon={<CircleDollarSign size={16} />} accent="green" />
      <RevenueMetric title="Collected" value={formatCurrency(paidRevenue)} caption="Paid revenue" icon={<Wallet size={16} />} accent="blue" />
      <RevenueMetric title="Booked" value={formatCurrency(bookedRevenue)} caption="Awaiting payment" icon={<Clock3 size={16} />} accent="amber" />
      <RevenueMetric title="Discounts given" value={formatCurrency(discountsGiven)} caption={`${formatCurrency(grossRevenue)} before discounts`} icon={<BadgePercent size={16} />} accent="purple" />
      <RevenueMetric title="Deals" value={String(activeEntries.length)} caption={`${filteredEntries.filter((entry) => entry.status === "cancelled").length} cancelled`} icon={<CreditCard size={16} />} accent="green" />
      <RevenueMetric title="Average deal" value={formatCurrency(averageDeal)} caption="Net revenue per active deal" icon={<ArrowUpRight size={16} />} accent="blue" />
    </section>

    <section className="grid revenue-charts-grid">
      <div className="panel revenue-chart-panel revenue-chart-wide"><div className="panel-head"><div><h2>Revenue over time</h2><p>{dateSummary} · Booked and paid revenue</p></div><span className="chart-unit">{workspace.currency}</span></div><div className="panel-body"><RevenueTrendChart points={points} /></div></div>
      <div className="panel revenue-chart-panel"><div className="panel-head"><div><h2>Revenue by product</h2><p>Net amount and deal count</p></div><Package size={15} color="#64748B" /></div><div className="panel-body"><RevenueProductChart rows={productChartRows} /></div></div>
      {isAdmin && <div className="panel revenue-chart-panel"><div className="panel-head"><div><h2>Team performance</h2><p>{selectedUser === "all" ? "Compare sales owners" : `Performance for ${selectedUserName}`}</p></div><UsersRound size={15} color="#64748B" /></div><div className="panel-body"><TeamPerformanceChart rows={teamChartRows} /></div></div>}
      <div className="panel revenue-chart-panel"><div className="panel-head"><div><h2>Deal status</h2><p>Net amount by status</p></div><CheckCircle2 size={15} color="#64748B" /></div><div className="panel-body"><RevenueStatusChart entries={filteredEntries} /></div></div>
    </section>

    <section className="panel revenue-table-panel">
      <div className="panel-head"><div><h2>Revenue records</h2><p>{isAdmin ? selectedUserName : "Your deals"} · {filteredEntries.length} matching records</p></div><label className="revenue-page-size"><span>Rows</span><Select value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1); }}><option value={10}>10</option><option value={20}>20</option><option value={50}>50</option><option value={100}>100</option></Select></label></div>
      <div className="table-wrap"><table className="data-table revenue-table"><thead><tr><th>Deal date</th><th>Customer</th><th>Product</th>{isAdmin && <th>Sales owner</th>}<th>Billing</th><th>List price</th><th>Discount</th><th>Net revenue</th><th>Status</th></tr></thead><tbody>
        {visibleEntries.map((entry) => {
          const lead = leads.find((item) => item.id === entry.leadId);
          const owner = users.find((user) => user.id === entry.salesRepId);
          return <tr key={entry.id}>
            <td><b>{formatDate(entry.bookedAt, { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })}</b><small>{formatTime(entry.bookedAt)}</small></td>
            <td>{lead ? <Link className="revenue-customer-link" href={`/leads/${lead.id}`}>{lead.name}<small>{lead.company || "Lead profile"}</small></Link> : <span className="muted">No linked lead</span>}</td>
            <td><b>{entry.productName}</b><small>{entry.notes || "—"}</small></td>
            {isAdmin && <td><span className="owner-cell"><Avatar name={owner?.name ?? ""} color={owner?.color} size="sm" />{owner?.name ?? "Former team member"}</span></td>}
            <td><span className="billing-pill">{entry.billingCycle}</span></td>
            <td>{formatCurrency(entry.unitPrice)}</td><td>{entry.discountPercent}%</td><td><b className={entry.status === "cancelled" ? "muted" : "revenue-amount"}>{formatCurrency(entry.amount)}</b></td>
            <td><Select aria-label={`Update status for ${entry.productName}`} className={`revenue-status-select status-${entry.status}`} value={entry.status} disabled={updatingRevenueId === entry.id} onChange={(event) => void changeStatus(entry.id, event.target.value as RevenueStatus)}><option value="booked">Booked</option><option value="paid">Paid</option><option value="cancelled">Cancelled</option></Select></td>
          </tr>;
        })}
      </tbody></table>{filteredEntries.length === 0 && <EmptyState title="No revenue records" description="Try changing a filter or add a new deal to start tracking revenue." action={<Button variant="primary" icon={<Plus size={13} />} onClick={() => setShowRevenueForm(true)}>Add revenue</Button>} />}</div>
      {filteredEntries.length > 0 && <div className="revenue-pagination"><span>Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, filteredEntries.length)} of {filteredEntries.length}</span><div><Button size="sm" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</Button><span>Page {page} of {pageCount}</span><Button size="sm" disabled={page >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))}>Next</Button></div></div>}
    </section>

    <div className="revenue-footnote"><span><CircleDollarSign size={13} /> Revenue totals include booked and paid deals. Cancelled records stay visible for audit and are excluded from net revenue.</span><span>All dates shown in {workspace.timezone}</span></div>
    {showRevenueForm && <RevenueFormDialog onClose={() => setShowRevenueForm(false)} />}
    {showProductForm && <RevenueProductDialog product={editingProduct} onClose={() => { setShowProductForm(false); setEditingProduct(undefined); }} />}
    {showProductManager && <ProductManagerDialog products={revenueProducts} onClose={() => setShowProductManager(false)} onCreate={() => { setShowProductManager(false); setEditingProduct(undefined); setShowProductForm(true); }} onEdit={(product) => { setShowProductManager(false); setEditingProduct(product); setShowProductForm(true); }} onToggle={(product) => void toggleProductActive(product)} />}
  </>;
}

function RevenueMetric({ title, value, caption, icon, accent }: { title: string; value: string; caption: string; icon: React.ReactNode; accent: string }) {
  return <article className="revenue-metric-card"><div className="revenue-metric-top"><span>{title}</span><i className={`metric-accent-${accent}`}>{icon}</i></div><strong>{value}</strong><small>{caption}</small></article>;
}

function ProductManagerDialog({ products, onClose, onCreate, onEdit, onToggle }: { products: RevenueProduct[]; onClose: () => void; onCreate: () => void; onEdit: (product: RevenueProduct) => void; onToggle: (product: RevenueProduct) => void }) {
  return <Modal title="Manage products" description="Products are available to the whole team when active." onClose={onClose} wide>
    <div className="product-manager-actions"><Button variant="primary" size="sm" icon={<Plus size={13} />} onClick={onCreate}>Add product</Button></div>
    <div className="product-manager-list">{products.map((product) => <div className="product-manager-row" key={product.id}><div className="product-manager-copy"><b>{product.name}</b><small>{product.category || "No category"}{product.description ? ` · ${product.description}` : ""}</small><span>{product.monthlyPrice == null ? "No monthly price" : `${formatCurrency(product.monthlyPrice)} / month`}<i>·</i>{product.yearlyPrice == null ? "No yearly price" : `${formatCurrency(product.yearlyPrice)} / year`}</span></div><span className={`product-active-pill ${product.active ? "is-active" : ""}`}>{product.active ? "Active" : "Inactive"}</span><Button size="sm" onClick={() => onEdit(product)}>Edit</Button><Button size="sm" onClick={() => onToggle(product)}>{product.active ? "Deactivate" : "Activate"}</Button></div>)}{products.length === 0 && <EmptyState title="No products yet" description="Create a product before the team records revenue." action={<Button variant="primary" onClick={onCreate}>Add first product</Button>} />}</div>
  </Modal>;
}
