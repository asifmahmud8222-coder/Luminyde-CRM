"use client";

import { useEffect, useMemo, useState } from "react";
import { useCRM } from "@/components/crm-provider";
import { Button, Input, Modal, Select, Textarea } from "@/components/ui";
import type { Lead, LeadTask } from "@/lib/types";

function defaultLocalDateTime() {
  const date = new Date(Date.now() + 60 * 60 * 1000);
  date.setMinutes(Math.ceil(date.getMinutes() / 15) * 15, 0, 0);
  return toAsiaDateTime(date);
}

function toLocalDateTime(value: string) {
  return toAsiaDateTime(new Date(value));
}

function toAsiaDateTime(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

function fromAsiaDateTime(value: string) {
  return new Date(`${value}:00+05:30`).toISOString();
}

export function TaskFormDialog({ onClose, lead, task }: { onClose: () => void; lead?: Lead; task?: LeadTask }) {
  const { users, currentUser, addTask, updateTask, leads } = useCRM();
  const [leadId, setLeadId] = useState(task?.leadId ?? lead?.id ?? leads[0]?.id ?? "");
  const [title, setTitle] = useState(task?.title ?? ""); const [description, setDescription] = useState(task?.description ?? "");
  const [assignedTo, setAssignedTo] = useState(task?.assignedTo ?? currentUser.id); const [dueAt, setDueAt] = useState(task ? toLocalDateTime(task.dueAt) : defaultLocalDateTime());
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const selectedLead = useMemo(() => leads.find((item) => item.id === leadId), [leads, leadId]);
  const eligibleUsers = useMemo(() => selectedLead && !selectedLead.ownerId ? users.filter((user) => user.role === "admin") : users, [selectedLead, users]);
  useEffect(() => {
    if (eligibleUsers.length && !eligibleUsers.some((user) => user.id === assignedTo)) setAssignedTo(eligibleUsers[0].id);
  }, [eligibleUsers, assignedTo]);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!leadId) { setError("Add a lead before scheduling a follow-up."); return; }
    setBusy(true); setError("");
    try {
      const values = { leadId, title, description, assignedTo, dueAt: fromAsiaDateTime(dueAt) };
      if (task) await updateTask(task.id, values);
      else await addTask({ ...values, status: "Pending" });
      onClose();
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save the task."); }
    finally { setBusy(false); }
  }
  return <Modal title={task ? "Edit follow-up" : "Schedule a follow-up"} description={task ? "Update the owner, timing or task details." : "Create a clear next step and assign an owner."} onClose={onClose}>
    <form className="form-grid one-column" onSubmit={submit}>
      <label className="form-field"><span>Task title <b>*</b></span><Input required autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Call customer" /></label>
      {!lead && <label className="form-field"><span>Customer <b>*</b></span><Select required value={leadId} onChange={(e) => setLeadId(e.target.value)}>{leads.map((item) => <option value={item.id} key={item.id}>{item.name}{item.company ? ` · ${item.company}` : ""}</option>)}</Select></label>}
      {lead && <div className="selected-customer"><span className="customer-avatar">{lead.name.slice(0,1).toUpperCase()}</span><span><b>{lead.name}</b><small>{lead.company}</small></span></div>}
      <label className="form-field"><span>Task description</span><Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Add context for the person doing the follow-up" /></label>
      <label className="form-field"><span>Assigned to</span><Select value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)}>{eligibleUsers.map((user) => <option value={user.id} key={user.id}>{user.name}</option>)}</Select></label>
      <label className="form-field"><span>Follow-up date and time (Asia/Kolkata) <b>*</b></span><Input required type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} /></label>
      {error && <div className="form-error">{error}</div>}
      <div className="reminder-note">{selectedLead && !selectedLead.ownerId ? "Unassigned leads can only have follow-up tasks assigned to administrators. " : ""}A Slack reminder will be sent to {eligibleUsers.find((user) => user.id === assignedTo)?.name ?? "the assignee"} at the scheduled time when Slack is connected.</div>
      <div className="modal-actions"><Button type="button" onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy}>{busy ? "Saving…" : task ? "Save task" : "Schedule task"}</Button></div>
    </form>
  </Modal>;
}
