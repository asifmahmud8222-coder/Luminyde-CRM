"use client";

import { useState } from "react";
import { ShieldCheck, UsersRound } from "lucide-react";
import { useManagement } from "@/components/management/management-provider";
import { BadgePill, MgmtAvatar } from "@/components/management/shared";
import { Button, Input, Modal, Select } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { MANAGEMENT_ROLE_DESCRIPTIONS, MANAGEMENT_ROLE_LABELS } from "@/lib/management-permissions";
import type { ManagementRole, ManagementUser } from "@/lib/management-types";
import { getUserWorkload, priorityColor, statusColor } from "@/lib/management-utils";

const ALL_ROLES: ManagementRole[] = ["administrator", "product_manager", "team_lead", "team_member", "viewer"];

export function TeamView({
  onOpenTask,
  onOpenProject,
}: {
  onOpenTask: (taskId: string) => void;
  onOpenProject: (projectId: string) => void;
}) {
  const { state, currentMember, runAction, can } = useManagement();
  const [scope, setScope] = useState<"all" | "mine">("all");
  const [inspectUser, setInspectUser] = useState<ManagementUser | null>(null);
  const [avatarUrlDraft, setAvatarUrlDraft] = useState("");
  const [savingRoleFor, setSavingRoleFor] = useState<string | null>(null);
  const [roleFeedback, setRoleFeedback] = useState("");

  const canManageTeam = can("manageUsers") || can("manageTasks");
  const shownUsers = scope === "mine" || !canManageTeam ? state.users.filter((u) => u.id === currentMember.id) : state.users;

  async function changeRole(userId: string, nextRole: ManagementRole) {
    setRoleFeedback("");
    setSavingRoleFor(userId);
    try {
      await runAction("updateMemberProfile", { userId, managementRole: nextRole });
      const target = state.users.find((u) => u.id === userId);
      setRoleFeedback(`${target?.name ?? "Teammate"} updated to ${MANAGEMENT_ROLE_LABELS[nextRole]}.`);
    } catch (cause) {
      setRoleFeedback(cause instanceof Error ? cause.message : "Could not update role.");
    } finally {
      setSavingRoleFor(null);
    }
  }

  return (
    <div className="mgmt-team-wrap">
      <div className="mgmt-tasks-top">
        <div className="task-tabs">
          <button type="button" className={`task-tab ${scope === "all" ? "active" : ""}`} onClick={() => setScope("all")}>
            <UsersRound size={14} /> Team Workload ({state.users.length})
          </button>
          <button type="button" className={`task-tab ${scope === "mine" ? "active" : ""}`} onClick={() => setScope("mine")}>
            My Workload
          </button>
        </div>
      </div>

      {roleFeedback && <div className="settings-success" style={{ margin: 0 }}>{roleFeedback}</div>}

      <div className="mgmt-team-grid">
        {shownUsers.map((user) => {
          const load = getUserWorkload(user, state.tasks, state.projects, state.config);
          const loadColor =
            load.loadLevel === "Overloaded"
              ? "#DC2626"
              : load.loadLevel === "Heavy"
                ? "#D97706"
                : load.loadLevel === "Balanced"
                  ? "#0F8E54"
                  : "#2563EB";
          const isSelfAdmin = user.id === currentMember.id && user.managementRole === "administrator";

          return (
            <div className="panel mgmt-member-card" key={user.id}>
              <div className="mgmt-member-top">
                <MgmtAvatar user={user} size="lg" />
                <div className="mgmt-member-ident">
                  <b>{user.name}{user.id === currentMember.id ? " (you)" : ""}</b>
                  <small>{user.email || "Team member"}</small>
                </div>
                {can("manageUsers") && !isSelfAdmin ? (
                  <Select
                    aria-label={`Operational role for ${user.name}`}
                    className="role-select"
                    disabled={savingRoleFor === user.id}
                    value={user.managementRole}
                    onChange={(e) => void changeRole(user.id, e.target.value as ManagementRole)}
                  >
                    {ALL_ROLES.map((r) => (
                      <option key={r} value={r}>{MANAGEMENT_ROLE_LABELS[r]}</option>
                    ))}
                  </Select>
                ) : (
                  <span className={`role-label ${user.managementRole === "administrator" ? "admin-role" : ""}`}>
                    {user.managementRole === "administrator" && <ShieldCheck size={12} />}
                    {MANAGEMENT_ROLE_LABELS[user.managementRole]}
                  </span>
                )}
              </div>

              <p className="mgmt-role-hint">{MANAGEMENT_ROLE_DESCRIPTIONS[user.managementRole]}</p>

              <div className="mgmt-workload-stats">
                <div><b>{load.openTasks.length}</b><span>Open tasks</span></div>
                <div><b>{load.activeProjects.length}</b><span>Active projects</span></div>
                <div><b>{load.completedTasks.length}</b><span>Completed</span></div>
                <div><b className={load.overdueTasks.length ? "mgmt-danger-text" : ""}>{load.overdueTasks.length}</b><span>Overdue</span></div>
                <div><b>{load.upcomingDeadlines.length}</b><span>Due 7d</span></div>
              </div>

              <div className="mgmt-progress-block">
                <div className="mgmt-progress-label">
                  <span>Workload balance</span>
                  <BadgePill label={load.loadLevel} color={loadColor} />
                </div>
                <div className="mgmt-progress-track">
                  <div className="mgmt-progress-fill" style={{ width: `${Math.max(8, load.capacityPercent)}%`, backgroundColor: loadColor }} />
                </div>
              </div>

              <div className="mgmt-proj-card-foot">
                <span>{load.blockedTasks.length} blocked · {load.highPriorityTasks.length} high-priority</span>
                <Button
                  size="sm"
                  onClick={() => {
                    setAvatarUrlDraft(user.avatarUrl);
                    setInspectUser(user);
                  }}
                >
                  View workload & profile
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {inspectUser && (
        <Modal
          wide
          title={`${inspectUser.name} · Workload & Profile`}
          description={`${MANAGEMENT_ROLE_LABELS[inspectUser.managementRole]} · ${inspectUser.email}`}
          onClose={() => setInspectUser(null)}
        >
          {(() => {
            const liveUser = state.users.find((u) => u.id === inspectUser.id) ?? inspectUser;
            const load = getUserWorkload(liveUser, state.tasks, state.projects, state.config);
            const canEditAvatar = liveUser.id === currentMember.id || can("manageUsers");
            return (
              <div className="mgmt-user-drawer">
                {canEditAvatar && (
                  <div className="mgmt-avatar-editor">
                    <MgmtAvatar user={liveUser} size="lg" />
                    <label className="form-field" style={{ flex: 1 }}>
                      <span>Profile picture URL</span>
                      <Input
                        value={avatarUrlDraft}
                        onChange={(e) => setAvatarUrlDraft(e.target.value)}
                        placeholder="https://example.com/avatar.png"
                      />
                    </label>
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => void runAction("updateMemberProfile", { userId: liveUser.id, avatarUrl: avatarUrlDraft })}
                    >
                      Update photo
                    </Button>
                  </div>
                )}

                <div className="mgmt-drawer-section">
                  <h3>Assigned Open Tasks ({load.openTasks.length})</h3>
                  {load.openTasks.length === 0 ? (
                    <div className="mgmt-muted-empty">No open tasks assigned.</div>
                  ) : (
                    load.openTasks.map((t) => (
                      <button key={t.id} type="button" className="mgmt-focus-row" onClick={() => { setInspectUser(null); onOpenTask(t.id); }}>
                        <div className="mgmt-focus-main">
                          <b>{t.title}</b>
                          <small>{t.category} · {t.deadline ? `Due ${formatDate(t.deadline)}` : "No deadline"}</small>
                        </div>
                        <div className="mgmt-focus-badges">
                          <BadgePill label={t.priority} color={priorityColor(t.priority, state.config)} />
                          <BadgePill label={t.status} color={statusColor(t.status, state.config.taskStatuses)} />
                        </div>
                      </button>
                    ))
                  )}
                </div>

                <div className="mgmt-drawer-section">
                  <h3>Active Projects ({load.activeProjects.length})</h3>
                  {load.activeProjects.length === 0 ? (
                    <div className="mgmt-muted-empty">Not assigned to active projects.</div>
                  ) : (
                    load.activeProjects.map((p) => (
                      <button key={p.id} type="button" className="mgmt-focus-row" onClick={() => { setInspectUser(null); onOpenProject(p.id); }}>
                        <div className="mgmt-focus-main">
                          <b>{p.name}</b>
                          <small>{p.status} · {p.targetDate ? `Target ${formatDate(p.targetDate)}` : "No target date"}</small>
                        </div>
                      </button>
                    ))
                  )}
                </div>

                <div className="modal-actions">
                  <Button onClick={() => setInspectUser(null)}>Close</Button>
                </div>
              </div>
            );
          })()}
        </Modal>
      )}
    </div>
  );
}
