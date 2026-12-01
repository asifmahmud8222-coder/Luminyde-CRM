"use client";

import { useState } from "react";
import { Check, Layers, Plus, Settings2, Sparkles, Trash2 } from "lucide-react";
import { useManagement } from "@/components/management/management-provider";
import { BadgePill } from "@/components/management/shared";
import { Button, Input, Modal, Select, Textarea } from "@/components/ui";
import {
  MANAGEMENT_PERMISSION_LABELS,
  MANAGEMENT_ROLE_LABELS,
} from "@/lib/management-permissions";
import type {
  CustomFieldTarget,
  CustomFieldType,
  ManagementConfig,
  ManagementPermission,
  ManagementRole,
  ManagementTemplate,
  NotificationPrefs,
  StatusOption,
} from "@/lib/management-types";

const CONFIG_ROLES: ManagementRole[] = ["product_manager", "team_lead", "team_member", "viewer"];
const PERM_KEYS = Object.keys(MANAGEMENT_PERMISSION_LABELS) as ManagementPermission[];
const NOTIF_LABELS: { key: keyof NotificationPrefs; label: string }[] = [
  { key: "assignments", label: "New task assignments" },
  { key: "reassignments", label: "Task reassignment" },
  { key: "deadlineChanges", label: "Deadline changes" },
  { key: "commentsAndMentions", label: "Comments & @mentions" },
  { key: "completions", label: "Task completions" },
  { key: "overdueAlerts", label: "Overdue task reminders" },
  { key: "blockedAlerts", label: "Blocked task alerts" },
  { key: "projectUpdates", label: "Project status & milestone updates" },
  { key: "newFeedback", label: "New bug & customer feedback reports" },
  { key: "announcements", label: "Workspace announcements" },
];

export function CustomizeView({
  onUseTemplate,
}: {
  onUseTemplate: (template: ManagementTemplate) => void;
}) {
  const { state, runAction, can } = useManagement();
  const [subTab, setSubTab] = useState<"templates" | "config">("templates");
  const [draft, setDraft] = useState<ManagementConfig>(state.config);
  const [savedMsg, setSavedMsg] = useState("");
  const [editingTemplate, setEditingTemplate] = useState<ManagementTemplate | null>(null);
  const [showNewTemplate, setShowNewTemplate] = useState(false);

  const [newStatusLabel, setNewStatusLabel] = useState("");
  const [newStatusKind, setNewStatusKind] = useState<StatusOption["kind"]>("active");
  const [newCategory, setNewCategory] = useState("");
  const [newPriorityLabel, setNewPriorityLabel] = useState("");
  const [newProjectStatus, setNewProjectStatus] = useState("");
  const [newTagLabel, setNewTagLabel] = useState("");
  const [newFieldLabel, setNewFieldLabel] = useState("");
  const [newFieldTarget, setNewFieldTarget] = useState<CustomFieldTarget>("task");
  const [newFieldType, setNewFieldType] = useState<CustomFieldType>("text");
  const [newFieldOptions, setNewFieldOptions] = useState("");
  const [newFieldReq, setNewFieldReq] = useState(false);

  const canManageConfig = can("manageWorkspace");
  const canManageTemplates = can("manageTemplates");

  async function saveConfigChanges() {
    setSavedMsg("");
    await runAction("updateConfig", { config: draft });
    setSavedMsg("Workspace customization saved.");
  }

  return (
    <div className="mgmt-customize-wrap">
      <div className="mgmt-tasks-top">
        <div className="task-tabs">
          <button type="button" className={`task-tab ${subTab === "templates" ? "active" : ""}`} onClick={() => setSubTab("templates")}>
            <Layers size={14} /> Reusable Templates ({state.templates.length})
          </button>
          <button
            type="button"
            className={`task-tab ${subTab === "config" ? "active" : ""}`}
            onClick={() => {
              setDraft(state.config);
              setSubTab("config");
            }}
          >
            <Settings2 size={14} /> Workspace Customization & Roles
          </button>
        </div>
        {subTab === "templates" && canManageTemplates && (
          <Button size="sm" variant="primary" icon={<Plus size={14} />} onClick={() => setShowNewTemplate(true)}>New template</Button>
        )}
        {subTab === "config" && canManageConfig && (
          <Button size="sm" variant="primary" icon={<Check size={14} />} onClick={() => void saveConfigChanges()}>
            Save configuration
          </Button>
        )}
      </div>

      {savedMsg && <div className="settings-success" style={{ margin: 0 }}>{savedMsg}</div>}

      {subTab === "templates" ? (
        <div className="mgmt-templates-grid">
          {state.templates.map((tpl) => (
            <div className="panel mgmt-template-card" key={tpl.id}>
              <div className="mgmt-proj-card-head">
                <div>
                  <b>{tpl.name}</b>
                  <small style={{ display: "block", color: "var(--muted-2)" }}>
                    {tpl.kind === "project" ? "Project template" : "Task template"} · {tpl.category}
                  </small>
                </div>
                <BadgePill label={tpl.priority} color="#2563EB" />
              </div>
              <p className="mgmt-proj-desc">{tpl.description}</p>
              {tpl.checklist.length > 0 && (
                <div className="mgmt-tpl-checks">
                  <b>{tpl.checklist.length} preset steps:</b>
                  <ul>
                    {tpl.checklist.slice(0, 4).map((step, i) => <li key={i}>{step}</li>)}
                  </ul>
                </div>
              )}
              <div className="mgmt-proj-card-foot">
                <div style={{ display: "flex", gap: 6 }}>
                  {canManageTemplates && (
                    <>
                      <Button size="sm" onClick={() => setEditingTemplate(tpl)}>Edit</Button>
                      <Button size="sm" icon={<Trash2 size={12} />} onClick={() => void runAction("deleteTemplate", { id: tpl.id })} />
                    </>
                  )}
                </div>
                {can("editAssignedTasks") && (
                  <Button size="sm" variant="primary" icon={<Sparkles size={13} />} onClick={() => onUseTemplate(tpl)}>
                    Use template
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="mgmt-config-grid">
          {!canManageConfig && (
            <div className="invite-role-note form-field-full">
              Viewing workspace configuration (only Administrators can modify statuses, custom fields, and permission policies).
            </div>
          )}

          <div className="panel mgmt-config-card">
            <div className="panel-head"><h2>Task Statuses</h2></div>
            <div className="panel-body mgmt-config-body">
              <div className="mgmt-chip-list">
                {draft.taskStatuses.map((s) => (
                  <span className="mgmt-chip-edit" key={s.id} style={{ borderColor: s.color }}>
                    <b>{s.label}</b> <small>({s.kind ?? "active"})</small>
                    {canManageConfig && draft.taskStatuses.length > 2 && (
                      <button type="button" onClick={() => setDraft((d) => ({ ...d, taskStatuses: d.taskStatuses.filter((x) => x.id !== s.id) }))}>×</button>
                    )}
                  </span>
                ))}
              </div>
              {canManageConfig && (
                <div className="mgmt-subtask-add">
                  <Input placeholder="New status label…" value={newStatusLabel} onChange={(e) => setNewStatusLabel(e.target.value)} />
                  <Select style={{ width: 120 }} value={newStatusKind} onChange={(e) => setNewStatusKind(e.target.value as StatusOption["kind"])}>
                    <option value="todo">Queue</option>
                    <option value="active">Active</option>
                    <option value="blocked">Blocked</option>
                    <option value="done">Done</option>
                  </Select>
                  <Button
                    size="sm"
                    onClick={() => {
                      if (!newStatusLabel.trim()) return;
                      setDraft((d) => ({
                        ...d,
                        taskStatuses: [...d.taskStatuses, { id: `st-${Date.now()}`, label: newStatusLabel.trim(), color: "#0F8E54", kind: newStatusKind }],
                      }));
                      setNewStatusLabel("");
                    }}
                  >
                    Add
                  </Button>
                </div>
              )}
            </div>
          </div>

          <div className="panel mgmt-config-card">
            <div className="panel-head"><h2>Task Categories</h2></div>
            <div className="panel-body mgmt-config-body">
              <div className="mgmt-chip-list">
                {draft.taskCategories.map((cat) => (
                  <span className="mgmt-chip-edit" key={cat}>
                    <b>{cat}</b>
                    {canManageConfig && draft.taskCategories.length > 1 && (
                      <button type="button" onClick={() => setDraft((d) => ({ ...d, taskCategories: d.taskCategories.filter((c) => c !== cat) }))}>×</button>
                    )}
                  </span>
                ))}
              </div>
              {canManageConfig && (
                <div className="mgmt-subtask-add">
                  <Input placeholder="New category…" value={newCategory} onChange={(e) => setNewCategory(e.target.value)} />
                  <Button
                    size="sm"
                    onClick={() => {
                      if (!newCategory.trim()) return;
                      setDraft((d) => ({ ...d, taskCategories: Array.from(new Set([...d.taskCategories, newCategory.trim()])) }));
                      setNewCategory("");
                    }}
                  >
                    Add
                  </Button>
                </div>
              )}
            </div>
          </div>

          <div className="panel mgmt-config-card">
            <div className="panel-head"><h2>Priority Levels & Project Statuses</h2></div>
            <div className="panel-body mgmt-config-body">
              <small>Priorities</small>
              <div className="mgmt-chip-list">
                {draft.priorityLevels.map((p) => (
                  <span className="mgmt-chip-edit" key={p.id} style={{ borderColor: p.color }}>
                    <b>{p.label}</b>
                    {canManageConfig && draft.priorityLevels.length > 1 && (
                      <button type="button" onClick={() => setDraft((d) => ({ ...d, priorityLevels: d.priorityLevels.filter((x) => x.id !== p.id) }))}>×</button>
                    )}
                  </span>
                ))}
              </div>
              {canManageConfig && (
                <div className="mgmt-subtask-add">
                  <Input placeholder="New priority…" value={newPriorityLabel} onChange={(e) => setNewPriorityLabel(e.target.value)} />
                  <Button
                    size="sm"
                    onClick={() => {
                      if (!newPriorityLabel.trim()) return;
                      setDraft((d) => ({ ...d, priorityLevels: [...d.priorityLevels, { id: `pri-${Date.now()}`, label: newPriorityLabel.trim(), color: "#D97706", weight: 3 }] }));
                      setNewPriorityLabel("");
                    }}
                  >
                    Add priority
                  </Button>
                </div>
              )}
              <small style={{ marginTop: 8 }}>Project Statuses</small>
              <div className="mgmt-chip-list">
                {draft.projectStatuses.map((s) => (
                  <span className="mgmt-chip-edit" key={s.id} style={{ borderColor: s.color }}>
                    <b>{s.label}</b>
                    {canManageConfig && draft.projectStatuses.length > 1 && (
                      <button type="button" onClick={() => setDraft((d) => ({ ...d, projectStatuses: d.projectStatuses.filter((x) => x.id !== s.id) }))}>×</button>
                    )}
                  </span>
                ))}
              </div>
              {canManageConfig && (
                <div className="mgmt-subtask-add">
                  <Input placeholder="New project status…" value={newProjectStatus} onChange={(e) => setNewProjectStatus(e.target.value)} />
                  <Button
                    size="sm"
                    onClick={() => {
                      if (!newProjectStatus.trim()) return;
                      setDraft((d) => ({ ...d, projectStatuses: [...d.projectStatuses, { id: `ps-${Date.now()}`, label: newProjectStatus.trim(), color: "#2563EB" }] }));
                      setNewProjectStatus("");
                    }}
                  >
                    Add status
                  </Button>
                </div>
              )}
            </div>
          </div>

          <div className="panel mgmt-config-card">
            <div className="panel-head"><h2>Tags & Notification Preferences</h2></div>
            <div className="panel-body mgmt-config-body">
              <div className="mgmt-chip-list">
                {draft.tags.map((t) => (
                  <span className="mgmt-chip-edit" key={t.id} style={{ borderColor: t.color }}>
                    <b>{t.label}</b>
                    {canManageConfig && (
                      <button type="button" onClick={() => setDraft((d) => ({ ...d, tags: d.tags.filter((x) => x.id !== t.id) }))}>×</button>
                    )}
                  </span>
                ))}
              </div>
              {canManageConfig && (
                <div className="mgmt-subtask-add">
                  <Input placeholder="New tag…" value={newTagLabel} onChange={(e) => setNewTagLabel(e.target.value)} />
                  <Button
                    size="sm"
                    onClick={() => {
                      if (!newTagLabel.trim()) return;
                      setDraft((d) => ({ ...d, tags: [...d.tags, { id: `tag-${Date.now()}`, label: newTagLabel.trim(), color: "#0F8E54" }] }));
                      setNewTagLabel("");
                    }}
                  >
                    Add tag
                  </Button>
                </div>
              )}
              <div className="mgmt-notif-prefs">
                {NOTIF_LABELS.map((n) => (
                  <label className="checkbox-row" key={n.key}>
                    <input
                      type="checkbox"
                      disabled={!canManageConfig}
                      checked={draft.notificationPrefs[n.key]}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          notificationPrefs: { ...d.notificationPrefs, [n.key]: e.target.checked },
                        }))
                      }
                    />
                    <span>{n.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="panel mgmt-config-card mgmt-config-wide">
            <div className="panel-head"><h2>Custom Task & Project Fields</h2></div>
            <div className="panel-body mgmt-config-body">
              {draft.customFields.map((f) => (
                <div className="mgmt-cf-row" key={f.id}>
                  <b>{f.label}</b>
                  <BadgePill label={f.target === "project" ? "Project field" : "Task field"} color="#2563EB" />
                  <BadgePill label={f.type} color="#0F8E54" />
                  {f.options.length > 0 && <small>Options: {f.options.join(", ")}</small>}
                  {canManageConfig && (
                    <button type="button" className="icon-button" onClick={() => setDraft((d) => ({ ...d, customFields: d.customFields.filter((x) => x.id !== f.id) }))}>
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              ))}
              {canManageConfig && (
                <div className="mgmt-cf-builder">
                  <Input placeholder="Field label (e.g. Gym Plan Tier, Target City)" value={newFieldLabel} onChange={(e) => setNewFieldLabel(e.target.value)} />
                  <Select value={newFieldTarget} onChange={(e) => setNewFieldTarget(e.target.value as CustomFieldTarget)}>
                    <option value="task">Applies to: Tasks</option>
                    <option value="project">Applies to: Projects</option>
                  </Select>
                  <Select value={newFieldType} onChange={(e) => setNewFieldType(e.target.value as CustomFieldType)}>
                    <option value="text">Text</option>
                    <option value="dropdown">Dropdown</option>
                    <option value="date">Date</option>
                    <option value="number">Number</option>
                    <option value="checkbox">Checkbox</option>
                  </Select>
                  {newFieldType === "dropdown" && (
                    <Input placeholder="Comma-separated options…" value={newFieldOptions} onChange={(e) => setNewFieldOptions(e.target.value)} />
                  )}
                  <label className="checkbox-row">
                    <input type="checkbox" checked={newFieldReq} onChange={(e) => setNewFieldReq(e.target.checked)} />
                    Required
                  </label>
                  <Button
                    size="sm"
                    onClick={() => {
                      if (!newFieldLabel.trim()) return;
                      setDraft((d) => ({
                        ...d,
                        customFields: [
                          ...d.customFields,
                          {
                            id: `cf-${Date.now()}`,
                            target: newFieldTarget,
                            label: newFieldLabel.trim(),
                            type: newFieldType,
                            options: newFieldType === "dropdown" ? newFieldOptions.split(",").map((x) => x.trim()).filter(Boolean) : [],
                            required: newFieldReq,
                          },
                        ],
                      }));
                      setNewFieldLabel("");
                      setNewFieldOptions("");
                      setNewFieldReq(false);
                    }}
                  >
                    Add custom field
                  </Button>
                </div>
              )}
            </div>
          </div>

          <div className="panel mgmt-config-card mgmt-config-wide">
            <div className="panel-head">
              <div>
                <h2>Role Permissions Matrix</h2>
                <p>Administrators always retain full access; customize capabilities for each operational role.</p>
              </div>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Permission</th>
                    <th>Administrator</th>
                    {CONFIG_ROLES.map((r) => <th key={r}>{MANAGEMENT_ROLE_LABELS[r]}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {PERM_KEYS.map((perm) => (
                    <tr key={perm}>
                      <td><b>{MANAGEMENT_PERMISSION_LABELS[perm]}</b></td>
                      <td><input type="checkbox" checked disabled /></td>
                      {CONFIG_ROLES.map((r) => (
                        <td key={r}>
                          <input
                            type="checkbox"
                            disabled={!canManageConfig}
                            checked={Boolean(draft.rolePermissions[r]?.[perm])}
                            onChange={(e) =>
                              setDraft((d) => ({
                                ...d,
                                rolePermissions: {
                                  ...d.rolePermissions,
                                  [r]: { ...d.rolePermissions[r], [perm]: e.target.checked },
                                },
                              }))
                            }
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {(showNewTemplate || editingTemplate) && (
        <TemplateEditorModal
          template={editingTemplate}
          onClose={() => {
            setShowNewTemplate(false);
            setEditingTemplate(null);
          }}
        />
      )}
    </div>
  );
}

function TemplateEditorModal({
  template,
  onClose,
}: {
  template: ManagementTemplate | null;
  onClose: () => void;
}) {
  const { state, runAction } = useManagement();
  const cfg = state.config;
  const [kind, setKind] = useState<"task" | "project">(template?.kind ?? "task");
  const [name, setName] = useState(template?.name ?? "");
  const [description, setDescription] = useState(template?.description ?? "");
  const [category, setCategory] = useState(template?.category ?? cfg.taskCategories[0] ?? "Features");
  const [priority, setPriority] = useState(template?.priority ?? "Medium");
  const [defaultStatus, setDefaultStatus] = useState(template?.defaultStatus ?? "To Do");
  const [completionCriteria, setCompletionCriteria] = useState(template?.completionCriteria ?? "");
  const [checklistText, setChecklistText] = useState((template?.checklist ?? []).join("\n"));
  const [busy, setBusy] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await runAction("saveTemplate", {
        id: template?.id,
        kind,
        name,
        description,
        category,
        priority,
        defaultStatus,
        completionCriteria,
        tags: template?.tags ?? [],
        checklist: checklistText.split(/\r?\n/).map((s) => s.trim()).filter(Boolean),
      });
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={template ? "Edit template" : "Create reusable template"} onClose={onClose}>
      <form className="form-grid" onSubmit={(e) => void save(e)}>
        <label className="form-field">
          <span>Template type</span>
          <Select value={kind} onChange={(e) => setKind(e.target.value as "task" | "project")}>
            <option value="task">Task template</option>
            <option value="project">Project template</option>
          </Select>
        </label>
        <label className="form-field">
          <span>Template name <b>*</b></span>
          <Input required value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="form-field">
          <span>Default category</span>
          <Select value={category} onChange={(e) => setCategory(e.target.value)}>
            {cfg.taskCategories.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
        </label>
        <label className="form-field">
          <span>Default priority</span>
          <Select value={priority} onChange={(e) => setPriority(e.target.value)}>
            {cfg.priorityLevels.map((p) => <option key={p.id} value={p.label}>{p.label}</option>)}
          </Select>
        </label>
        <label className="form-field form-field-full">
          <span>Default status</span>
          <Select value={defaultStatus} onChange={(e) => setDefaultStatus(e.target.value)}>
            {cfg.taskStatuses.map((s) => <option key={s.id} value={s.label}>{s.label}</option>)}
          </Select>
        </label>
        <label className="form-field form-field-full">
          <span>Preset description</span>
          <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <label className="form-field form-field-full">
          <span>Completion criteria</span>
          <Input value={completionCriteria} onChange={(e) => setCompletionCriteria(e.target.value)} />
        </label>
        <label className="form-field form-field-full">
          <span>Checklist steps (one per line)</span>
          <Textarea rows={4} value={checklistText} onChange={(e) => setChecklistText(e.target.value)} placeholder="Step 1&#10;Step 2&#10;Step 3" />
        </label>
        <div className="modal-actions form-field-full">
          <Button type="button" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy || !name.trim()}>{busy ? "Saving…" : "Save template"}</Button>
        </div>
      </form>
    </Modal>
  );
}
