"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Flag,
  FolderKanban,
  SlidersHorizontal,
  XOctagon,
} from "lucide-react";
import { useManagement } from "@/components/management/management-provider";
import { BadgePill, MgmtAvatar } from "@/components/management/shared";
import { Button, Modal } from "@/components/ui";
import { formatDate, formatTime } from "@/lib/format";
import { DEFAULT_DASHBOARD_LAYOUT } from "@/lib/management-seed";
import type { DashboardSectionId, DashboardSectionPref, ManagementTask } from "@/lib/management-types";
import {
  getProjectProgress,
  isHighPriority,
  isTaskBlocked,
  isTaskCompleted,
  isTaskDueToday,
  isTaskDueWithinDays,
  isTaskInProgress,
  isTaskOverdue,
  priorityColor,
  statusColor,
  todayDateKey,
} from "@/lib/management-utils";

export function DashboardView({
  onOpenTask,
  onOpenProject,
  onNewTask,
  onJumpTab,
}: {
  onOpenTask: (taskId: string) => void;
  onOpenProject: (projectId: string) => void;
  onNewTask: () => void;
  onJumpTab: (tab: "tasks" | "projects" | "feedback" | "calendar") => void;
}) {
  const { state, currentMember, runAction, can } = useManagement();
  const [showCustomize, setShowCustomize] = useState(false);
  const [draftLayout, setDraftLayout] = useState<DashboardSectionPref[]>(state.dashboardLayout);

  const today = todayDateKey();
  const cfg = state.config;

  const sectionsData = useMemo(() => {
    const overdue = state.tasks.filter((t) => isTaskOverdue(t, cfg, today));
    const dueToday = state.tasks.filter((t) => isTaskDueToday(t, cfg, today));
    const assignedToMe = state.tasks.filter((t) => t.assigneeId === currentMember.id && !isTaskCompleted(t, cfg));
    const highPriority = state.tasks.filter((t) => isHighPriority(t.priority, cfg) && !isTaskCompleted(t, cfg));
    const inProgress = state.tasks.filter((t) => isTaskInProgress(t, cfg));
    const blocked = state.tasks.filter((t) => isTaskBlocked(t, cfg));
    const upcomingDeadlines = state.tasks
      .filter((t) => isTaskDueWithinDays(t, 7, cfg, today))
      .sort((a, b) => a.deadline.localeCompare(b.deadline));
    const activeProjects = state.projects.filter((p) => p.status === "Active" || p.status === "At Risk");
    const upcomingMilestones = state.projects
      .flatMap((p) =>
        p.milestones
          .filter((m) => m.status !== "Completed")
          .map((m) => ({ ...m, projectId: p.id, projectName: p.name })),
      )
      .sort((a, b) => (a.dueDate || "9999-99-99").localeCompare(b.dueDate || "9999-99-99"));

    return {
      overdue,
      due_today: dueToday,
      assigned_to_me: assignedToMe,
      blocked,
      high_priority: highPriority,
      in_progress: inProgress,
      upcoming_deadlines: upcomingDeadlines,
      active_projects: activeProjects,
      upcoming_milestones: upcomingMilestones,
      recent_activity: state.activityFeed.slice(0, 12),
    };
  }, [cfg, currentMember.id, state.activityFeed, state.projects, state.tasks, today]);

  const orderedSections = useMemo(() => {
    const base = state.dashboardLayout.length ? state.dashboardLayout : DEFAULT_DASHBOARD_LAYOUT;
    return [...base].filter((s) => s.visible).sort((a, b) => a.order - b.order);
  }, [state.dashboardLayout]);

  const completedStatusLabel =
    cfg.taskStatuses.find((s) => s.kind === "done")?.label ?? "Completed";

  async function toggleQuickComplete(task: ManagementTask) {
    const isDone = isTaskCompleted(task, cfg);
    const nextStatus = isDone
      ? (cfg.taskStatuses.find((s) => s.kind === "active")?.label ?? "To Do")
      : completedStatusLabel;
    await runAction("updateTask", { id: task.id, status: nextStatus });
  }

  function renderTaskRow(task: ManagementTask) {
    const assignee = state.users.find((u) => u.id === task.assigneeId);
    const project = state.projects.find((p) => p.id === task.projectId);
    const done = isTaskCompleted(task, cfg);
    const canToggle = can("manageTasks") || (can("editAssignedTasks") && (task.assigneeId === currentMember.id || task.createdBy === currentMember.id));
    const overdue = isTaskOverdue(task, cfg, today);

    return (
      <div className="mgmt-focus-row" key={task.id}>
        <button
          type="button"
          className={`mgmt-check-btn ${done ? "checked" : ""}`}
          disabled={!canToggle}
          title={done ? "Reopen task" : "Mark completed"}
          onClick={() => void toggleQuickComplete(task)}
        >
          <CheckCircle2 size={16} />
        </button>
        <button type="button" className="mgmt-focus-main" onClick={() => onOpenTask(task.id)}>
          <b>{task.title}</b>
          <small>
            {project ? `${project.name} · ` : ""}
            {task.category}
            {task.deadline ? ` · Due ${formatDate(task.deadline)}` : " · No deadline"}
            {overdue ? " (Overdue)" : ""}
          </small>
        </button>
        <div className="mgmt-focus-badges">
          <BadgePill label={task.priority} color={priorityColor(task.priority, cfg)} />
          <BadgePill label={task.status} color={statusColor(task.status, cfg.taskStatuses)} />
          <MgmtAvatar user={assignee} size="sm" />
        </div>
      </div>
    );
  }

  function renderSectionCard(pref: DashboardSectionPref) {
    const id: DashboardSectionId = pref.id;

    if (id === "active_projects") {
      const list = sectionsData.active_projects;
      return (
        <div className="panel mgmt-dash-card" key={id}>
          <div className="panel-head">
            <div>
              <h2><FolderKanban size={15} /> {pref.label}</h2>
              <p>{list.length} ongoing initiatives</p>
            </div>
            <Button size="sm" onClick={() => onJumpTab("projects")}>All projects</Button>
          </div>
          <div className="panel-body mgmt-dash-body">
            {list.length === 0 ? (
              <div className="mgmt-muted-empty">No active projects right now.</div>
            ) : (
              list.map((proj) => {
                const prog = getProjectProgress(proj, state.tasks, cfg, today);
                const owner = state.users.find((u) => u.id === proj.ownerId);
                return (
                  <button type="button" className="mgmt-proj-mini" key={proj.id} onClick={() => onOpenProject(proj.id)}>
                    <div className="mgmt-proj-mini-top">
                      <b>{proj.name}</b>
                      <BadgePill label={proj.status} color={statusColor(proj.status, cfg.projectStatuses)} />
                    </div>
                    <div className="mgmt-progress-track">
                      <div className="mgmt-progress-fill" style={{ width: `${prog.percent}%` }} />
                    </div>
                    <div className="mgmt-proj-mini-meta">
                      <span>{prog.percent}% ({prog.completed}/{prog.total} tasks)</span>
                      <span>
                        {prog.overdue > 0 && <em className="mgmt-warn-text">{prog.overdue} overdue · </em>}
                        {prog.blocked > 0 && <em className="mgmt-danger-text">{prog.blocked} blocked · </em>}
                        Owner: {owner?.name ?? "Unassigned"}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      );
    }

    if (id === "upcoming_milestones") {
      const list = sectionsData.upcoming_milestones;
      return (
        <div className="panel mgmt-dash-card" key={id}>
          <div className="panel-head">
            <div>
              <h2><Flag size={15} /> {pref.label}</h2>
              <p>{list.length} pending milestones</p>
            </div>
            <Button size="sm" onClick={() => onJumpTab("calendar")}>Calendar</Button>
          </div>
          <div className="panel-body mgmt-dash-body">
            {list.length === 0 ? (
              <div className="mgmt-muted-empty">No upcoming milestones scheduled.</div>
            ) : (
              list.slice(0, 6).map((ms) => {
                const owner = state.users.find((u) => u.id === ms.ownerId);
                return (
                  <button type="button" className="mgmt-focus-row" key={ms.id} onClick={() => onOpenProject(ms.projectId)}>
                    <div className="mgmt-focus-main">
                      <b>{ms.title}</b>
                      <small>{ms.projectName} · {ms.dueDate ? formatDate(ms.dueDate) : "TBD"}</small>
                    </div>
                    <div className="mgmt-focus-badges">
                      <BadgePill
                        label={ms.status}
                        color={ms.status === "At Risk" ? "#D97706" : "#2563EB"}
                      />
                      <MgmtAvatar user={owner} size="sm" />
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      );
    }

    if (id === "recent_activity") {
      const list = sectionsData.recent_activity;
      return (
        <div className="panel mgmt-dash-card" key={id}>
          <div className="panel-head">
            <div>
              <h2>{pref.label}</h2>
              <p>Latest team updates across tasks and projects</p>
            </div>
          </div>
          <div className="panel-body mgmt-dash-body">
            {list.length === 0 ? (
              <div className="mgmt-muted-empty">No recent activity yet.</div>
            ) : (
              list.slice(0, 8).map((item) => {
                const actor = state.users.find((u) => u.id === item.actorId);
                return (
                  <div className="mgmt-activity-mini" key={item.id}>
                    <MgmtAvatar user={actor} size="sm" />
                    <div>
                      <b>{actor?.name ?? "Team"}</b> <span>{item.action}</span>
                      {item.entityTitle && <> on <em>{item.entityTitle}</em></>}
                      {item.detail && <small>{item.detail}</small>}
                    </div>
                    <time>{formatTime(item.createdAt)}</time>
                  </div>
                );
              })
            )}
          </div>
        </div>
      );
    }

    const tasks = sectionsData[id] as ManagementTask[];
    return (
      <div className="panel mgmt-dash-card" key={id}>
        <div className="panel-head">
          <div>
            <h2>{pref.label}</h2>
            <p>{tasks.length} {tasks.length === 1 ? "task" : "tasks"}</p>
          </div>
          <Button size="sm" onClick={() => onJumpTab("tasks")}>Open board</Button>
        </div>
        <div className="panel-body mgmt-dash-body">
          {tasks.length === 0 ? (
            <div className="mgmt-muted-empty">All clear in this queue.</div>
          ) : (
            tasks.slice(0, 7).map(renderTaskRow)
          )}
        </div>
      </div>
    );
  }

  function moveSection(index: number, delta: -1 | 1) {
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= draftLayout.length) return;
    const copy = [...draftLayout].sort((a, b) => a.order - b.order);
    const [moved] = copy.splice(index, 1);
    copy.splice(nextIndex, 0, moved);
    setDraftLayout(copy.map((item, idx) => ({ ...item, order: idx })));
  }

  async function saveLayout() {
    await runAction("updateDashboardLayout", { layout: draftLayout });
    setShowCustomize(false);
  }

  return (
    <div className="mgmt-dash">
      <div className="mgmt-attention-bar">
        <div className="mgmt-attention-copy">
          <b>Daily Focus for {currentMember.name}</b>
          <span>
            {sectionsData.overdue.length > 0 ? (
              <><AlertTriangle size={14} className="mgmt-danger-icon" /> {sectionsData.overdue.length} overdue</>
            ) : "0 overdue"}
            {" · "}
            {sectionsData.due_today.length} due today
            {" · "}
            {sectionsData.blocked.length > 0 ? (
              <><XOctagon size={14} className="mgmt-warn-icon" /> {sectionsData.blocked.length} blocked</>
            ) : "0 blocked"}
            {" · "}
            <Clock size={14} /> {sectionsData.assigned_to_me.length} assigned to you
          </span>
        </div>
        <div className="mgmt-attention-actions">
          {can("editAssignedTasks") && (
            <Button size="sm" variant="primary" onClick={onNewTask}>Quick add task</Button>
          )}
          <Button
            size="sm"
            icon={<SlidersHorizontal size={13} />}
            onClick={() => {
              setDraftLayout([...state.dashboardLayout].sort((a, b) => a.order - b.order));
              setShowCustomize(true);
            }}
          >
            Customize dashboard
          </Button>
        </div>
      </div>

      <div className="mgmt-dash-grid">
        {orderedSections.map(renderSectionCard)}
      </div>

      {showCustomize && (
        <Modal
          title="Customize your Focus Dashboard"
          description="Show, hide, or rearrange sections so your dashboard highlights what matters most to your role."
          onClose={() => setShowCustomize(false)}
        >
          <div className="mgmt-layout-editor">
            {[...draftLayout].sort((a, b) => a.order - b.order).map((sec, idx, arr) => (
              <div className="mgmt-layout-row" key={sec.id}>
                <button
                  type="button"
                  className={`mgmt-vis-btn ${sec.visible ? "on" : ""}`}
                  onClick={() =>
                    setDraftLayout((prev) =>
                      prev.map((item) => (item.id === sec.id ? { ...item, visible: !item.visible } : item)),
                    )
                  }
                >
                  {sec.visible ? <Eye size={14} /> : <EyeOff size={14} />}
                  <span>{sec.label}</span>
                </button>
                <div className="mgmt-layout-arrows">
                  <Button size="sm" disabled={idx === 0} icon={<ArrowUp size={13} />} onClick={() => moveSection(idx, -1)} />
                  <Button size="sm" disabled={idx === arr.length - 1} icon={<ArrowDown size={13} />} onClick={() => moveSection(idx, 1)} />
                </div>
              </div>
            ))}
          </div>
          <div className="modal-actions">
            <Button
              type="button"
              onClick={() => setDraftLayout(DEFAULT_DASHBOARD_LAYOUT)}
            >
              Reset defaults
            </Button>
            <Button type="button" onClick={() => setShowCustomize(false)}>Cancel</Button>
            <Button type="button" variant="primary" onClick={() => void saveLayout()}>Save layout</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
