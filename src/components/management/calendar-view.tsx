"use client";

import { useMemo, useState } from "react";
import { CalendarDays, Flag, Plus, Trash2 } from "lucide-react";
import { useManagement } from "@/components/management/management-provider";
import { BadgePill } from "@/components/management/shared";
import { Button, Input, Modal, Select, Textarea } from "@/components/ui";
import { formatDate } from "@/lib/format";
import type { CalendarEventType } from "@/lib/management-types";
import { priorityColor, statusColor, todayDateKey } from "@/lib/management-utils";

const EVENT_TYPES: CalendarEventType[] = ["Meeting", "Product Release", "Event", "Planned Activity", "Important Date"];

interface CalendarItem {
  id: string;
  sourceId: string;
  kind: "task" | "milestone" | "event";
  date: string;
  title: string;
  subtitle: string;
  color: string;
  projectId: string;
}

export function CalendarView({
  onOpenTask,
  onOpenProject,
  eventTypePreset,
}: {
  onOpenTask: (taskId: string) => void;
  onOpenProject: (projectId: string) => void;
  eventTypePreset?: string;
}) {
  const { state, runAction, can } = useManagement();
  const cfg = state.config;
  const today = todayDateKey();

  const [cursor, setCursor] = useState(() => new Date());
  const [projectFilter, setProjectFilter] = useState("");
  const [memberFilter, setMemberFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | "task" | "milestone" | "event">(eventTypePreset ? "event" : "all");
  const [showNewEvent, setShowNewEvent] = useState(false);

  const [evtTitle, setEvtTitle] = useState("");
  const [evtType, setEvtType] = useState<CalendarEventType>((eventTypePreset as CalendarEventType) || "Meeting");
  const [evtDate, setEvtDate] = useState(today);
  const [evtTime, setEvtTime] = useState("11:00");
  const [evtProject, setEvtProject] = useState("");
  const [evtDesc, setEvtDesc] = useState("");

  const items = useMemo<CalendarItem[]>(() => {
    const out: CalendarItem[] = [];

    if (kindFilter === "all" || kindFilter === "task") {
      for (const t of state.tasks) {
        if (!t.deadline) continue;
        if (projectFilter && t.projectId !== projectFilter) continue;
        if (memberFilter && t.assigneeId !== memberFilter) continue;
        if (categoryFilter && t.category !== categoryFilter) continue;
        if (priorityFilter && t.priority !== priorityFilter) continue;
        if (statusFilter && t.status !== statusFilter) continue;
        out.push({
          id: `cal-task-${t.id}`,
          sourceId: t.id,
          kind: "task",
          date: t.deadline,
          title: t.title,
          subtitle: `${t.category} · ${t.priority} · ${t.status}`,
          color: priorityColor(t.priority, cfg),
          projectId: t.projectId,
        });
      }
    }

    if (kindFilter === "all" || kindFilter === "milestone") {
      for (const p of state.projects) {
        if (projectFilter && p.id !== projectFilter) continue;
        for (const m of p.milestones) {
          if (!m.dueDate) continue;
          if (memberFilter && m.ownerId !== memberFilter) continue;
          if (statusFilter && m.status !== statusFilter) continue;
          out.push({
            id: `cal-ms-${m.id}`,
            sourceId: p.id,
            kind: "milestone",
            date: m.dueDate,
            title: `Milestone: ${m.title}`,
            subtitle: `${p.name} · ${m.status}`,
            color: m.status === "At Risk" ? "#D97706" : "#7C3AED",
            projectId: p.id,
          });
        }
      }
    }

    if (kindFilter === "all" || kindFilter === "event") {
      for (const e of state.events) {
        if (!e.date) continue;
        if (projectFilter && e.projectId !== projectFilter) continue;
        if (memberFilter && !e.participantIds.includes(memberFilter) && e.createdBy !== memberFilter) continue;
        if (eventTypePreset && e.eventType !== eventTypePreset) continue;
        out.push({
          id: `cal-evt-${e.id}`,
          sourceId: e.id,
          kind: "event",
          date: e.date,
          title: `${e.eventType}: ${e.title}`,
          subtitle: `${e.time}${e.description ? ` · ${e.description}` : ""}`,
          color: e.eventType === "Product Release" ? "#0F8E54" : "#2563EB",
          projectId: e.projectId,
        });
      }
    }

    return out.sort((a, b) => a.date.localeCompare(b.date));
  }, [categoryFilter, cfg, eventTypePreset, kindFilter, memberFilter, priorityFilter, projectFilter, state.events, state.projects, state.tasks, statusFilter]);

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const firstDay = new Date(year, month, 1);
  const startWeekday = firstDay.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = Array.from({ length: startWeekday }, () => null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  async function submitEvent(event: React.FormEvent) {
    event.preventDefault();
    await runAction("createEvent", {
      title: evtTitle,
      eventType: evtType,
      date: evtDate,
      time: evtTime,
      projectId: evtProject,
      description: evtDesc,
      participantIds: state.users.map((u) => u.id),
    });
    setEvtTitle("");
    setEvtDesc("");
    setShowNewEvent(false);
  }

  return (
    <div className="mgmt-cal-page">
      <div className="panel mgmt-filter-bar">
        <div className="mgmt-filter-grid">
          <Select value={kindFilter} onChange={(e) => setKindFilter(e.target.value as typeof kindFilter)}>
            <option value="all">All schedule items</option>
            <option value="task">Task deadlines</option>
            <option value="milestone">Project milestones</option>
            <option value="event">Meetings, releases & events</option>
          </Select>
          <Select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)}>
            <option value="">All projects</option>
            {state.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <Select value={memberFilter} onChange={(e) => setMemberFilter(e.target.value)}>
            <option value="">All team members</option>
            {state.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </Select>
          <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
            <option value="">All task categories</option>
            {cfg.taskCategories.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
          <Select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
            <option value="">All priorities</option>
            {cfg.priorityLevels.map((p) => <option key={p.id} value={p.label}>{p.label}</option>)}
          </Select>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All statuses</option>
            {cfg.taskStatuses.map((s) => <option key={s.id} value={s.label}>{s.label}</option>)}
          </Select>
        </div>
      </div>

      <div className="mgmt-cal-split">
        <div className="panel mgmt-cal-panel">
          <div className="panel-head">
            <h2><CalendarDays size={16} /> {firstDay.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</h2>
            <div className="mgmt-cal-nav">
              <Button size="sm" onClick={() => setCursor(new Date(year, month - 1, 1))}>Prev</Button>
              <Button size="sm" onClick={() => setCursor(new Date())}>Today</Button>
              <Button size="sm" onClick={() => setCursor(new Date(year, month + 1, 1))}>Next</Button>
              {can("commentAndDiscuss") && (
                <Button size="sm" variant="primary" icon={<Plus size={13} />} onClick={() => setShowNewEvent(true)}>Add event</Button>
              )}
            </div>
          </div>
          <div className="mgmt-cal-grid">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
              <div className="mgmt-cal-head" key={d}>{d}</div>
            ))}
            {cells.map((day, idx) => {
              if (!day) return <div className="mgmt-cal-cell empty" key={`c-${idx}`} />;
              const dateKey = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
              const dayItems = items.filter((item) => item.date === dateKey);
              return (
                <div className={`mgmt-cal-cell ${dateKey === today ? "today" : ""}`} key={dateKey}>
                  <div className="mgmt-cal-day-head">
                    <span>{day}</span>
                    {can("commentAndDiscuss") && (
                      <button type="button" className="mgmt-cal-add" onClick={() => { setEvtDate(dateKey); setShowNewEvent(true); }}>+</button>
                    )}
                  </div>
                  <div className="mgmt-cal-items">
                    {dayItems.map((it) => (
                      <button
                        key={it.id}
                        type="button"
                        className="mgmt-cal-pill"
                        style={{ borderLeftColor: it.color }}
                        onClick={() => {
                          if (it.kind === "task") onOpenTask(it.sourceId);
                          else if (it.kind === "milestone") onOpenProject(it.sourceId);
                        }}
                      >
                        {it.title}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <aside className="panel mgmt-cal-agenda">
          <div className="panel-head">
            <div>
              <h2>Upcoming schedule</h2>
              <p>{items.length} planned deadlines, milestones & events</p>
            </div>
          </div>
          <div className="panel-body mgmt-dash-body">
            {items.filter((i) => i.date >= today).slice(0, 15).map((it) => (
              <div className="mgmt-focus-row" key={it.id}>
                <div className="mgmt-focus-main" onClick={() => {
                  if (it.kind === "task") onOpenTask(it.sourceId);
                  else if (it.kind === "milestone") onOpenProject(it.sourceId);
                }}>
                  <b>{it.kind === "milestone" && <Flag size={12} style={{ marginRight: 4 }} />}{it.title}</b>
                  <small>{formatDate(it.date)} · {it.subtitle}</small>
                </div>
                <div className="mgmt-focus-badges">
                  <BadgePill label={it.kind} color={it.color} />
                  {it.kind === "event" && can("commentAndDiscuss") && (
                    <button
                      type="button"
                      className="icon-button"
                      aria-label="Remove event"
                      onClick={() => void runAction("deleteEvent", { id: it.sourceId })}
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>
            ))}
            {items.filter((i) => i.date >= today).length === 0 && (
              <div className="mgmt-muted-empty">No upcoming dates match these filters.</div>
            )}
          </div>
        </aside>
      </div>

      {showNewEvent && (
        <Modal title="Schedule meeting, release, or event" description="Add product releases, team syncs, or important dates to the central calendar." onClose={() => setShowNewEvent(false)}>
          <form className="form-grid" onSubmit={(e) => void submitEvent(e)}>
            <label className="form-field form-field-full">
              <span>Event title <b>*</b></span>
              <Input required value={evtTitle} onChange={(e) => setEvtTitle(e.target.value)} placeholder="e.g. Q1 App Release or Biweekly Sprint Sync" />
            </label>
            <label className="form-field">
              <span>Event type</span>
              <Select value={evtType} onChange={(e) => setEvtType(e.target.value as CalendarEventType)}>
                {EVENT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </Select>
            </label>
            <label className="form-field">
              <span>Related project</span>
              <Select value={evtProject} onChange={(e) => setEvtProject(e.target.value)}>
                <option value="">Workspace-wide</option>
                {state.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            </label>
            <label className="form-field">
              <span>Date</span>
              <Input type="date" required value={evtDate} onChange={(e) => setEvtDate(e.target.value)} />
            </label>
            <label className="form-field">
              <span>Time</span>
              <Input type="time" value={evtTime} onChange={(e) => setEvtTime(e.target.value)} />
            </label>
            <label className="form-field form-field-full">
              <span>Notes</span>
              <Textarea rows={2} value={evtDesc} onChange={(e) => setEvtDesc(e.target.value)} />
            </label>
            <div className="modal-actions form-field-full">
              <Button type="button" onClick={() => setShowNewEvent(false)}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={!evtTitle.trim()}>Add to calendar</Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
