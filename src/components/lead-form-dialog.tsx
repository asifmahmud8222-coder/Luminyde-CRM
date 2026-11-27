"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useCRM } from "@/components/crm-provider";
import { Button, Input, Modal, Select, Textarea } from "@/components/ui";
import { LEAD_SOURCES, LEAD_STAGES } from "@/lib/seed";
import type { Lead, LeadInput } from "@/lib/types";

const emptyLead: LeadInput = { name: "", email: "", phone: "", company: "", website: "", source: "Website", stage: "Created", ownerId: "", description: "" };

export function LeadFormDialog({ onClose, lead }: { onClose: () => void; lead?: Lead }) {
  const { users, currentUser, workspace, addLead, updateLead } = useCRM();
  const router = useRouter();
  const [form, setForm] = useState<LeadInput>(
    lead
      ? { name: lead.name, email: lead.email, phone: lead.phone, company: lead.company, website: lead.website, source: lead.source, stage: lead.stage, ownerId: lead.ownerId, description: lead.description }
      : { ...emptyLead, source: workspace.defaultLeadSource || "Website", stage: workspace.defaultLeadStage, ownerId: currentUser.role === "admin" ? "" : currentUser.id },
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const change = (key: keyof LeadInput, value: string) => setForm((state) => ({ ...state, [key]: value }));
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError("");
    try {
      if (lead) { await updateLead(lead.id, form); }
      else { const created = await addLead(form); onClose(); router.push(`/leads/${created.id}`); return; }
      onClose();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save this lead."); }
    finally { setSaving(false); }
  }
  return <Modal title={lead ? "Edit lead" : "Add a lead"} description="Keep the customer details and ownership up to date." onClose={onClose} wide>
    <form className="form-grid" onSubmit={submit}>
      <label className="form-field"><span>Customer name <b>*</b></span><Input required autoFocus value={form.name} onChange={(e) => change("name", e.target.value)} placeholder="e.g. Rahul Sharma" /></label>
      <label className="form-field"><span>Company</span><Input value={form.company} onChange={(e) => change("company", e.target.value)} placeholder="Company or organisation" /></label>
      <label className="form-field"><span>Website or link</span><Input value={form.website} onChange={(e) => change("website", e.target.value)} placeholder="https://example.com" /></label>
      <label className="form-field"><span>Email address</span><Input type="email" value={form.email} onChange={(e) => change("email", e.target.value)} placeholder="name@company.com" /></label>
      <label className="form-field"><span>Phone number</span><Input value={form.phone} onChange={(e) => change("phone", e.target.value)} placeholder="+91" /></label>
      <label className="form-field"><span>Lead source</span><Select value={form.source} onChange={(e) => change("source", e.target.value)}>{LEAD_SOURCES.map((source) => <option key={source}>{source}</option>)}{!LEAD_SOURCES.includes(form.source as typeof LEAD_SOURCES[number]) && form.source && <option value={form.source}>{form.source}</option>}</Select></label>
      <label className="form-field"><span>Lead stage</span><Select value={form.stage} onChange={(e) => change("stage", e.target.value)}>{LEAD_STAGES.map((stage) => <option key={stage}>{stage}</option>)}</Select></label>
      {currentUser.role === "admin" && <label className="form-field"><span>Assigned to</span><Select value={form.ownerId} onChange={(e) => change("ownerId", e.target.value)}><option value="">Unassigned</option>{users.map((user) => <option value={user.id} key={user.id}>{user.name}</option>)}</Select></label>}
      {currentUser.role !== "admin" && <div className="form-field"><span>Assigned to</span><div className="readonly-field">{lead ? users.find((user) => user.id === lead.ownerId)?.name ?? "Unassigned" : currentUser.name}</div></div>}
      <label className="form-field form-field-full"><span>Description and notes</span><Textarea rows={3} value={form.description} onChange={(e) => change("description", e.target.value)} placeholder="Context, needs, and next steps" /></label>
      {error && <div className="form-error form-field-full">{error}</div>}
      <div className="modal-actions form-field-full"><Button type="button" onClick={onClose}>Cancel</Button><Button variant="primary" disabled={saving}>{saving ? "Saving…" : lead ? "Save changes" : "Create lead"}</Button></div>
    </form>
  </Modal>;
}
