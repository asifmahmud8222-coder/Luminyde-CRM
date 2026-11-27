"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { CalendarClock, Check, CheckCheck, CircleX, Clock3, Edit3, Plus } from "lucide-react";
import { useCRM } from "@/components/crm-provider";
import { TaskFormDialog } from "@/components/task-form-dialog";
import { Avatar, Button, EmptyState, PageHeader } from "@/components/ui";
import { formatDate, formatRelativeDay, formatTime, taskIsOverdue } from "@/lib/format";
import type { LeadTask } from "@/lib/types";

type TaskView = "Upcoming" | "Overdue" | "Completed" | "Cancelled" | "All";

export default function TasksPage() {
  const { users, leads, tasks, updateTask } = useCRM();
  const [view, setView] = useState<TaskView>("Upcoming");
  const [showForm, setShowForm] = useState(false);
  const [editingTask, setEditingTask] = useState<LeadTask | null>(null);
  const leadMap = new Map(leads.map((lead) => [lead.id, lead]));
  const counts: Record<TaskView, number> = {
    Upcoming: tasks.filter((task) => task.status === "Pending" && !taskIsOverdue(task)).length,
    Overdue: tasks.filter(taskIsOverdue).length,
    Completed: tasks.filter((task) => task.status === "Completed").length,
    Cancelled: tasks.filter((task) => task.status === "Cancelled").length,
    All: tasks.length,
  };
  const visible = useMemo(() => [...tasks].filter((task) => {
    if (view === "All") return true;
    if (view === "Upcoming") return task.status === "Pending" && !taskIsOverdue(task);
    if (view === "Overdue") return taskIsOverdue(task);
    return task.status === view;
  }).sort((a, b) => a.dueAt.localeCompare(b.dueAt)), [tasks, view]);
  const pendingCount = tasks.filter((task) => task.status === "Pending").length;

  async function setStatus(task: LeadTask, status: "Completed" | "Cancelled") {
    await updateTask(task.id, { status, completedAt: status === "Completed" ? new Date().toISOString() : null });
  }

  return <>
    <PageHeader eyebrow="Follow-up management" title="Tasks" description="Keep customer commitments visible and make sure every next step has an owner." actions={<Button variant="primary" icon={<Plus size={15} />} onClick={() => setShowForm(true)}>New task</Button>} />
    <div className="task-summary-row"><div className="task-summary"><span className="task-summary-icon"><CalendarClock size={16} /></span><span><b>{pendingCount} pending tasks</b><small>Across all team members</small></span></div><div className={`task-summary ${counts.Overdue ? "summary-alert" : ""}`}><span className="task-summary-icon"><Clock3 size={16} /></span><span><b>{counts.Overdue} overdue</b><small>{counts.Overdue ? "These follow-ups need attention" : "No overdue follow-ups"}</small></span></div><div className="task-summary"><span className="task-summary-icon"><CheckCheck size={16} /></span><span><b>{counts.Completed} completed</b><small>Customer actions closed</small></span></div></div>
    <div className="task-list-toolbar"><div className="task-tabs">{(["Upcoming", "Overdue", "Completed", "Cancelled", "All"] as TaskView[]).map((item) => <button key={item} className={`task-tab ${view === item ? "active" : ""}`} onClick={() => setView(item)}>{item}<span className="tab-count">{counts[item]}</span></button>)}</div><span className="result-count">Sorted by due date</span></div>
    {visible.length ? <div className="task-card-list">{visible.map((task) => { const lead = leadMap.get(task.leadId); const assignee = users.find((user) => user.id === task.assignedTo); return <div className="task-card" key={task.id}><button className={`task-check ${task.status === "Completed" ? "done" : ""}`} disabled={task.status !== "Pending"} onClick={() => void setStatus(task, "Completed")} aria-label={`Complete ${task.title}`}>{task.status === "Completed" ? <Check size={11} /> : null}</button><div className="task-card-main"><div className="task-card-top"><b>{task.title}</b><span className={`task-status ${task.status === "Completed" ? "status-completed" : task.status === "Cancelled" ? "status-cancelled" : ""}`}>{task.status}</span></div><p>{task.description || "No task description"}</p></div><div className="task-card-meta"><span><CalendarClock size={12} />{lead ? <Link href={`/leads/${lead.id}`}>{lead.name}{lead.company ? ` · ${lead.company}` : ""}</Link> : "Customer removed"}</span><span className={taskIsOverdue(task) ? "task-overdue-label" : ""}><Clock3 size={12} />{formatRelativeDay(task.dueAt)} · {formatTime(task.dueAt)}</span></div><span className="owner-cell"><Avatar name={assignee?.name ?? ""} color={assignee?.color} size="sm" />{assignee?.name ?? "Unassigned"}</span>{task.status === "Pending" && <><button className="icon-button task-edit" title="Edit task" onClick={() => setEditingTask(task)}><Edit3 size={14} /></button><button className="icon-button task-cancel" title="Cancel task" onClick={() => void setStatus(task, "Cancelled")}><CircleX size={15} /></button></>}</div>; })}</div> : <div className="panel"><EmptyState title={view === "Upcoming" ? "No upcoming tasks" : `No ${view.toLowerCase()} tasks`} description={view === "Upcoming" ? "Schedule a follow-up to keep the next customer conversation moving." : "Tasks in this view will appear here when they match the selected status."} action={view === "Upcoming" ? <Button variant="primary" icon={<Plus size={14} />} onClick={() => setShowForm(true)}>Create a task</Button> : undefined} /></div>}
    {showForm && <TaskFormDialog onClose={() => setShowForm(false)} />}
    {editingTask && <TaskFormDialog task={editingTask} onClose={() => setEditingTask(null)} />}
  </>;
}
