"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ArrowUpRight, CalendarClock, Check, Clock3, Plus, Sparkles, Target, UsersRound } from "lucide-react";
import { useCRM } from "@/components/crm-provider";
import { Avatar, Button, PageHeader } from "@/components/ui";
import { formatDate, formatRelativeDay, formatTime, initials, stageClass, taskIsOverdue, userName } from "@/lib/format";
import { LEAD_STAGES } from "@/lib/seed";

export default function DashboardPage() {
  const router = useRouter();
  const { users, leads, tasks, comments, currentUser, updateTask } = useCRM();
  const pending = tasks.filter((task) => task.status === "Pending").sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const overdue = pending.filter(taskIsOverdue);
  const todayTasks = pending.filter((task) => formatRelativeDay(task.dueAt) === "Today");
  const newThisWeek = leads.filter((lead) => Date.now() - new Date(lead.createdAt).getTime() < 7 * 86400000).length;
  const wonCount = leads.filter((lead) => lead.stage === "Won").length;
  const openCount = leads.filter((lead) => !["Won", "Not Interested", "Lost"].includes(lead.stage)).length;
  const winRate = leads.length ? Math.round((wonCount / leads.length) * 100) : 0;
  const leadMap = new Map(leads.map((lead) => [lead.id, lead]));
  const stageCounts = LEAD_STAGES.map((stage) => ({ stage, count: leads.filter((lead) => lead.stage === stage).length }));
  const maxStage = Math.max(1, ...stageCounts.map((item) => item.count));
  const activity = [
    ...comments.map((comment) => ({ id: comment.id, kind: "comment" as const, date: comment.createdAt, text: comment.content, person: userName(users, comment.userId), lead: leadMap.get(comment.leadId) })),
    ...leads.filter((lead) => Date.now() - new Date(lead.createdAt).getTime() < 14 * 86400000).map((lead) => ({ id: `created-${lead.id}`, kind: "created" as const, date: lead.createdAt, text: "added a new lead", person: userName(users, lead.ownerId), lead })),
  ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  const recentLeads = [...leads].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 4);
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", hour: "numeric", hourCycle: "h23" }).format(new Date()));
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return <>
    <PageHeader eyebrow={formatDate(new Date(), { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" })} title={`${greeting}, ${currentUser.name}`} description="Here’s what’s happening across your customer pipeline today." actions={<Button icon={<ArrowUpRight size={15} />} onClick={() => router.push("/leads")}>View pipeline</Button>} />
    <section className="grid dashboard-stats">
      <StatCard label="Total leads" value={leads.length} foot={`${newThisWeek} added this week`} icon={<UsersRound size={16} />} />
      <StatCard label="Open pipeline" value={openCount} foot="Active across all stages" icon={<Target size={16} />} />
      <StatCard label="Conversion share" value={`${winRate}%`} foot={`${wonCount} won out of ${leads.length} leads`} icon={<Sparkles size={16} />} />
      <StatCard label="Follow-ups due" value={todayTasks.length + overdue.length} foot={overdue.length ? `${overdue.length} overdue · needs attention` : "On track for today"} icon={<CalendarClock size={16} />} alert={overdue.length > 0} />
    </section>

    <section className="grid dashboard-grid">
      <div className="panel">
        <div className="panel-head"><div><h2>Pipeline overview</h2><p>Lead distribution by current stage</p></div><Link className="text-link" href="/leads">See all leads <ArrowRight size={12} style={{ verticalAlign: "-2px" }} /></Link></div>
        <div className="panel-body"><div className="stage-chart">{stageCounts.map(({ stage, count }) => <div className="stage-row" key={stage}><div className="stage-row-label"><i className={`stage-dot ${stageClass[stage]}`} style={{ background: `var(--stage-color)` }} />{stage}</div><div className="stage-track"><div className={`stage-fill ${stageClass[stage]}`} style={{ width: `${Math.max(2, (count / maxStage) * 100)}%`, background: "var(--stage-color)" }} /></div><div className="stage-count">{count}</div></div>)}</div></div>
      </div>
      <div className="panel">
        <div className="panel-head"><div><h2>My follow-ups</h2><p>{pending.filter((task) => task.assignedTo === currentUser.id).length} pending tasks assigned to you</p></div><Link className="text-link" href="/tasks">Open tasks <ArrowRight size={12} style={{ verticalAlign: "-2px" }} /></Link></div>
        <div className="panel-body"><div className="task-list">{pending.filter((task) => task.assignedTo === currentUser.id).slice(0, 4).map((task) => { const lead = leadMap.get(task.leadId); return <div className="task-row" key={task.id}><button className="task-check" onClick={() => void updateTask(task.id, { status: "Completed" })} aria-label={`Complete ${task.title}`}><Check size={11} /></button><div className="task-copy"><div className="task-title">{task.title}</div><div className="task-meta"><Link href={`/leads/${task.leadId}`}>{lead?.name ?? "Customer"}</Link><span>·</span>{formatTime(task.dueAt)}</div></div><span className={`task-date ${taskIsOverdue(task) ? "overdue" : ""}`}>{taskIsOverdue(task) ? "Overdue" : formatRelativeDay(task.dueAt)}</span></div>; })}{pending.filter((task) => task.assignedTo === currentUser.id).length === 0 && <div className="empty-mini">You’re all caught up. Add a follow-up when a customer needs a next step.</div>}</div></div>
      </div>
    </section>

    <section className="grid dashboard-bottom">
      <div className="panel"><div className="panel-head"><div><h2>Recent activity</h2><p>Latest customer and team updates</p></div><Link className="text-link" href="/leads">Activity log <ArrowRight size={12} style={{ verticalAlign: "-2px" }} /></Link></div><div className="panel-body"><div className="activity-list">{activity.map((item) => <div className="activity-item" key={item.id}><span className="activity-icon">{item.kind === "comment" ? <UsersRound size={13} /> : <Plus size={13} />}</span><div><div className="activity-text"><b>{item.person}</b> {item.kind === "created" ? <>added <Link className="text-link" href={`/leads/${item.lead?.id}`}>{item.lead?.name}</Link> as a lead</> : <>commented on <Link className="text-link" href={`/leads/${item.lead?.id}`}>{item.lead?.name}</Link>: “{item.text.length > 75 ? `${item.text.slice(0, 75)}…` : item.text}”</>}</div><div className="activity-time">{formatRelativeDay(item.date)} · {formatTime(item.date)}</div></div></div>)}{activity.length === 0 && <div className="empty-mini">New comments and customer updates will appear here.</div>}</div></div></div>
      <div className="panel"><div className="panel-head"><div><h2>Recently added</h2><p>New customers in your workspace</p></div><Link className="text-link" href="/leads">All leads <ArrowRight size={12} style={{ verticalAlign: "-2px" }} /></Link></div><div className="panel-body"><div className="new-lead-list">{recentLeads.map((lead) => { const owner = users.find((user) => user.id === lead.ownerId); return <Link className="new-lead" href={`/leads/${lead.id}`} key={lead.id}><Avatar name={lead.name} color={owner?.color} size="sm" /><span className="new-lead-copy"><b>{lead.name}</b><small>{lead.company || lead.email}</small></span><span className={`stage-pill ${stageClass[lead.stage]}`}><i className="stage-dot" />{lead.stage}</span></Link>; })}</div></div></div>
    </section>
  </>;
}

function StatCard({ label, value, foot, icon, alert = false }: { label: string; value: string | number; foot: string; icon: React.ReactNode; alert?: boolean }) {
  return <div className="stat-card"><div className="stat-top"><span>{label}</span><span className="stat-icon" style={alert ? { background: "#faefee", color: "#b75e57" } : undefined}>{icon}</span></div><div className="stat-value">{value}</div><div className="stat-foot">{alert && <Clock3 size={11} />}<span className={alert ? "stat-alert" : ""}>{foot}</span></div></div>;
}
