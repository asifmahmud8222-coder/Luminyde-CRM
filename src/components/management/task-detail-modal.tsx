"use client";

import { useState } from "react";
import { CheckSquare2, Plus, Trash2 } from "lucide-react";
import { useManagement } from "@/components/management/management-provider";
import { ActivityHistoryList, AttachmentsEditor, CommentsThread, CustomFieldsEditor } from "@/components/management/shared";
import { Button, Input, Modal, Select, Textarea } from "@/components/ui";
import type {
  CustomFieldValue,
  ManagementAttachment,
  ManagementChecklistItem,
  ManagementTask,
  ManagementTemplate,
} from "@/lib/management-types";

export function TaskDetailModal({
  task,
  initialProjectId,
  initialDeadline,
  initialTemplate,
  onClose,
}: {
  task?: ManagementTask | null;
  initialProjectId?: string;
  initialDeadline?: string;
  initialTemplate?: ManagementTemplate | null;
  onClose: () => void;
}) {
  const { state, currentMember, runAction, can } = useManagement();
  const cfg = state.config;
  const isNew = !task;

  const canEdit = isNew
    ? can("manageTasks") || can("editAssignedTasks")
    : can("manageTasks")
      || (can("editAssignedTasks") && (task.assigneeId === currentMember.id || task.createdBy === currentMember.id));

  const [title, setTitle] = useState(task?.title ?? initialTemplate?.name ?? "");
  const [description, setDescription] = useState(task?.description ?? initialTemplate?.description ?? "");
  const [category, setCategory] = useState(task?.category ?? initialTemplate?.category ?? cfg.taskCategories[0] ?? "Features");
  const [projectId, setProjectId] = useState(task?.projectId ?? initialProjectId ?? "");
  const [assigneeId, setAssigneeId] = useState(task?.assigneeId ?? (isNew ? currentMember.id : ""));
  const [priority, setPriority] = useState(task?.priority ?? initialTemplate?.priority ?? "Medium");
  const [startDate, setStartDate] = useState(task?.startDate ?? new Date().toISOString().slice(0, 10));
  const [deadline, setDeadline] = useState(task?.deadline ?? initialDeadline ?? "");
  const [status, setStatus] = useState(task?.status ?? initialTemplate?.defaultStatus ?? cfg.taskStatuses[1]?.label ?? "To Do");
  const [tags, setTags] = useState<string[]>(task?.tags ?? initialTemplate?.tags ?? []);
  const [completionCriteria, setCompletionCriteria] = useState(task?.completionCriteria ?? initialTemplate?.completionCriteria ?? "");
  const [attachments, setAttachments] = useState<ManagementAttachment[]>(task?.attachments ?? []);
  const [checklist, setChecklist] = useState<ManagementChecklistItem[]>(
    task?.checklist
      ?? (initialTemplate?.checklist ?? []).map((text, idx) => ({ id: `sub-${idx}-${Date.now()}`, text, done: false })),
  );
  const [newSubtask, setNewSubtask] = useState("");
  const [customFields, setCustomFields] = useState<Record<string, CustomFieldValue>>(task?.customFields ?? {});
  const [activeSubTab, setActiveSubTab] = useState<"details" | "comments" | "history">("details");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const taskTemplates = state.templates.filter((t) => t.kind === "task");
  const taskCustomFields = cfg.customFields.filter((f) => f.target === "task");
  const currentTask = task ? (state.tasks.find((t) => t.id === task.id) ?? task) : null;

  function applyTemplate(templateId: string) {
    const tpl = taskTemplates.find((t) => t.id === templateId);
    if (!tpl) return;
    if (!title.trim()) setTitle(tpl.name);
    setDescription(tpl.description);
    setCategory(tpl.category);
    setPriority(tpl.priority);
    setStatus(tpl.defaultStatus);
    setCompletionCriteria(tpl.completionCriteria);
    setTags(tpl.tags);
    setChecklist(tpl.checklist.map((text, idx) => ({ id: `tpl-sub-${idx}-${Date.now()}`, text, done: false })));
  }

  function addSubtask() {
    const trimmed = newSubtask.trim();
    if (!trimmed) return;
    setChecklist((prev) => [
      ...prev,
      { id: globalThis.crypto?.randomUUID?.() ?? `chk-${Date.now()}`, text: trimmed, done: false },
    ]);
    setNewSubtask("");
  }

  function toggleTag(label: string) {
    setTags((prev) => (prev.includes(label) ? prev.filter((item) => item !== label) : [...prev, label]));
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!canEdit) return;
    setSaving(true);
    setError("");
    try {
      await runAction(isNew ? "createTask" : "updateTask", {
        id: task?.id,
        title,
        description,
        category,
        projectId,
        assigneeId,
        priority,
        startDate,
        deadline,
        status,
        tags,
        attachments,
        checklist,
        completionCriteria,
        customFields,
      });
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save task.");
    } finally {
      setSaving(false);
    }
  }

  async function removeTask() {
    if (!task) return;
    setSaving(true);
    try {
      await runAction("deleteTask", { id: task.id });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  const doneCount = checklist.filter((c) => c.done).length;

  return (
    <Modal
      wide
      title={isNew ? "Create task" : task.title}
      description={isNew ? "Assign ownership, deadline, checklist subtasks, and completion criteria." : "Collaborate, track subtasks, upload attachments, and review task history."}
      onClose={onClose}
    >
      {!isNew && (
        <div className="mgmt-modal-tabs">
          <button type="button" className={activeSubTab === "details" ? "active" : ""} onClick={() => setActiveSubTab("details")}>
            Task Details
          </button>
          <button type="button" className={activeSubTab === "comments" ? "active" : ""} onClick={() => setActiveSubTab("comments")}>
            Comments ({currentTask?.comments.length ?? 0})
          </button>
          <button type="button" className={activeSubTab === "history" ? "active" : ""} onClick={() => setActiveSubTab("history")}>
            History ({currentTask?.history.length ?? 0})
          </button>
        </div>
      )}

      {activeSubTab === "comments" && currentTask && (
        <CommentsThread
          comments={currentTask.comments}
          users={state.users}
          readOnly={!can("commentAndDiscuss")}
          onSubmit={async (body) => {
            await runAction("addTaskComment", { taskId: currentTask.id, body });
          }}
        />
      )}

      {activeSubTab === "history" && currentTask && (
        <ActivityHistoryList items={currentTask.history} users={state.users} />
      )}

      {activeSubTab === "details" && (
        <form className="form-grid" onSubmit={(e) => void save(e)}>
          {isNew && taskTemplates.length > 0 && (
            <label className="form-field form-field-full">
              <span>Start from reusable template (optional)</span>
              <Select defaultValue={initialTemplate?.id ?? ""} onChange={(e) => applyTemplate(e.target.value)}>
                <option value="">Blank task</option>
                {taskTemplates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>{tpl.name} ({tpl.category})</option>
                ))}
              </Select>
            </label>
          )}

          <label className="form-field form-field-full">
            <span>Task title <b>*</b></span>
            <Input required disabled={!canEdit} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Clear, actionable task title" />
          </label>

          <label className="form-field">
            <span>Category</span>
            <Select disabled={!canEdit} value={category} onChange={(e) => setCategory(e.target.value)}>
              {cfg.taskCategories.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          </label>

          <label className="form-field">
            <span>Project / Workstream</span>
            <Select disabled={!canEdit} value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">No project (standalone)</option>
              {state.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </label>

          <label className="form-field">
            <span>Assigned team member</span>
            <Select disabled={!canEdit} value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
              <option value="">Unassigned</option>
              {state.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </Select>
          </label>

          <label className="form-field">
            <span>Priority level</span>
            <Select disabled={!canEdit} value={priority} onChange={(e) => setPriority(e.target.value)}>
              {cfg.priorityLevels.map((p) => <option key={p.id} value={p.label}>{p.label}</option>)}
            </Select>
          </label>

          <label className="form-field">
            <span>Current status</span>
            <Select disabled={!canEdit} value={status} onChange={(e) => setStatus(e.target.value)}>
              {cfg.taskStatuses.map((s) => <option key={s.id} value={s.label}>{s.label}</option>)}
            </Select>
          </label>

          <label className="form-field">
            <span>Start date</span>
            <Input type="date" disabled={!canEdit} value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </label>

          <label className="form-field">
            <span>Deadline</span>
            <Input type="date" disabled={!canEdit} value={deadline} onChange={(e) => setDeadline(e.target.value)} />
          </label>

          <label className="form-field form-field-full">
            <span>Detailed description</span>
            <Textarea disabled={!canEdit} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Context, reproduction details, or implementation notes…" />
          </label>

          <label className="form-field form-field-full">
            <span>Completion criteria (definition of done)</span>
            <Input disabled={!canEdit} value={completionCriteria} onChange={(e) => setCompletionCriteria(e.target.value)} placeholder="What must be true before marking this completed?" />
          </label>

          <div className="form-field form-field-full">
            <span>Labels & tags</span>
            <div className="mgmt-tag-picker">
              {cfg.tags.map((tag) => {
                const selected = tags.includes(tag.label);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    disabled={!canEdit}
                    className={`mgmt-tag-toggle ${selected ? "selected" : ""}`}
                    style={selected ? { backgroundColor: `${tag.color}20`, borderColor: tag.color, color: tag.color } : undefined}
                    onClick={() => toggleTag(tag.label)}
                  >
                    {tag.label}
                  </button>
                );
              })}
            </div>
          </div>

          {taskCustomFields.length > 0 && (
            <div className="form-field form-field-full">
              <span>Custom fields</span>
              <CustomFieldsEditor fields={taskCustomFields} values={customFields} readOnly={!canEdit} onChange={setCustomFields} />
            </div>
          )}

          <div className="form-field form-field-full">
            <span>Checklist & subtasks ({doneCount}/{checklist.length} done)</span>
            <div className="mgmt-checklist">
              {checklist.map((item) => (
                <div className="mgmt-checklist-row" key={item.id}>
                  <label>
                    <input
                      type="checkbox"
                      disabled={!canEdit}
                      checked={item.done}
                      onChange={() =>
                        setChecklist((prev) => prev.map((c) => (c.id === item.id ? { ...c, done: !c.done } : c)))
                      }
                    />
                    <span className={item.done ? "done" : ""}>{item.text}</span>
                  </label>
                  {canEdit && (
                    <button
                      type="button"
                      className="icon-button"
                      aria-label="Remove subtask"
                      onClick={() => setChecklist((prev) => prev.filter((c) => c.id !== item.id))}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              ))}
              {canEdit && (
                <div className="mgmt-subtask-add">
                  <Input
                    value={newSubtask}
                    onChange={(e) => setNewSubtask(e.target.value)}
                    placeholder="Add a checklist step…"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addSubtask();
                      }
                    }}
                  />
                  <Button type="button" size="sm" icon={<Plus size={13} />} onClick={addSubtask}>Add step</Button>
                </div>
              )}
            </div>
          </div>

          <div className="form-field form-field-full">
            <span>Attachments</span>
            <AttachmentsEditor attachments={attachments} actorId={currentMember.id} readOnly={!canEdit} onChange={setAttachments} />
          </div>

          {error && <div className="form-error form-field-full">{error}</div>}

          <div className="modal-actions form-field-full">
            {!isNew && can("manageTasks") && (
              <Button type="button" variant="danger" disabled={saving} icon={<Trash2 size={13} />} onClick={() => void removeTask()}>
                Delete task
              </Button>
            )}
            <span style={{ flex: 1 }} />
            <Button type="button" onClick={onClose}>Close</Button>
            {canEdit && (
              <Button type="submit" variant="primary" disabled={saving || !title.trim()} icon={<CheckSquare2 size={14} />}>
                {saving ? "Saving…" : isNew ? "Create task" : "Save changes"}
              </Button>
            )}
          </div>
        </form>
      )}
    </Modal>
  );
}
