"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, CalendarClock, Check, Clock3, Edit3, Globe2, Mail, Phone, Plus, QrCode, RotateCcw, Trash2, UserRound } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useCRM } from "@/components/crm-provider";
import { CommentComposer } from "@/components/comment-composer";
import { getOperationErrorMessage } from "@/lib/error-message";
import { LeadFormDialog } from "@/components/lead-form-dialog";
import { TaskFormDialog } from "@/components/task-form-dialog";
import { Avatar, Button, EmptyState, Modal, Select } from "@/components/ui";
import { buildMentionHighlightPattern, formatDate, formatRelativeDay, formatTime, initials, stageClass, taskIsOverdue, userName, websiteHref } from "@/lib/format";
import { LEAD_STAGES } from "@/lib/seed";
import type { LeadStage } from "@/lib/types";

const LEADS_RETURN_STORAGE_KEY = "luminyde-crm:leads-return";

export default function LeadDetailPage() {
  const params = useParams<{ id: string }>(); const router = useRouter();
  const { users, leads, tasks, comments, stageHistory, currentUser, updateLead, updateTask, addComment, deleteLeads } = useCRM();
  const [showEdit, setShowEdit] = useState(false); const [showTask, setShowTask] = useState(false);
  const [showPhoneQr, setShowPhoneQr] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false); const [deleteBusy, setDeleteBusy] = useState(false); const [deleteError, setDeleteError] = useState("");
  const [backHref, setBackHref] = useState("/leads");

  useEffect(() => {
    try {
      const stored = window.sessionStorage.getItem(LEADS_RETURN_STORAGE_KEY);
      if (stored && stored.startsWith("/leads")) {
        setBackHref(stored);
        return;
      }
      if (document.referrer) {
        const ref = new URL(document.referrer);
        if (ref.origin === window.location.origin && ref.pathname === "/leads") {
          setBackHref(`${ref.pathname}${ref.search}`);
        }
      }
    } catch {
      // Fallback cleanly to /leads.
    }
  }, []);

  const lead = leads.find((item) => item.id === params.id);
  const leadTasks = useMemo(() => tasks.filter((task) => task.leadId === params.id).sort((a, b) => a.dueAt.localeCompare(b.dueAt)), [tasks, params.id]);
  const leadComments = useMemo(() => comments.filter((item) => item.leadId === params.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [comments, params.id]);
  const history = useMemo(() => stageHistory.filter((item) => item.leadId === params.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [stageHistory, params.id]);
  const mentionPattern = useMemo(() => buildMentionHighlightPattern(users), [users]);
  if (!lead) return <><Link href={backHref} className="back-link"><ArrowLeft size={14} />Back to leads</Link><div className="panel"><EmptyState title="Lead not found" description="This customer may have been removed or is not available in this workspace." action={<Button onClick={() => router.push(backHref)}>View all leads</Button>} /></div></>;
  const owner = users.find((user) => user.id === lead.ownerId);
  const phoneDialUri = `tel:${lead.phone.replace(/[^\d+*#,;]/g, "")}`;
  const canEditLead = currentUser.role === "admin" || lead.ownerId === currentUser.id;
  async function changeStage(value: string) { await updateLead(lead!.id, { stage: value as LeadStage }); }
  async function confirmDeleteLead() {
    if (currentUser.role !== "admin") return;
    setDeleteBusy(true); setDeleteError("");
    try { await deleteLeads([lead!.id]); router.replace(backHref); }
    catch (cause) { setDeleteError(getOperationErrorMessage(cause, "Could not delete this lead.")); }
    finally { setDeleteBusy(false); }
  }

  return <>
    <Link href={backHref} className="back-link"><ArrowLeft size={14} />All leads</Link>
    <div className="profile-top"><div className="profile-avatar">{initials(lead.name)}</div><div className="profile-info"><div className="eyebrow">Customer profile</div><h1>{lead.name}</h1><div className="profile-subtitle">{lead.company || "Not provided"}<span>·</span>{lead.source || "Not provided"}<span>·</span><span className={`stage-pill ${stageClass[lead.stage]}`}><i className="stage-dot" />{lead.stage}</span></div></div><div className="profile-actions">{canEditLead && <Button icon={<Edit3 size={14} />} onClick={() => setShowEdit(true)}>Edit lead</Button>}{currentUser.role === "admin" && <Button variant="danger" icon={<Trash2 size={14} />} onClick={() => { setDeleteError(""); setShowDeleteConfirm(true); }}>Delete lead</Button>}<Button variant="primary" icon={<Plus size={14} />} onClick={() => setShowTask(true)}>Add follow-up</Button></div></div>
    <section className="grid detail-grid">
      <div className="grid" style={{ gap: 13 }}>
        <div className="panel"><div className="panel-head"><div><h2>Customer details</h2><p>Contact information and account context</p></div></div><div className="detail-section"><div className="detail-meta"><div><label>Email address</label><span>{lead.email ? <a href={`mailto:${lead.email}`}><Mail size={12} style={{ verticalAlign: "-2px", marginRight: 5 }} />{lead.email}</a> : "Not provided"}</span></div><div><label>Phone number</label><span>{lead.phone ? <button type="button" className="phone-qr-trigger" onClick={() => setShowPhoneQr(true)} aria-label={`Show a scannable dialer code for ${lead.phone}`} aria-haspopup="dialog"><Phone size={12} /><span>{lead.phone}</span><QrCode size={13} aria-hidden="true" /></button> : "Not provided"}</span></div><div><label>Company</label><span>{lead.company || "Not provided"}</span></div><div><label>Website</label><span>{lead.website ? (websiteHref(lead.website) ? <a className="website-link" href={websiteHref(lead.website)} target="_blank" rel="noopener noreferrer"><Globe2 size={12} style={{ verticalAlign: "-2px", marginRight: 5 }} />{lead.website}</a> : lead.website) : "Not provided"}</span></div><div><label>Lead source</label><span>{lead.source || "Not provided"}</span></div><div><label>Created</label><span>{formatDate(lead.createdAt)}</span></div><div><label>Last updated</label><span>{formatDate(lead.updatedAt)}</span></div></div></div><div className="detail-section"><h3>About this customer</h3><p>{lead.description || "No description added yet. Add context about the customer and their needs."}</p></div></div>

        <div className="panel"><div className="panel-head"><div><h2>Follow-up tasks</h2><p>{leadTasks.filter((task) => task.status === "Pending").length} pending · {leadTasks.length} total</p></div><Button size="sm" icon={<Plus size={13} />} onClick={() => setShowTask(true)}>Add task</Button></div><div className="panel-body"><div className="task-list">{leadTasks.map((task) => { const assignee = users.find((user) => user.id === task.assignedTo); return <div className="task-row" key={task.id}><button className={`task-check ${task.status === "Completed" ? "done" : ""}`} disabled={task.status !== "Pending"} onClick={() => void updateTask(task.id, { status: "Completed" })} aria-label={`Complete ${task.title}`}>{task.status === "Completed" ? <Check size={11} /> : null}</button><div className="task-copy"><div className="task-title">{task.title}</div><div className="task-meta">{task.description || "No description"}<span>·</span><span className="owner-cell"><Avatar name={assignee?.name ?? ""} color={assignee?.color} size="sm" />{assignee?.name ?? "Unassigned"}</span></div></div><span className={`task-date ${task.status === "Pending" && taskIsOverdue(task) ? "overdue" : ""}`}>{task.status === "Completed" ? "Completed" : task.status === "Cancelled" ? "Cancelled" : `${formatRelativeDay(task.dueAt)} · ${formatTime(task.dueAt)}`}</span></div>; })}{leadTasks.length === 0 && <div className="empty-mini">No follow-ups yet. Add a task to give this lead a clear next step.</div>}</div></div></div>

        <div className="panel comment-panel"><div className="panel-head"><div><h2>Comments and mentions</h2><p>Keep the team aligned on this customer</p></div><span className="muted-count">{leadComments.length}</span></div><div className="detail-section"><CommentComposer users={users} currentUser={currentUser} leadAssigned={Boolean(lead.ownerId)} onSubmit={(content) => addComment(lead.id, content)} /></div><div className="detail-section comment-list">{leadComments.map((comment) => { const author = users.find((user) => user.id === comment.userId); const chunks = mentionPattern ? comment.content.split(mentionPattern) : [comment.content]; return <div className="comment-item" key={comment.id}><Avatar name={author?.name ?? ""} color={author?.color} size="sm" /><div className="comment-main"><div className="comment-head"><b>{author?.name ?? "Team member"}</b><time>{formatRelativeDay(comment.createdAt)} · {formatTime(comment.createdAt)}</time></div><div className="comment-content">{chunks.map((chunk, i) => i % 2 === 1 && chunk.startsWith("@") ? <span className="mention-text" key={i}>{chunk}</span> : chunk)}</div></div></div>; })}{leadComments.length === 0 && <div className="empty-mini">No comments yet. Add the first update for your team.</div>}</div></div>
      </div>
      <aside className="grid" style={{ gap: 13, alignContent: "start" }}>
        <div className="panel"><div className="panel-head"><h2>Lead status</h2></div><div className="detail-section"><label className="form-field"><span>Stage</span><Select disabled={!canEditLead} className={`select-inline ${stageClass[lead.stage]}`} value={lead.stage} onChange={(e) => void changeStage(e.target.value)}>{LEAD_STAGES.map((item) => <option key={item}>{item}</option>)}</Select></label><div className="detail-side-owner"><label>Assigned to</label><div className="owner-control"><Avatar name={owner?.name ?? ""} color={owner?.color} />{currentUser.role === "admin" ? <Select className="select-inline" value={lead.ownerId} onChange={(e) => void updateLead(lead.id, { ownerId: e.target.value })}><option value="">Unassigned</option>{users.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}</Select> : <span className="owner-readonly">{owner?.name ?? "Unassigned"}</span>}</div></div></div><div className="detail-section status-foot"><span>Created {formatRelativeDay(lead.createdAt).toLowerCase()}</span><span>Updated {formatRelativeDay(lead.updatedAt).toLowerCase()}</span></div></div>
        <div className="panel"><div className="panel-head"><div><h2>Stage history</h2><p>Recent changes to this lead</p></div><RotateCcw size={14} color="#64748B" /></div><div className="detail-section"><div className="timeline">{history.map((item) => <div className="timeline-item" key={item.id}><span className="timeline-dot"><Check size={9} /></span><div className="timeline-copy"><b>{userName(users, item.changedBy)}</b> moved lead to <span className={`stage-pill ${stageClass[item.to]}`}><i className="stage-dot" />{item.to}</span><small>{formatDate(item.createdAt)} · {formatTime(item.createdAt)}</small></div></div>)}{history.length === 0 && <div className="empty-mini">Stage updates will be recorded here.</div>}</div></div></div>
        <div className="panel"><div className="panel-head"><h2>Account owner</h2><UserRound size={15} color="#64748B" /></div><div className="detail-section owner-profile"><Avatar name={owner?.name ?? ""} color={owner?.color} size="lg" /><div><b>{owner?.name ?? "Unassigned"}</b><small>{owner?.role === "admin" ? "Administrator" : "Team member"}</small></div></div></div>
        {leadTasks.some((task) => task.status === "Pending") && <div className="next-step-card"><CalendarClock size={17} /><div><b>Next follow-up</b><p>{leadTasks.filter((task) => task.status === "Pending").sort((a,b) => a.dueAt.localeCompare(b.dueAt))[0]?.title}</p></div><Clock3 size={14} /></div>}
      </aside>
    </section>
    {showEdit && <LeadFormDialog lead={lead} onClose={() => setShowEdit(false)} />}
    {showTask && <TaskFormDialog lead={lead} onClose={() => setShowTask(false)} />}
    {showPhoneQr && <Modal title="Scan to dial" description="Scan this code with your phone camera to open the number in your dialer." onClose={() => setShowPhoneQr(false)}><div className="phone-qr-content"><div className="phone-qr-image" role="img" aria-label={`QR code for dialing ${lead.phone}`}><QRCodeSVG value={phoneDialUri} size={220} level="M" includeMargin /></div><strong>{lead.phone}</strong><a className="button button-primary button-md phone-qr-call" href={phoneDialUri}><Phone size={14} />Call on this device</a></div></Modal>}
    {showDeleteConfirm && <Modal title="Delete this lead?" description={`Delete ${lead.name} and remove its related tasks, comments, and stage history?`} onClose={() => { if (!deleteBusy) setShowDeleteConfirm(false); }}><div className="form-grid one-column"><p className="delete-warning">This action cannot be undone.</p>{deleteError && <div className="form-error">{deleteError}</div>}<div className="modal-actions"><Button type="button" disabled={deleteBusy} onClick={() => setShowDeleteConfirm(false)}>Cancel</Button><Button type="button" variant="danger" disabled={deleteBusy} icon={<Trash2 size={14} />} onClick={() => void confirmDeleteLead()}>{deleteBusy ? "Deleting…" : "Delete lead"}</Button></div></div></Modal>}
  </>;
}
