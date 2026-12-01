"use client";

import { useMemo, useState } from "react";
import { BookmarkPlus, Calendar, Columns3, GanttChartSquare, List, Plus, Search } from "lucide-react";
import { useManagement } from "@/components/management/management-provider";
import { BadgePill, MgmtAvatar } from "@/components/management/shared";
import { Button, EmptyState, Input, Modal, Select } from "@/components/ui";
import { formatDate } from "@/lib/format";
import type { ManagementSavedView, ManagementTask, TaskGroupBy, TaskSortBy, TaskViewMode } from "@/lib/management-types";
import {
  addDaysDateKey,
  isTaskBlocked,
  isTaskCompleted,
  isTaskDueWithinDays,
  isTaskOverdue,
  priorityColor,
  priorityWeight,
  statusColor,
  todayDateKey,
} from "@/lib/management-utils";

export interface TaskFilterState {
  query: string;
  status: string;
  priority: string;
  assigneeId: string;
  projectId: string;
  category: string;
  tag: string;
  overdueOnly: boolean;
  dueThisWeek: boolean;
  blockedOnly: boolean;
  assignedToMe: boolean;
  groupBy: TaskGroupBy;
  sortBy: TaskSortBy;
  viewMode: TaskViewMode;
}

export const INITIAL_TASK_FILTERS: TaskFilterState = {
  query: "",
  status: "",
  priority: "",
  assigneeId: "",
  projectId: "",
  category: "",
  tag: "",
  overdueOnly: false,
  dueThisWeek: false,
  blockedOnly: false,
  assignedToMe: false,
  groupBy: "none",
  sortBy: "deadline",
  viewMode: "list",
};

export function TasksView({
  filters,
  setFilters,
  onOpenTask,
  onNewTask,
}: {
  filters: TaskFilterState;
  setFilters: React.Dispatch<React.SetStateAction<TaskFilterState>>;
  onOpenTask: (taskId: string) => void;
  onNewTask: (preset?: { deadline?: string; projectId?: string }) => void;
}) {
  const { state, currentMember, runAction, can } = useManagement();
  const cfg = state.config;
  const today = todayDateKey();

  const [dragTaskId, setDragTaskId] = useState<string | null>(null);
  const [showSaveView, setShowSaveView] = useState(false);
  const [viewName, setViewName] = useState("");
  const [shareView, setShareView] = useState(false);
  const [calendarCursor, setCalendarCursor] = useState(() => new Date());

  const filteredTasks = useMemo(() => {
    const q = filters.query.trim().toLowerCase();
    const list = state.tasks.filter((t) => {
      if (q) {
        const hay = `${t.title} ${t.description} ${t.category} ${t.tags.join(" ")} ${t.completionCriteria}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filters.status && t.status !== filters.status) return false;
      if (filters.priority && t.priority !== filters.priority) return false;
      if (filters.assigneeId && t.assigneeId !== filters.assigneeId) return false;
      if (filters.projectId && t.projectId !== filters.projectId) return false;
      if (filters.category && t.category !== filters.category) return false;
      if (filters.tag && !t.tags.includes(filters.tag)) return false;
      if (filters.assignedToMe && t.assigneeId !== currentMember.id) return false;
      if (filters.overdueOnly && !isTaskOverdue(t, cfg, today)) return false;
      if (filters.dueThisWeek && !isTaskDueWithinDays(t, 7, cfg, today)) return false;
      if (filters.blockedOnly && !isTaskBlocked(t, cfg)) return false;
      return true;
    });

    return [...list].sort((a, b) => {
      if (filters.sortBy === "priority") {
        return priorityWeight(b.priority, cfg) - priorityWeight(a.priority, cfg);
      }
      if (filters.sortBy === "title") return a.title.localeCompare(b.title);
      if (filters.sortBy === "status") return a.status.localeCompare(b.status);
      if (filters.sortBy === "updatedAt") return b.updatedAt.localeCompare(a.updatedAt);
      return (a.deadline || "9999-99-99").localeCompare(b.deadline || "9999-99-99");
    });
  }, [cfg, currentMember.id, filters, state.tasks, today]);

  const groupedTasks = useMemo(() => {
    if (filters.groupBy === "none") return [{ key: "all", label: `All matching tasks (${filteredTasks.length})`, items: filteredTasks }];
    const groups = new Map<string, ManagementTask[]>();
    for (const task of filteredTasks) {
      let label = "Unassigned";
      if (filters.groupBy === "status") label = task.status;
      else if (filters.groupBy === "priority") label = task.priority;
      else if (filters.groupBy === "category") label = task.category;
      else if (filters.groupBy === "assignee") label = state.users.find((u) => u.id === task.assigneeId)?.name ?? "Unassigned";
      else if (filters.groupBy === "project") label = state.projects.find((p) => p.id === task.projectId)?.name ?? "No Project";
      groups.set(label, [...(groups.get(label) ?? []), task]);
    }
    return Array.from(groups.entries()).map(([label, items]) => ({ key: label, label: `${label} (${items.length})`, items }));
  }, [filteredTasks, filters.groupBy, state.projects, state.users]);

  async function saveCustomView(event: React.FormEvent) {
    event.preventDefault();
    if (!viewName.trim()) return;
    await runAction("saveView", {
      name: viewName.trim(),
      scope: "tasks",
      shared: shareView,
      filters: filters as unknown as ManagementSavedView["filters"],
    });
    setViewName("");
    setShowSaveView(false);
  }

  async function quickStatusChange(task: ManagementTask, status: string) {
    await runAction("updateTask", { id: task.id, status });
  }

  function renderCalendarGrid() {
    const year = calendarCursor.getFullYear();
    const month = calendarCursor.getMonth();
    const firstDay = new Date(year, month, 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: (number | null)[] = Array.from({ length: startWeekday }, () => null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);

    return (
      <div className="panel mgmt-cal-panel">
        <div className="panel-head">
          <h2>{firstDay.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</h2>
          <div className="mgmt-cal-nav">
            <Button size="sm" onClick={() => setCalendarCursor(new Date(year, month - 1, 1))}>Prev</Button>
            <Button size="sm" onClick={() => setCalendarCursor(new Date())}>Today</Button>
            <Button size="sm" onClick={() => setCalendarCursor(new Date(year, month + 1, 1))}>Next</Button>
          </div>
        </div>
        <div className="mgmt-cal-grid">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
            <div className="mgmt-cal-head" key={d}>{d}</div>
          ))}
          {cells.map((day, i) => {
            if (!day) return <div className="mgmt-cal-cell empty" key={`empty-${i}`} />;
            const dateKey = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
            const dayTasks = filteredTasks.filter((t) => t.deadline === dateKey || (!t.deadline && t.startDate === dateKey));
            return (
              <div className={`mgmt-cal-cell ${dateKey === today ? "today" : ""}`} key={dateKey}>
                <div className="mgmt-cal-day-head">
                  <span>{day}</span>
                  {can("editAssignedTasks") && (
                    <button type="button" className="mgmt-cal-add" title="Add task for this day" onClick={() => onNewTask({ deadline: dateKey })}>+</button>
                  )}
                </div>
                <div className="mgmt-cal-items">
                  {dayTasks.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className="mgmt-cal-pill"
                      style={{ borderLeftColor: priorityColor(t.priority, cfg) }}
                      onClick={() => onOpenTask(t.id)}
                    >
                      {t.title}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  function renderTimeline() {
    const startWindow = addDaysDateKey(today, -7);
    const totalDays = 35;
    const days = Array.from({ length: totalDays }, (_, i) => addDaysDateKey(startWindow, i));
    return (
      <div className="panel mgmt-timeline-panel">
        <div className="panel-head">
          <div>
            <h2>Task Timeline ({formatDate(days[0])} – {formatDate(days[days.length - 1])})</h2>
            <p>Visual 5-week schedule from start date to deadline</p>
          </div>
        </div>
        <div className="mgmt-timeline-scroll">
          {filteredTasks.length === 0 ? (
            <div className="mgmt-muted-empty" style={{ padding: 24 }}>No matching tasks for this timeline.</div>
          ) : (
            filteredTasks.map((t) => {
              const s = t.startDate || t.deadline || today;
              const e = t.deadline && t.deadline >= s ? t.deadline : s;
              const startIdx = Math.max(0, Math.min(totalDays - 1, days.findIndex((d) => d >= s)));
              const endIdx = Math.max(startIdx, Math.min(totalDays - 1, days.findIndex((d) => d >= e) === -1 ? totalDays - 1 : days.findIndex((d) => d >= e)));
              const leftPct = (startIdx / totalDays) * 100;
              const widthPct = Math.max(4, ((endIdx - startIdx + 1) / totalDays) * 100);
              const barColor = isTaskOverdue(t, cfg, today) ? "#DC2626" : statusColor(t.status, cfg.taskStatuses);

              return (
                <div className="mgmt-timeline-row" key={t.id}>
                  <button type="button" className="mgmt-timeline-label" onClick={() => onOpenTask(t.id)}>
                    <b>{t.title}</b>
                    <small>{t.status} · {t.deadline ? formatDate(t.deadline) : "No deadline"}</small>
                  </button>
                  <div className="mgmt-timeline-track">
                    <button
                      type="button"
                      className="mgmt-timeline-bar"
                      style={{ left: `${leftPct}%`, width: `${widthPct}%`, backgroundColor: barColor }}
                      onClick={() => onOpenTask(t.id)}
                    >
                      {t.priority} · {t.title}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mgmt-tasks-wrap">
      <div className="mgmt-tasks-top">
        <div className="task-tabs" role="tablist" aria-label="Task view mode">
          <button type="button" className={`task-tab ${filters.viewMode === "list" ? "active" : ""}`} onClick={() => setFilters((f) => ({ ...f, viewMode: "list" }))}>
            <List size={14} /> List
          </button>
          <button type="button" className={`task-tab ${filters.viewMode === "kanban" ? "active" : ""}`} onClick={() => setFilters((f) => ({ ...f, viewMode: "kanban" }))}>
            <Columns3 size={14} /> Kanban
          </button>
          <button type="button" className={`task-tab ${filters.viewMode === "calendar" ? "active" : ""}`} onClick={() => setFilters((f) => ({ ...f, viewMode: "calendar" }))}>
            <Calendar size={14} /> Calendar
          </button>
          <button type="button" className={`task-tab ${filters.viewMode === "timeline" ? "active" : ""}`} onClick={() => setFilters((f) => ({ ...f, viewMode: "timeline" }))}>
            <GanttChartSquare size={14} /> Timeline
          </button>
        </div>
        <div className="mgmt-tasks-top-actions">
          <Button size="sm" icon={<BookmarkPlus size={13} />} onClick={() => setShowSaveView(true)}>Save view</Button>
          {can("editAssignedTasks") && (
            <Button size="sm" variant="primary" icon={<Plus size={14} />} onClick={() => onNewTask()}>New task</Button>
          )}
        </div>
      </div>

      <div className="panel mgmt-filter-bar">
        <div className="mgmt-filter-grid">
          <div className="filter-search">
            <Search size={15} />
            <Input
              value={filters.query}
              onChange={(e) => setFilters((f) => ({ ...f, query: e.target.value }))}
              placeholder="Search tasks, tags, descriptions…"
            />
          </div>
          <Select value={filters.status} onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}>
            <option value="">All statuses</option>
            {cfg.taskStatuses.map((s) => <option key={s.id} value={s.label}>{s.label}</option>)}
          </Select>
          <Select value={filters.priority} onChange={(e) => setFilters((f) => ({ ...f, priority: e.target.value }))}>
            <option value="">All priorities</option>
            {cfg.priorityLevels.map((p) => <option key={p.id} value={p.label}>{p.label}</option>)}
          </Select>
          <Select value={filters.category} onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}>
            <option value="">All categories</option>
            {cfg.taskCategories.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
          <Select value={filters.assigneeId} onChange={(e) => setFilters((f) => ({ ...f, assigneeId: e.target.value }))}>
            <option value="">All assignees</option>
            {state.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </Select>
          <Select value={filters.projectId} onChange={(e) => setFilters((f) => ({ ...f, projectId: e.target.value }))}>
            <option value="">All projects</option>
            {state.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <Select value={filters.groupBy} onChange={(e) => setFilters((f) => ({ ...f, groupBy: e.target.value as TaskGroupBy }))}>
            <option value="none">Group: None</option>
            <option value="status">Group: Status</option>
            <option value="priority">Group: Priority</option>
            <option value="assignee">Group: Assignee</option>
            <option value="project">Group: Project</option>
            <option value="category">Group: Category</option>
          </Select>
          <Select value={filters.sortBy} onChange={(e) => setFilters((f) => ({ ...f, sortBy: e.target.value as TaskSortBy }))}>
            <option value="deadline">Sort: Deadline</option>
            <option value="priority">Sort: Priority</option>
            <option value="status">Sort: Status</option>
            <option value="updatedAt">Sort: Recently updated</option>
            <option value="title">Sort: Title</option>
          </Select>
        </div>
        <div className="mgmt-quick-flags">
          <label><input type="checkbox" checked={filters.assignedToMe} onChange={(e) => setFilters((f) => ({ ...f, assignedToMe: e.target.checked }))} /> Assigned to me</label>
          <label><input type="checkbox" checked={filters.overdueOnly} onChange={(e) => setFilters((f) => ({ ...f, overdueOnly: e.target.checked }))} /> Overdue only</label>
          <label><input type="checkbox" checked={filters.dueThisWeek} onChange={(e) => setFilters((f) => ({ ...f, dueThisWeek: e.target.checked }))} /> Due this week</label>
          <label><input type="checkbox" checked={filters.blockedOnly} onChange={(e) => setFilters((f) => ({ ...f, blockedOnly: e.target.checked }))} /> Blocked</label>
          <button type="button" className="mgmt-clear-filters" onClick={() => setFilters((f) => ({ ...INITIAL_TASK_FILTERS, viewMode: f.viewMode }))}>
            Reset filters
          </button>
        </div>
      </div>

      {filters.viewMode === "calendar" && renderCalendarGrid()}
      {filters.viewMode === "timeline" && renderTimeline()}

      {filters.viewMode === "kanban" && (
        <div className="mgmt-kanban-board">
          {cfg.taskStatuses.map((col) => {
            const colTasks = filteredTasks.filter((t) => t.status === col.label);
            return (
              <div
                key={col.id}
                className="mgmt-kanban-col"
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragTaskId) {
                    const target = state.tasks.find((t) => t.id === dragTaskId);
                    if (target && target.status !== col.label) void quickStatusChange(target, col.label);
                    setDragTaskId(null);
                  }
                }}
              >
                <div className="mgmt-kanban-head" style={{ borderTopColor: col.color }}>
                  <b>{col.label}</b>
                  <span>{colTasks.length}</span>
                </div>
                <div className="mgmt-kanban-cards">
                  {colTasks.map((t) => {
                    const assignee = state.users.find((u) => u.id === t.assigneeId);
                    const proj = state.projects.find((p) => p.id === t.projectId);
                    const doneChecks = t.checklist.filter((c) => c.done).length;
                    return (
                      <div
                        key={t.id}
                        draggable={can("manageTasks") || (can("editAssignedTasks") && (t.assigneeId === currentMember.id || t.createdBy === currentMember.id))}
                        onDragStart={() => setDragTaskId(t.id)}
                        className="mgmt-kanban-card"
                      >
                        <div className="mgmt-kanban-card-top">
                          <BadgePill label={t.priority} color={priorityColor(t.priority, cfg)} />
                          <span className="mgmt-cat-mini">{t.category}</span>
                        </div>
                        <button type="button" className="mgmt-kanban-title" onClick={() => onOpenTask(t.id)}>{t.title}</button>
                        {proj && <small className="mgmt-kanban-proj">{proj.name}</small>}
                        <div className="mgmt-kanban-foot">
                          <span>{t.deadline ? formatDate(t.deadline) : "No date"}{t.checklist.length ? ` · ${doneChecks}/${t.checklist.length}` : ""}</span>
                          <MgmtAvatar user={assignee} size="sm" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {filters.viewMode === "list" && (
        filteredTasks.length === 0 ? (
          <EmptyState
            title="No tasks match these filters"
            description="Try adjusting your filters or create a new task to get started."
            action={can("editAssignedTasks") ? <Button variant="primary" onClick={() => onNewTask()}>Create task</Button> : undefined}
          />
        ) : (
          groupedTasks.map((group) => (
            <div className="panel mgmt-table-panel" key={group.key}>
              {filters.groupBy !== "none" && <div className="panel-head"><h2>{group.label}</h2></div>}
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Task</th>
                      <th>Category & Tags</th>
                      <th>Project</th>
                      <th>Assignee</th>
                      <th>Priority</th>
                      <th>Status</th>
                      <th>Deadline</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.items.map((t) => {
                      const assignee = state.users.find((u) => u.id === t.assigneeId);
                      const proj = state.projects.find((p) => p.id === t.projectId);
                      const overdue = isTaskOverdue(t, cfg, today);
                      const rowCanEdit = can("manageTasks") || (can("editAssignedTasks") && (t.assigneeId === currentMember.id || t.createdBy === currentMember.id));
                      return (
                        <tr key={t.id}>
                          <td>
                            <button type="button" className="mgmt-link-btn" onClick={() => onOpenTask(t.id)}>
                              <b className={isTaskCompleted(t, cfg) ? "mgmt-strike" : ""}>{t.title}</b>
                            </button>
                            {t.checklist.length > 0 && (
                              <small style={{ display: "block", color: "var(--muted-2)" }}>
                                {t.checklist.filter((c) => c.done).length}/{t.checklist.length} subtasks · {t.comments.length} comments
                              </small>
                            )}
                          </td>
                          <td>
                            <div>{t.category}</div>
                            {t.tags.length > 0 && <small style={{ color: "var(--muted-2)" }}>{t.tags.join(", ")}</small>}
                          </td>
                          <td>{proj?.name ?? "—"}</td>
                          <td>
                            <div className="mgmt-assignee-cell">
                              <MgmtAvatar user={assignee} size="sm" />
                              <span>{assignee?.name ?? "Unassigned"}</span>
                            </div>
                          </td>
                          <td><BadgePill label={t.priority} color={priorityColor(t.priority, cfg)} /></td>
                          <td>
                            {rowCanEdit ? (
                              <Select className="stage-select" value={t.status} onChange={(e) => void quickStatusChange(t, e.target.value)}>
                                {cfg.taskStatuses.map((s) => <option key={s.id} value={s.label}>{s.label}</option>)}
                              </Select>
                            ) : (
                              <BadgePill label={t.status} color={statusColor(t.status, cfg.taskStatuses)} />
                            )}
                          </td>
                          <td className={overdue ? "mgmt-danger-text" : ""}>
                            {t.deadline ? formatDate(t.deadline) : "No deadline"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))
        )
      )}

      {showSaveView && (
        <Modal title="Save current filter view" description="Reopen this exact task filter, grouping, and view mode with one click." onClose={() => setShowSaveView(false)}>
          <form className="form-grid one-column" onSubmit={(e) => void saveCustomView(e)}>
            <label className="form-field">
              <span>View name</span>
              <Input required autoFocus value={viewName} onChange={(e) => setViewName(e.target.value)} placeholder="e.g. Critical Mobile Bugs" />
            </label>
            {can("manageWorkspace") && (
              <label className="checkbox-row">
                <input type="checkbox" checked={shareView} onChange={(e) => setShareView(e.target.checked)} />
                Share this saved view with the entire workspace
              </label>
            )}
            <div className="modal-actions">
              <Button type="button" onClick={() => setShowSaveView(false)}>Cancel</Button>
              <Button type="submit" variant="primary">Save view</Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
