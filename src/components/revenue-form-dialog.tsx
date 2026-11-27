"use client";

import { useState } from "react";
import { useCRM } from "@/components/crm-provider";
import { Button, Input, Modal, Select, Textarea } from "@/components/ui";
import { currencySymbol, formatCurrency } from "@/lib/format";
import type { RevenueBillingCycle, RevenueStatus } from "@/lib/types";

function istDateAndTime() {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "00";
  return { date: `${part("year")}-${part("month")}-${part("day")}`, time: `${part("hour")}:${part("minute")}` };
}

export function RevenueFormDialog({ onClose }: { onClose: () => void }) {
  const { users, leads, revenueProducts, currentUser, workspace, addRevenue } = useCRM();
  const symbol = currencySymbol(workspace.currency);
  const availableProducts = revenueProducts.filter((product) => product.active);
  const initialDateTime = istDateAndTime();
  const [productId, setProductId] = useState(availableProducts[0]?.id ?? "");
  const [billingCycle, setBillingCycle] = useState<RevenueBillingCycle>("monthly");
  const [customPrice, setCustomPrice] = useState("");
  const [discountPercent, setDiscountPercent] = useState("0");
  const [leadId, setLeadId] = useState("");
  const [salesRepId, setSalesRepId] = useState(currentUser.id);
  const [status, setStatus] = useState<RevenueStatus>("booked");
  const [date, setDate] = useState(initialDateTime.date);
  const [time, setTime] = useState(initialDateTime.time);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const product = availableProducts.find((item) => item.id === productId);
  const configuredPrice = product ? (billingCycle === "monthly" ? product.monthlyPrice : product.yearlyPrice) : null;
  const unitPrice = configuredPrice ?? Number(customPrice || 0);
  const discount = Number(discountPercent || 0);
  const finalAmount = Math.round(unitPrice * (1 - discount / 100) * 100) / 100;

  function chooseProduct(nextProductId: string) {
    setProductId(nextProductId);
    setCustomPrice("");
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!product) { setError("Ask an administrator to create an active product first."); return; }
    if (!Number.isFinite(unitPrice) || unitPrice < 0 || !Number.isFinite(discount) || discount < 0 || discount > 100) {
      setError("Enter a valid price and a discount between 0% and 100%."); return;
    }
    setBusy(true);
    setError("");
    const [year, month, day] = date.split("-").map(Number);
    const [hour, minute] = time.split(":").map(Number);
    const bookedAt = new Date(Date.UTC(year, month - 1, day, hour, minute) - 330 * 60_000).toISOString();
    try {
      await addRevenue({ productId, leadId, salesRepId, billingCycle, unitPrice, discountPercent: discount, status, bookedAt, notes: notes.trim() });
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save this revenue record.");
    } finally {
      setBusy(false);
    }
  }

  return <Modal title="Add revenue" description="Select a product, apply any discount and record the deal." onClose={onClose} wide>
    <form className="form-grid" onSubmit={submit}>
      <label className="form-field"><span>Product <b>*</b></span><Select required value={productId} onChange={(event) => chooseProduct(event.target.value)}><option value="" disabled>Select a product</option>{availableProducts.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></label>
      <label className="form-field"><span>Billing cycle <b>*</b></span><Select value={billingCycle} onChange={(event) => { setBillingCycle(event.target.value as RevenueBillingCycle); setCustomPrice(""); }}><option value="monthly">Monthly</option><option value="yearly">Yearly</option></Select></label>
      <label className="form-field"><span>{billingCycle === "monthly" ? "Monthly price" : "Yearly price"} ({symbol})</span><Input type="number" min="0" step="0.01" required value={configuredPrice == null ? customPrice : String(configuredPrice)} readOnly={configuredPrice != null} onChange={(event) => setCustomPrice(event.target.value)} placeholder={configuredPrice == null ? "Enter deal price" : undefined} />{configuredPrice == null && <small className="field-hint">No preset {billingCycle} price; enter the agreed price.</small>}</label>
      <label className="form-field"><span>Discount (%)</span><Input type="number" min="0" max="100" step="0.01" value={discountPercent} onChange={(event) => setDiscountPercent(event.target.value)} /></label>
      <div className="revenue-total-preview"><span>Final revenue</span><strong>{formatCurrency(finalAmount)}</strong><small>{product?.name ?? "Select a product"} · {billingCycle}</small></div>
      <label className="form-field"><span>Customer / lead</span><Select value={leadId} onChange={(event) => setLeadId(event.target.value)}><option value="">No linked lead</option>{leads.map((lead) => <option key={lead.id} value={lead.id}>{lead.name}{lead.company ? ` · ${lead.company}` : ""}</option>)}</Select></label>
      {currentUser.role === "admin" ? <label className="form-field"><span>Sales owner</span><Select value={salesRepId} onChange={(event) => setSalesRepId(event.target.value)}>{users.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}</Select></label> : <div className="form-field"><span>Sales owner</span><div className="readonly-field">{currentUser.name}</div></div>}
      <label className="form-field"><span>Revenue status</span><Select value={status} onChange={(event) => setStatus(event.target.value as RevenueStatus)}><option value="booked">Booked</option><option value="paid">Paid</option><option value="cancelled">Cancelled</option></Select></label>
      <label className="form-field"><span>Deal date</span><Input type="date" required value={date} onChange={(event) => setDate(event.target.value)} /></label>
      <label className="form-field"><span>Deal time (Asia/Kolkata)</span><Input type="time" required value={time} onChange={(event) => setTime(event.target.value)} /></label>
      <label className="form-field form-field-full"><span>Notes</span><Textarea rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Payment terms, contract reference, or deal context" /></label>
      {availableProducts.length === 0 && <p className="form-field-full revenue-no-products">No active products are available. Ask an administrator to add a product before recording revenue.</p>}
      {error && <div className="form-error form-field-full" role="alert">{error}</div>}
      <div className="modal-actions form-field-full"><Button type="button" disabled={busy} onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy || availableProducts.length === 0}>{busy ? "Saving…" : "Add to revenue"}</Button></div>
    </form>
  </Modal>;
}
