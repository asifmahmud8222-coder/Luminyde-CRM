"use client";

import { useMemo, useState } from "react";
import { ArrowRightLeft, Bug, Lightbulb, Plus, Search, Trash2 } from "lucide-react";
import { useManagement } from "@/components/management/management-provider";
import { AttachmentsEditor, BadgePill, CommentsThread, MgmtAvatar } from "@/components/management/shared";
import { Button, EmptyState, Input, Modal, Select, Textarea } from "@/components/ui";
import type {
  FeedbackSeverity,
  FeedbackStatus,
  FeedbackType,
  ManagementAttachment,
  ManagementFeedback,
} from "@/lib/management-types";

const ISSUE_TYPES: FeedbackType[] = ["Bug", "Customer Feedback", "Feature Request", "UX Issue", "Performance", "Data Issue"];
const SEVERITIES: FeedbackSeverity[] = ["Critical", "High", "Medium", "Low"];
const STATUSES: FeedbackStatus[] = ["New", "Triaged", "In Progress", "Waiting on Customer", "Resolved", "Closed"];
const SEV_COLORS: Record<FeedbackSeverity, string> = {
  Critical: "#B91C1C",
  High: "#D97706",
  Medium: "#2563EB",
  Low: "#64748B",
};

export function FeedbackView({
  onJumpTask,
  onJumpRoadmap,
}: {
  onJumpTask: (taskId: string) => void;
  onJumpRoadmap: () => void;
}) {
  const { state, can } = useManagement();
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [severityFilter, setSeverityFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showNew, setShowNew] = useState(false);

  const selected = selectedId ? state.feedback.find((f) => f.id === selectedId) ?? null : null;

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.feedback.filter((f) => {
      if (q && !`${f.title} ${f.description} ${f.customerName}`.toLowerCase().includes(q)) return false;
      if (typeFilter && f.issueType !== typeFilter) return false;
      if (severityFilter && f.severity !== severityFilter) return false;
      if (statusFilter && f.status !== statusFilter) return false;
      return true;
    });
  }, [query, severityFilter, state.feedback, statusFilter, typeFilter]);

  return (
    <div className="mgmt-feedback-wrap">
      <div className="toolbar">
        <div className="filter-row" style={{ flex: 1 }}>
          <div className="filter-search">
            <Search size={15} />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search bugs, gym/customer names, feedback…" />
          </div>
          <Select className="filter-select" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="">All issue types</option>
            {ISSUE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </Select>
          <Select className="filter-select" value={severityFilter} onChange={(e) => setSeverityFilter(e.target.value)}>
            <option value="">All severities</option>
            {SEVERITIES.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
          <Select className="filter-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All statuses</option>
            {STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
          </Select>
        </div>
        {can("submitIdeasAndFeedback") && (
          <Button variant="primary" size="sm" icon={<Plus size={14} />} onClick={() => setShowNew(true)}>Report bug / feedback</Button>
        )}
      </div>

      {list.length === 0 ? (
        <EmptyState
          title="No bugs or customer feedback match"
          description="Log product bugs, gym partner requests, and issue screenshots here and convert them straight into engineering tasks."
          action={can("submitIdeasAndFeedback") ? <Button variant="primary" onClick={() => setShowNew(true)}>Report issue</Button> : undefined}
        />
      ) : (
        <div className="panel mgmt-table-panel">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Issue / Feedback</th>
                  <th>Type</th>
                  <th>Severity</th>
                  <th>Customer / Gym</th>
                  <th>Project</th>
                  <th>Assigned</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {list.map((fb) => {
                  const assignee = state.users.find((u) => u.id === fb.assignedTo);
                  const project = state.projects.find((p) => p.id === fb.projectId);
                  return (
                    <tr key={fb.id}>
                      <td>
                        <button type="button" className="mgmt-link-btn" onClick={() => setSelectedId(fb.id)}>
                          <b><Bug size={13} style={{ verticalAlign: "-2px", marginRight: 5 }} />{fb.title}</b>
                        </button>
                        <small style={{ display: "block", color: "var(--muted-2)" }}>
                          {fb.attachments.length} files · {fb.comments.length} comments
                        </small>
                      </td>
                      <td>{fb.issueType}</td>
                      <td><BadgePill label={fb.severity} color={SEV_COLORS[fb.severity]} /></td>
                      <td>{fb.customerName || "Internal"}</td>
                      <td>{project?.name ?? "—"}</td>
                      <td>
                        <div className="mgmt-assignee-cell">
                          <MgmtAvatar user={assignee} size="sm" />
                          <span>{assignee?.name ?? "Unassigned"}</span>
                        </div>
                      </td>
                      <td><BadgePill label={fb.status} color={fb.status === "Resolved" || fb.status === "Closed" ? "#0F8E54" : "#2563EB"} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {(showNew || selected) && (
        <FeedbackDetailModal
          item={selected}
          onClose={() => {
            setShowNew(false);
            setSelectedId(null);
          }}
          onJumpTask={onJumpTask}
          onJumpRoadmap={onJumpRoadmap}
        />
      )}
    </div>
  );
}

function FeedbackDetailModal({
  item,
  onClose,
  onJumpTask,
  onJumpRoadmap,
}: {
  item: ManagementFeedback | null;
  onClose: () => void;
  onJumpTask: (taskId: string) => void;
  onJumpRoadmap: () => void;
}) {
  const { state, currentMember, runAction, can } = useManagement();
  const isNew = !item;
  const canEdit = isNew ? can("submitIdeasAndFeedback") : can("manageFeedback");
  const liveItem = item ? (state.feedback.find((f) => f.id === item.id) ?? item) : null;

  const [title, setTitle] = useState(liveItem?.title ?? "");
  const [description, setDescription] = useState(liveItem?.description ?? "");
  const [issueType, setIssueType] = useState<FeedbackType>(liveItem?.issueType ?? "Bug");
  const [severity, setSeverity] = useState<FeedbackSeverity>(liveItem?.severity ?? "High");
  const [projectId, setProjectId] = useState(liveItem?.projectId ?? "");
  const [customerName, setCustomerName] = useState(liveItem?.customerName ?? "");
  const [assignedTo, setAssignedTo] = useState(liveItem?.assignedTo ?? "");
  const [status, setStatus] = useState<FeedbackStatus>(liveItem?.status ?? "New");
  const [attachments, setAttachments] = useState<ManagementAttachment[]>(liveItem?.attachments ?? []);
  const [subTab, setSubTab] = useState<"details" | "comments">("details");
  const [busy, setBusy] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!canEdit) return;
    setBusy(true);
    try {
      await runAction(isNew ? "createFeedback" : "updateFeedback", {
        id: liveItem?.id,
        title,
        description,
        issueType,
        severity,
        projectId,
        customerName,
        assignedTo,
        status,
        attachments,
      });
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal wide title={isNew ? "Report bug or customer feedback" : liveItem?.title ?? "Issue details"} description="Track severity, gym/customer context, screenshots, and convert verified reports into tasks or ideas." onClose={onClose}>
      {!isNew && liveItem && (
        <div className="mgmt-modal-tabs">
          <button type="button" className={subTab === "details" ? "active" : ""} onClick={() => setSubTab("details")}>Report Details</button>
          <button type="button" className={subTab === "comments" ? "active" : ""} onClick={() => setSubTab("comments")}>Comments ({liveItem.comments.length})</button>
          <span style={{ flex: 1 }} />
          {liveItem.linkedTaskId && (
            <Button size="sm" onClick={() => { onClose(); onJumpTask(liveItem.linkedTaskId!); }}>Open linked task</Button>
          )}
          {liveItem.linkedIdeaId && (
            <Button size="sm" onClick={() => { onClose(); onJumpRoadmap(); }}>View in Ideas</Button>
          )}
          {can("manageFeedback") && (
            <>
              <Button size="sm" icon={<ArrowRightLeft size={13} />} onClick={() => void runAction("convertFeedback", { feedbackId: liveItem.id, target: "task" }).then(onClose)}>
                Convert to task
              </Button>
              <Button size="sm" icon={<Lightbulb size={13} />} onClick={() => void runAction("convertFeedback", { feedbackId: liveItem.id, target: "idea" }).then(onClose)}>
                Convert to idea
              </Button>
            </>
          )}
        </div>
      )}

      {subTab === "comments" && liveItem ? (
        <CommentsThread
          comments={liveItem.comments}
          users={state.users}
          readOnly={!can("commentAndDiscuss")}
          onSubmit={async (body) => {
            await runAction("addFeedbackComment", { feedbackId: liveItem.id, body });
          }}
        />
      ) : (
        <form className="form-grid" onSubmit={(e) => void save(e)}>
          <label className="form-field form-field-full">
            <span>Issue / feedback title <b>*</b></span>
            <Input required disabled={!canEdit} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Clear summary of the bug or customer request" />
          </label>
          <label className="form-field">
            <span>Issue type</span>
            <Select disabled={!canEdit} value={issueType} onChange={(e) => setIssueType(e.target.value as FeedbackType)}>
              {ISSUE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
          </label>
          <label className="form-field">
            <span>Severity level</span>
            <Select disabled={!canEdit} value={severity} onChange={(e) => setSeverity(e.target.value as FeedbackSeverity)}>
              {SEVERITIES.map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
          </label>
          <label className="form-field">
            <span>Customer or gym name (if applicable)</span>
            <Input disabled={!canEdit} value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="e.g. IronPulse Fitness" />
          </label>
          <label className="form-field">
            <span>Related project</span>
            <Select disabled={!canEdit} value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">General / Unlinked</option>
              {state.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </label>
          <label className="form-field">
            <span>Assigned owner</span>
            <Select disabled={!canEdit} value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)}>
              <option value="">Unassigned</option>
              {state.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </Select>
          </label>
          <label className="form-field">
            <span>Current status</span>
            <Select disabled={!can("manageFeedback") && !isNew} value={status} onChange={(e) => setStatus(e.target.value as FeedbackStatus)}>
              {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
          </label>
          <label className="form-field form-field-full">
            <span>Detailed description & reproduction steps</span>
            <Textarea disabled={!canEdit} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <div className="form-field form-field-full">
            <span>Screenshots, videos, or attachments</span>
            <AttachmentsEditor attachments={attachments} actorId={currentMember.id} readOnly={!canEdit} onChange={setAttachments} />
          </div>
          <div className="modal-actions form-field-full">
            {!isNew && liveItem && can("manageFeedback") && (
              <Button type="button" variant="danger" disabled={busy} icon={<Trash2 size={13} />} onClick={() => void runAction("deleteFeedback", { id: liveItem.id }).then(onClose)}>
                Delete
              </Button>
            )}
            <span style={{ flex: 1 }} />
            <Button type="button" onClick={onClose}>Close</Button>
            {canEdit && (
              <Button type="submit" variant="primary" disabled={busy || !title.trim()}>
                {busy ? "Saving…" : isNew ? "Submit report" : "Save changes"}
              </Button>
            )}
          </div>
        </form>
      )}
    </Modal>
  );
}
