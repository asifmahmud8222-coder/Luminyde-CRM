"use client";

import { useState } from "react";
import { useCRM } from "@/components/crm-provider";
import { Button, Input, Modal, Textarea } from "@/components/ui";
import { currencySymbol } from "@/lib/format";
import type { RevenueProduct } from "@/lib/types";

export function RevenueProductDialog({ product, onClose }: { product?: RevenueProduct; onClose: () => void }) {
  const { workspace, addRevenueProduct, updateRevenueProduct } = useCRM();
  const symbol = currencySymbol(workspace.currency);
  const [name, setName] = useState(product?.name ?? "");
  const [category, setCategory] = useState(product?.category ?? "");
  const [description, setDescription] = useState(product?.description ?? "");
  const [monthlyPrice, setMonthlyPrice] = useState(product?.monthlyPrice == null ? "" : String(product.monthlyPrice));
  const [yearlyPrice, setYearlyPrice] = useState(product?.yearlyPrice == null ? "" : String(product.yearlyPrice));
  const [active, setActive] = useState(product?.active ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const input = {
      name: name.trim(), category: category.trim(), description: description.trim(), active,
      monthlyPrice: monthlyPrice.trim() ? Number(monthlyPrice) : null,
      yearlyPrice: yearlyPrice.trim() ? Number(yearlyPrice) : null,
    };
    try {
      if (product) await updateRevenueProduct(product.id, input);
      else await addRevenueProduct(input);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save this product.");
    } finally {
      setBusy(false);
    }
  }

  return <Modal title={product ? "Edit product" : "Add a product"} description="Product name is required. Prices, category and description are optional." onClose={onClose} wide>
    <form className="form-grid" onSubmit={submit}>
      <label className="form-field"><span>Product name <b>*</b></span><Input required autoFocus maxLength={180} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Luminyde Growth" /></label>
      <label className="form-field"><span>Category</span><Input value={category} onChange={(event) => setCategory(event.target.value)} placeholder="Subscription, service, add-on…" /></label>
      <label className="form-field"><span>Monthly price ({symbol})</span><Input type="number" min="0" step="0.01" value={monthlyPrice} onChange={(event) => setMonthlyPrice(event.target.value)} placeholder="Optional" /></label>
      <label className="form-field"><span>Yearly price ({symbol})</span><Input type="number" min="0" step="0.01" value={yearlyPrice} onChange={(event) => setYearlyPrice(event.target.value)} placeholder="Optional" /></label>
      <label className="form-field form-field-full"><span>Description</span><Textarea rows={3} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What is included in this product?" /></label>
      <label className="checkbox-row form-field-full"><input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />Available to the team</label>
      {error && <div className="form-error form-field-full" role="alert">{error}</div>}
      <div className="modal-actions form-field-full"><Button type="button" disabled={busy} onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy}>{busy ? "Saving…" : product ? "Save product" : "Create product"}</Button></div>
    </form>
  </Modal>;
}
