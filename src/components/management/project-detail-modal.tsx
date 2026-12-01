"use client";

import { useState } from "react";
import { Flag, FolderKanban, Plus, Trash2 } from "lucide-react";
import { useManagement } from "@/components/management/management-provider";
import { ActivityHistoryList, AttachmentsEditor, BadgePill, CommentsThread, CustomFieldsEditor } from "@/components/management/shared";
import { Button, Input, Modal, Select, Textarea } from "@/components/ui";
import { formatDate } from "@/lib/format";
import type { CustomFieldValue, ManagementAttachment, ManagementProject, ProjectMilestone } from "@/lib/management-types";
import { getProjectProgress, priorityColor, statusColor } from "@/lib/management-utils";

export function ProjectDetailModal({
  project,
  onClose,
  onOpenTask,
  onNewProjectTask,
}: {
  project?: ManagementProject | null;
  onClose: () => void;
  onOpenTask: (taskId: string) => void;
  onNewProjectTask: (projectId: string) => void;
}) {
  const { state, currentMember, runAction, can } = useManagement();
  const cfg = state.config;
  const isNew = !project;
  const canEdit = can("manageProjects");

  const currentProject = project ? (state.projects.find((p) => p.id === project.id) ?? project) : null;
  const [name, setName] = useState(currentProject?.name ?? "");
  const [description, setDescription] = useState(currentProject?.description ?? "");
  const [ownerId, setOwnerId] = useState(currentProject?.ownerId ?? currentMember.id);
  const [memberIds, setMemberIds] = useState<string[]>(currentProject?.memberIds ?? [currentMember.id]);
  const [status, setStatus] = useState(currentProject?.status ?? "Active");
  const [startDate, setStartDate] = useState(currentProject?.startDate ?? new Date().toISOString().slice(0, 10));
  const [targetDate, setTargetDate] = useState(currentProject?.targetDate ?? "");
  const [milestones, setMilestones] = useState<ProjectMilestone[]>(currentProject?.milestones ?? []);
  const [attachments, setAttachments] = useState<ManagementAttachment[]>(currentProject?.attachments ?? []);
  const [customFields, setCustomFields] = useState<Record<string, CustomFieldValue>>(currentProject?.customFields ?? {});
  const [activeTab, setActiveTab] = useState<"overview" | "tasks" | "discussions" | "history">("overview");
  const [msTitle, setMsTitle] = useState("");
  const [msDue, setMsDue] = useState("");
  const [saving, setSaving] = useState(false);

  const projectFields = cfg.customFields.filter((f) => f.target === "project");
  const progress = currentProject ? getProjectProgress(currentProject, state.tasks, cfg) : null;

  function toggleMember(uid: string) {
    setMemberIds((prev) => (prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]));
  }

  function addMilestone() {
    if (!msTitle.trim()) return;
    setMilestones((prev) => [
      ...prev,
      {
        id: globalThis.crypto?.randomUUID?.() ?? `ms-${Date.now()}`,
        title: msTitle.trim(),
        description: "",
        dueDate: msDue,
        ownerId: ownerId || currentMember.id,
        status: "Pending",
      },
    ]);
    setMsTitle("");
    setMsDue("");
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!canEdit) return;
    setSaving(true);
    try {
      await runAction(isNew ? "createProject" : "updateProject", {
        id: currentProject?.id,
        name,
        description,
        ownerId,
        memberIds,
        status,
        startDate,
        targetDate,
        milestones,
        attachments,
        customFields,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  async function removeProject() {
    if (!currentProject) return;
    setSaving(true);
    try {
      await runAction("deleteProject", { id: currentProject.id });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      wide
      title={isNew ? "Create project / initiative" : currentProject?.name ?? "Project overview"}
      description={isNew ? "Organize tasks, milestones, team members, and files under one initiative." : "Track execution progress, milestones, associated tasks, discussions, and files."}
      onClose={onClose}
    >
      {!isNew && currentProject && (
        <>
          {progress && (
            <div className="mgmt-proj-summary-strip">
              <div><b>{progress.percent}%</b><span>Progress</span></div>
              <div><b>{progress.completed}</b><span>Completed</span></div>
              <div><b>{progress.pending}</b><span>Pending</span></div>
              <div><b className={progress.overdue ? "mgmt-danger-text" : ""}>{progress.overdue}</b><span>Overdue</span></div>
              <div><b className={progress.blocked ? "mgmt-warn-text" : ""}>{progress.blocked}</b><span>Blocked</span></div>
            </div>
          )}
          <div className="mgmt-modal-tabs">
            <button type="button" className={activeTab === "overview" ? "active" : ""} onClick={() => setActiveTab("overview")}>Overview & Milestones</button>
            <button type="button" className={activeTab === "tasks" ? "active" : ""} onClick={() => setActiveTab("tasks")}>Tasks ({progress?.total ?? 0})</button>
            <button type="button" className={activeTab === "discussions" ? "active" : ""} onClick={() => setActiveTab("discussions")}>Discussions ({currentProject.comments.length})</button>
            <button type="button" className={activeTab === "history" ? "active" : ""} onClick={() => setActiveTab("history")}>Activity ({currentProject.history.length})</button>
          </div>
        </>
      )}

      {activeTab === "tasks" && currentProject && progress && (
        <div className="mgmt-proj-tasks-tab">
          <div className="mgmt-proj-tasks-head">
            <span>{progress.total} tasks linked to this project</span>
            {can("editAssignedTasks") && (
              <Button size="sm" variant="primary" icon={<Plus size={13} />} onClick={() => { onClose(); onNewProjectTask(currentProject.id); }}>
                Add task to project
              </Button>
            )}
          </div>
          {progress.tasks.length === 0 ? (
            <div className="mgmt-muted-empty">No tasks added to this project yet.</div>
          ) : (
            <div className="mgmt-proj-task-list">
              {progress.tasks.map((t) => (
                <button key={t.id} type="button" className="mgmt-focus-row" onClick={() => { onClose(); onOpenTask(t.id); }}>
                  <div className="mgmt-focus-main">
                    <b>{t.title}</b>
                    <small>{t.category} · {t.deadline ? formatDate(t.deadline) : "No deadline"}</small>
                  </div>
                  <div className="mgmt-focus-badges">
                    <BadgePill label={t.priority} color={priorityColor(t.priority, cfg)} />
                    <BadgePill label={t.status} color={statusColor(t.status, cfg.taskStatuses)} />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === "discussions" && currentProject && (
        <CommentsThread
          comments={currentProject.comments}
          users={state.users}
          readOnly={!can("commentAndDiscuss")}
          onSubmit={async (body) => {
            await runAction("addProjectComment", { projectId: currentProject.id, body });
          }}
        />
      )}

      {activeTab === "history" && currentProject && (
        <ActivityHistoryList items={currentProject.history} users={state.users} />
      )}

      {activeTab === "overview" && (
        <form className="form-grid" onSubmit={(e) => void save(e)}>
          <label className="form-field form-field-full">
            <span>Project name <b>*</b></span>
            <Input required disabled={!canEdit} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. FitKhata Automated Renewals" />
          </label>
          <label className="form-field">
            <span>Project owner</span>
            <Select disabled={!canEdit} value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
              {state.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </Select>
          </label>
          <label className="form-field">
            <span>Project status</span>
            <Select disabled={!canEdit} value={status} onChange={(e) => setStatus(e.target.value)}>
              {cfg.projectStatuses.map((s) => <option key={s.id} value={s.label}>{s.label}</option>)}
            </Select>
          </label>
          <label className="form-field">
            <span>Start date</span>
            <Input type="date" disabled={!canEdit} value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </label>
          <label className="form-field">
            <span>Target completion date</span>
            <Input type="date" disabled={!canEdit} value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
          </label>
          <label className="form-field form-field-full">
            <span>Project description</span>
            <Textarea disabled={!canEdit} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Goals, scope, and expected operational impact…" />
          </label>

          <div className="form-field form-field-full">
            <span>Team members</span>
            <div className="mgmt-tag-picker">
              {state.users.map((u) => {
                const selected = memberIds.includes(u.id);
                return (
                  <button
                    key={u.id}
                    type="button"
                    disabled={!canEdit}
                    className={`mgmt-tag-toggle ${selected ? "selected" : ""}`}
                    onClick={() => toggleMember(u.id)}
                  >
                    {u.name}
                  </button>
                );
              })}
            </div>
          </div>

          {projectFields.length > 0 && (
            <div className="form-field form-field-full">
              <span>Custom project fields</span>
              <CustomFieldsEditor fields={projectFields} values={customFields} readOnly={!canEdit} onChange={setCustomFields} />
            </div>
          )}

          <div className="form-field form-field-full">
            <span>Milestones ({milestones.length})</span>
            <div className="mgmt-checklist">
              {milestones.map((ms) => (
                <div className="mgmt-milestone-row" key={ms.id}>
                  <Flag size={13} />
                  <b style={{ flex: 1 }}>{ms.title}</b>
                  <Input
                    type="date"
                    disabled={!canEdit}
                    style={{ width: 145 }}
                    value={ms.dueDate}
                    onChange={(e) =>
                      setMilestones((prev) => prev.map((m) => (m.id === ms.id ? { ...m, dueDate: e.target.value } : m)))
                    }
                  />
                  <Select
                    disabled={!canEdit}
                    style={{ width: 130 }}
                    value={ms.status}
                    onChange={(e) =>
                      setMilestones((prev) =>
                        prev.map((m) => (m.id === ms.id ? { ...m, status: e.target.value as ProjectMilestone["status"] } : m)),
                      )
                    }
                  >
                    <option value="Pending">Pending</option>
                    <option value="Completed">Completed</option>
                    <option value="At Risk">At Risk</option>
                  </Select>
                  {canEdit && (
                    <button type="button" className="icon-button" onClick={() => setMilestones((prev) => prev.filter((m) => m.id !== ms.id))}>
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              ))}
              {canEdit && (
                <div className="mgmt-subtask-add">
                  <Input placeholder="Milestone title…" value={msTitle} onChange={(e) => setMsTitle(e.target.value)} />
                  <Input type="date" style={{ width: 150 }} value={msDue} onChange={(e) => setMsDue(e.target.value)} />
                  <Button type="button" size="sm" icon={<Plus size={13} />} onClick={addMilestone}>Add milestone</Button>
                </div>
              )}
            </div>
          </div>

          <div className="form-field form-field-full">
            <span>Files & documents</span>
            <AttachmentsEditor attachments={attachments} actorId={currentMember.id} readOnly={!canEdit} onChange={setAttachments} />
          </div>

          <div className="modal-actions form-field-full">
            {!isNew && canEdit && (
              <Button type="button" variant="danger" disabled={saving} icon={<Trash2 size={13} />} onClick={() => void removeProject()}>
                Delete project
              </Button>
            )}
            <span style={{ flex: 1 }} />
            <Button type="button" onClick={onClose}>Close</Button>
            {canEdit && (
              <Button type="submit" variant="primary" disabled={saving || !name.trim()} icon={<FolderKanban size={14} />}>
                {saving ? "Saving…" : isNew ? "Create project" : "Save project"}
              </Button>
            )}
          </div>
        </form>
      )}
    </Modal>
  );
}
