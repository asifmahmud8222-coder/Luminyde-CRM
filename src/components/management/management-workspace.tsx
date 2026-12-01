"use client";

import { useState } from "react";
import {
  Bell,
  Bookmark,
  Bug,
  CalendarDays,
  CheckSquare2,
  Copy,
  Database,
  FolderKanban,
  LayoutDashboard,
  Lightbulb,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  UsersRound,
} from "lucide-react";
import { CalendarView } from "@/components/management/calendar-view";
import { CustomizeView } from "@/components/management/customize-view";
import { DashboardView } from "@/components/management/dashboard-view";
import { FeedbackView } from "@/components/management/feedback-view";
import { ManagementProvider, useManagement } from "@/components/management/management-provider";
import { ProjectDetailModal } from "@/components/management/project-detail-modal";
import { ProjectsView } from "@/components/management/projects-view";
import { RoadmapView } from "@/components/management/roadmap-view";
import { NotificationsModal, UniversalSearchModal } from "@/components/management/search-and-notifications";
import { TaskDetailModal } from "@/components/management/task-detail-modal";
import { INITIAL_TASK_FILTERS, TasksView, type TaskFilterState } from "@/components/management/tasks-view";
import { TeamView } from "@/components/management/team-view";
import { Button, PageHeader, Select } from "@/components/ui";
import { MANAGEMENT_ROLE_LABELS } from "@/lib/management-permissions";
import type { ManagementSavedView, ManagementTab, ManagementTemplate } from "@/lib/management-types";
import { isTaskBlocked, isTaskOverdue, todayDateKey } from "@/lib/management-utils";

const MGMT_TABS: { id: ManagementTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "dashboard", label: "My Focus", icon: LayoutDashboard },
  { id: "tasks", label: "Tasks", icon: CheckSquare2 },
  { id: "projects", label: "Projects", icon: FolderKanban },
  { id: "roadmap", label: "Ideas & Roadmap", icon: Lightbulb },
  { id: "feedback", label: "Bugs & Feedback", icon: Bug },
  { id: "calendar", label: "Calendar", icon: CalendarDays },
  { id: "team", label: "Team & Roles", icon: UsersRound },
  { id: "customize", label: "Templates & Setup", icon: SlidersHorizontal },
];

function ManagementWorkspaceInner() {
  const { state, currentMember, loading, error, clearError, runAction, can } = useManagement();
  const [activeTab, setActiveTab] = useState<ManagementTab>("dashboard");
  const [taskFilters, setTaskFilters] = useState<TaskFilterState>(INITIAL_TASK_FILTERS);
  const [projectStatusFilter, setProjectStatusFilter] = useState("");
  const [calendarEventPreset, setCalendarEventPreset] = useState<string | undefined>(undefined);

  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const [newTaskPreset, setNewTaskPreset] = useState<{ deadline?: string; projectId?: string; template?: ManagementTemplate | null } | null>(null);

  const [openProjectId, setOpenProjectId] = useState<string | null>(null);
  const [showNewProject, setShowNewProject] = useState(false);

  const [showSearch, setShowSearch] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [copiedSqlNotice, setCopiedSqlNotice] = useState(false);

  const today = todayDateKey();
  const unreadNotifs = state.notifications.filter(
    (n) =>
      (n.kind === "announcement" || n.recipientIds.length === 0 || n.recipientIds.includes(currentMember.id))
      && !n.readBy.includes(currentMember.id),
  ).length;
  const attentionAlerts =
    unreadNotifs
    + state.tasks.filter((t) => t.assigneeId === currentMember.id && isTaskOverdue(t, state.config, today)).length
    + state.tasks.filter((t) => isTaskBlocked(t, state.config)).length;

  const selectedTask = openTaskId ? state.tasks.find((t) => t.id === openTaskId) ?? null : null;
  const selectedProject = openProjectId ? state.projects.find((p) => p.id === openProjectId) ?? null : null;

  function applySavedView(view: ManagementSavedView) {
    if (view.scope === "tasks") {
      setTaskFilters({
        ...INITIAL_TASK_FILTERS,
        query: view.filters.query ?? "",
        assigneeId: view.filters.assigneeId ?? "",
        priority: view.filters.priority ?? "",
        status: view.filters.status ?? "",
        category: view.filters.category ?? "",
        projectId: view.filters.projectId ?? "",
        overdueOnly: Boolean(view.filters.overdueOnly),
        dueThisWeek: Boolean(view.filters.dueThisWeek),
        blockedOnly: Boolean(view.filters.blockedOnly),
        assignedToMe: Boolean(view.filters.assignedToMe),
        groupBy: view.filters.groupBy ?? "none",
        sortBy: view.filters.sortBy ?? "deadline",
        viewMode: view.filters.viewMode ?? "list",
      });
      setActiveTab("tasks");
    } else if (view.scope === "projects") {
      setProjectStatusFilter(view.filters.status ?? "");
      setActiveTab("projects");
    } else if (view.scope === "calendar") {
      setCalendarEventPreset(view.filters.category);
      setActiveTab("calendar");
    } else if (view.scope === "feedback") {
      setActiveTab("feedback");
    } else if (view.scope === "roadmap") {
      setActiveTab("roadmap");
    }
  }

  function handleUseTemplate(tpl: ManagementTemplate) {
    if (tpl.kind === "project" && can("manageProjects")) {
      setShowNewProject(true);
      return;
    }
    setNewTaskPreset({ template: tpl });
  }

  return (
    <div className="mgmt-shell">
      <PageHeader
        eyebrow={`FitKhata Operations · ${MANAGEMENT_ROLE_LABELS[currentMember.managementRole]}`}
        title="Management"
        description="Plan initiatives, organize team tasks, triage bugs and ideas, manage workloads, and customize workflows."
        actions={
          <div className="mgmt-header-actions">
            <Button size="sm" icon={<Search size={14} />} onClick={() => setShowSearch(true)}>
              Search all
            </Button>
            <Button
              size="sm"
              icon={<Bell size={14} />}
              onClick={() => setShowNotifications(true)}
            >
              Alerts {attentionAlerts > 0 && <span className="mgmt-alert-badge">{attentionAlerts}</span>}
            </Button>
            <div className="mgmt-saved-views-picker">
              <Bookmark size={14} />
              <Select
                aria-label="Apply saved view"
                defaultValue=""
                onChange={(e) => {
                  const found = state.savedViews.find((v) => v.id === e.target.value);
                  if (found) applySavedView(found);
                  e.target.value = "";
                }}
              >
                <option value="">Saved views…</option>
                {state.savedViews.map((v) => (
                  <option key={v.id} value={v.id}>{v.name}</option>
                ))}
              </Select>
            </div>
            {can("editAssignedTasks") && (
              <Button size="sm" variant="primary" icon={<Plus size={14} />} onClick={() => setNewTaskPreset({})}>
                New task
              </Button>
            )}
          </div>
        }
      />

      {!state.schemaReady && (
        <div className="mgmt-schema-banner" role="status">
          <Database size={16} />
          <div>
            <b>Preview Mode:</b> Changes are currently saved in this browser. To persist Management data across your team in Supabase, run{" "}
            <code>supabase/migrations/0009_management_workspace.sql</code> in the Supabase SQL Editor.
          </div>
          <Button
            size="sm"
            icon={<Copy size={12} />}
            onClick={() => {
              void navigator.clipboard?.writeText("supabase/migrations/0009_management_workspace.sql").then(() => setCopiedSqlNotice(true)).catch(() => undefined);
            }}
          >
            {copiedSqlNotice ? "Copied path" : "Copy migration path"}
          </Button>
        </div>
      )}

      {error && (
        <div className="settings-error" style={{ margin: "0 0 14px" }}>
          <span>{error}</span>
          <button type="button" style={{ marginLeft: "auto", border: 0, background: "transparent", fontWeight: 700, cursor: "pointer" }} onClick={clearError}>
            Dismiss
          </button>
        </div>
      )}

      {state.savedViews.length > 0 && (
        <div className="mgmt-saved-chips">
          <span className="mgmt-saved-label">Quick views:</span>
          {state.savedViews.map((v) => (
            <span className="mgmt-saved-chip" key={v.id}>
              <button type="button" onClick={() => applySavedView(v)}>{v.name}</button>
              {(!v.shared || can("manageWorkspace")) && !v.id.startsWith("view-") && (
                <button type="button" className="mgmt-saved-del" title="Remove view" onClick={() => void runAction("deleteView", { id: v.id })}>
                  <Trash2 size={11} />
                </button>
              )}
            </span>
          ))}
        </div>
      )}

      <nav className="mgmt-tab-bar" aria-label="Management sections">
        {MGMT_TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className={`mgmt-tab-btn ${activeTab === id ? "active" : ""}`}
            onClick={() => {
              if (id === "calendar") setCalendarEventPreset(undefined);
              setActiveTab(id);
            }}
          >
            <Icon size={15} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {loading ? (
        <div className="panel" style={{ padding: 36, textAlign: "center", color: "var(--muted)" }}>
          Loading FitKhata Management workspace…
        </div>
      ) : (
        <>
          {activeTab === "dashboard" && (
            <DashboardView
              onOpenTask={(id) => setOpenTaskId(id)}
              onOpenProject={(id) => setOpenProjectId(id)}
              onNewTask={() => setNewTaskPreset({})}
              onJumpTab={(t) => setActiveTab(t)}
            />
          )}
          {activeTab === "tasks" && (
            <TasksView
              filters={taskFilters}
              setFilters={setTaskFilters}
              onOpenTask={(id) => setOpenTaskId(id)}
              onNewTask={(preset) => setNewTaskPreset(preset ?? {})}
            />
          )}
          {activeTab === "projects" && (
            <ProjectsView
              statusFilter={projectStatusFilter}
              setStatusFilter={setProjectStatusFilter}
              onOpenProject={(id) => setOpenProjectId(id)}
              onNewProject={() => setShowNewProject(true)}
            />
          )}
          {activeTab === "roadmap" && (
            <RoadmapView
              onJumpTask={(id) => {
                setActiveTab("tasks");
                setOpenTaskId(id);
              }}
              onJumpProject={(id) => {
                setActiveTab("projects");
                setOpenProjectId(id);
              }}
            />
          )}
          {activeTab === "feedback" && (
            <FeedbackView
              onJumpTask={(id) => {
                setActiveTab("tasks");
                setOpenTaskId(id);
              }}
              onJumpRoadmap={() => setActiveTab("roadmap")}
            />
          )}
          {activeTab === "calendar" && (
            <CalendarView
              eventTypePreset={calendarEventPreset}
              onOpenTask={(id) => setOpenTaskId(id)}
              onOpenProject={(id) => setOpenProjectId(id)}
            />
          )}
          {activeTab === "team" && (
            <TeamView
              onOpenTask={(id) => setOpenTaskId(id)}
              onOpenProject={(id) => setOpenProjectId(id)}
            />
          )}
          {activeTab === "customize" && (
            <CustomizeView onUseTemplate={handleUseTemplate} />
          )}
        </>
      )}

      {(selectedTask || newTaskPreset) && (
        <TaskDetailModal
          task={selectedTask}
          initialProjectId={newTaskPreset?.projectId}
          initialDeadline={newTaskPreset?.deadline}
          initialTemplate={newTaskPreset?.template}
          onClose={() => {
            setOpenTaskId(null);
            setNewTaskPreset(null);
          }}
        />
      )}

      {(selectedProject || showNewProject) && (
        <ProjectDetailModal
          project={selectedProject}
          onClose={() => {
            setOpenProjectId(null);
            setShowNewProject(false);
          }}
          onOpenTask={(id) => setOpenTaskId(id)}
          onNewProjectTask={(projectId) => setNewTaskPreset({ projectId })}
        />
      )}

      {showSearch && (
        <UniversalSearchModal
          onClose={() => setShowSearch(false)}
          onSelectTask={(id) => setOpenTaskId(id)}
          onSelectProject={(id) => setOpenProjectId(id)}
          onJumpTab={(t) => setActiveTab(t)}
        />
      )}

      {showNotifications && (
        <NotificationsModal
          onClose={() => setShowNotifications(false)}
          onSelectTask={(id) => setOpenTaskId(id)}
          onSelectProject={(id) => setOpenProjectId(id)}
        />
      )}
    </div>
  );
}

export function ManagementWorkspace() {
  return (
    <ManagementProvider>
      <ManagementWorkspaceInner />
    </ManagementProvider>
  );
}
