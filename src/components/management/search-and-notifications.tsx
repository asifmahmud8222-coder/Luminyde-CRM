"use client";

import { useMemo, useState } from "react";
import { Bell, Bug, CalendarDays, Check, CheckSquare2, FolderKanban, Lightbulb, Megaphone, Search, UsersRound } from "lucide-react";
import { useManagement } from "@/components/management/management-provider";
import { BadgePill } from "@/components/management/shared";
import { Button, Input, Modal, Textarea } from "@/components/ui";
import { formatDate, formatTime } from "@/lib/format";
import { isTaskBlocked, isTaskOverdue, todayDateKey } from "@/lib/management-utils";

export function UniversalSearchModal({
  onClose,
  onSelectTask,
  onSelectProject,
  onJumpTab,
}: {
  onClose: () => void;
  onSelectTask: (id: string) => void;
  onSelectProject: (id: string) => void;
  onJumpTab: (tab: "roadmap" | "feedback" | "calendar" | "team") => void;
}) {
  const { state } = useManagement();
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();

  const matches = useMemo(() => {
    if (!needle) {
      return {
        tasks: state.tasks.slice(0, 5),
        projects: state.projects.slice(0, 4),
        ideas: state.ideas.slice(0, 3),
        feedback: state.feedback.slice(0, 3),
        events: state.events.slice(0, 3),
        users: state.users.slice(0, 4),
      };
    }
    return {
      tasks: state.tasks.filter((t) => `${t.title} ${t.description} ${t.category} ${t.tags.join(" ")}`.toLowerCase().includes(needle)).slice(0, 8),
      projects: state.projects.filter((p) => `${p.name} ${p.description} ${p.status}`.toLowerCase().includes(needle)).slice(0, 6),
      ideas: state.ideas.filter((i) => `${i.title} ${i.problemDescription} ${i.proposedSolution}`.toLowerCase().includes(needle)).slice(0, 6),
      feedback: state.feedback.filter((f) => `${f.title} ${f.description} ${f.customerName}`.toLowerCase().includes(needle)).slice(0, 6),
      events: state.events.filter((e) => `${e.title} ${e.description} ${e.eventType}`.toLowerCase().includes(needle)).slice(0, 4),
      users: state.users.filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(needle)).slice(0, 5),
    };
  }, [needle, state]);

  return (
    <Modal wide title="Universal search across FitKhata Operations" description="Find tasks, projects, roadmap ideas, customer bugs/feedback, events, or teammates instantly." onClose={onClose}>
      <div className="filter-search" style={{ maxWidth: "none", marginBottom: 14 }}>
        <Search size={16} />
        <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type keyword, gym name, tag, teammate…" />
      </div>

      <div className="mgmt-search-results">
        {matches.tasks.length > 0 && (
          <div className="mgmt-search-group">
            <h4><CheckSquare2 size={13} /> Tasks</h4>
            {matches.tasks.map((t) => (
              <button key={t.id} type="button" className="mgmt-focus-row" onClick={() => { onClose(); onSelectTask(t.id); }}>
                <div className="mgmt-focus-main"><b>{t.title}</b><small>{t.category} · {t.status} · {t.priority}</small></div>
              </button>
            ))}
          </div>
        )}
        {matches.projects.length > 0 && (
          <div className="mgmt-search-group">
            <h4><FolderKanban size={13} /> Projects</h4>
            {matches.projects.map((p) => (
              <button key={p.id} type="button" className="mgmt-focus-row" onClick={() => { onClose(); onSelectProject(p.id); }}>
                <div className="mgmt-focus-main"><b>{p.name}</b><small>{p.status}</small></div>
              </button>
            ))}
          </div>
        )}
        {matches.ideas.length > 0 && (
          <div className="mgmt-search-group">
            <h4><Lightbulb size={13} /> Ideas & Roadmap</h4>
            {matches.ideas.map((i) => (
              <button key={i.id} type="button" className="mgmt-focus-row" onClick={() => { onClose(); onJumpTab("roadmap"); }}>
                <div className="mgmt-focus-main"><b>{i.title}</b><small>{i.status} · {i.roadmapBucket}</small></div>
              </button>
            ))}
          </div>
        )}
        {matches.feedback.length > 0 && (
          <div className="mgmt-search-group">
            <h4><Bug size={13} /> Bugs & Feedback</h4>
            {matches.feedback.map((f) => (
              <button key={f.id} type="button" className="mgmt-focus-row" onClick={() => { onClose(); onJumpTab("feedback"); }}>
                <div className="mgmt-focus-main"><b>{f.title}</b><small>{f.severity} {f.issueType}{f.customerName ? ` · ${f.customerName}` : ""}</small></div>
              </button>
            ))}
          </div>
        )}
        {matches.events.length > 0 && (
          <div className="mgmt-search-group">
            <h4><CalendarDays size={13} /> Calendar Events</h4>
            {matches.events.map((e) => (
              <button key={e.id} type="button" className="mgmt-focus-row" onClick={() => { onClose(); onJumpTab("calendar"); }}>
                <div className="mgmt-focus-main"><b>{e.title}</b><small>{formatDate(e.date)} · {e.eventType}</small></div>
              </button>
            ))}
          </div>
        )}
        {matches.users.length > 0 && (
          <div className="mgmt-search-group">
            <h4><UsersRound size={13} /> Team Members</h4>
            {matches.users.map((u) => (
              <button key={u.id} type="button" className="mgmt-focus-row" onClick={() => { onClose(); onJumpTab("team"); }}>
                <div className="mgmt-focus-main"><b>{u.name}</b><small>{u.email}</small></div>
              </button>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}

export function NotificationsModal({
  onClose,
  onSelectTask,
  onSelectProject,
}: {
  onClose: () => void;
  onSelectTask: (id: string) => void;
  onSelectProject: (id: string) => void;
}) {
  const { state, currentMember, runAction, can } = useManagement();
  const [tab, setTab] = useState<"alerts" | "activity">("alerts");
  const [announceTitle, setAnnounceTitle] = useState("");
  const [announceMsg, setAnnounceMsg] = useState("");
  const [showAnnounce, setShowAnnounce] = useState(false);

  const today = todayDateKey();
  const myOverdue = state.tasks.filter((t) => t.assigneeId === currentMember.id && isTaskOverdue(t, state.config, today));
  const myBlocked = state.tasks.filter((t) => (t.assigneeId === currentMember.id || can("manageTasks")) && isTaskBlocked(t, state.config));

  const visibleNotifications = state.notifications.filter(
    (n) => n.kind === "announcement" || n.recipientIds.length === 0 || n.recipientIds.includes(currentMember.id),
  );

  async function postAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    await runAction("postAnnouncement", { title: announceTitle, message: announceMsg });
    setAnnounceTitle("");
    setAnnounceMsg("");
    setShowAnnounce(false);
  }

  return (
    <Modal wide title="Notifications & Team Activity" description="Stay informed on task assignments, deadline changes, @mentions, blocked work, feedback, and announcements." onClose={onClose}>
      <div className="mgmt-modal-tabs">
        <button type="button" className={tab === "alerts" ? "active" : ""} onClick={() => setTab("alerts")}>
          <Bell size={13} /> Notifications ({visibleNotifications.filter((n) => !n.readBy.includes(currentMember.id)).length} unread)
        </button>
        <button type="button" className={tab === "activity" ? "active" : ""} onClick={() => setTab("activity")}>
          Activity Feed ({state.activityFeed.length})
        </button>
        <span style={{ flex: 1 }} />
        <Button size="sm" icon={<Check size={13} />} onClick={() => void runAction("markNotificationsRead")}>Mark all read</Button>
        {(can("manageProjects") || can("manageWorkspace")) && (
          <Button size="sm" variant="primary" icon={<Megaphone size={13} />} onClick={() => setShowAnnounce((s) => !s)}>
            Announce
          </Button>
        )}
      </div>

      {showAnnounce && (
        <form className="panel" style={{ padding: 14, marginBottom: 14, display: "grid", gap: 9 }} onSubmit={(e) => void postAnnouncement(e)}>
          <Input required value={announceTitle} onChange={(e) => setAnnounceTitle(e.target.value)} placeholder="Announcement headline…" />
          <Textarea rows={2} value={announceMsg} onChange={(e) => setAnnounceMsg(e.target.value)} placeholder="Share important team announcement…" />
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <Button type="button" size="sm" onClick={() => setShowAnnounce(false)}>Cancel</Button>
            <Button type="submit" size="sm" variant="primary">Publish to team</Button>
          </div>
        </form>
      )}

      {tab === "alerts" ? (
        <div className="mgmt-notif-list">
          {myOverdue.length > 0 && state.config.notificationPrefs.overdueAlerts && (
            <div className="mgmt-notif-row unread">
              <BadgePill label="Overdue alert" color="#DC2626" />
              <div style={{ flex: 1 }}>
                <b>You have {myOverdue.length} overdue {myOverdue.length === 1 ? "task" : "tasks"}</b>
                <small>{myOverdue.map((t) => t.title).join(" · ")}</small>
              </div>
              <Button size="sm" onClick={() => { onClose(); onSelectTask(myOverdue[0].id); }}>Open first</Button>
            </div>
          )}
          {myBlocked.length > 0 && state.config.notificationPrefs.blockedAlerts && (
            <div className="mgmt-notif-row unread">
              <BadgePill label="Blocked alert" color="#D97706" />
              <div style={{ flex: 1 }}>
                <b>{myBlocked.length} blocked {myBlocked.length === 1 ? "task requires" : "tasks require"} attention</b>
                <small>{myBlocked.map((t) => t.title).join(" · ")}</small>
              </div>
              <Button size="sm" onClick={() => { onClose(); onSelectTask(myBlocked[0].id); }}>Inspect</Button>
            </div>
          )}

          {visibleNotifications.map((n) => {
            const unread = !n.readBy.includes(currentMember.id);
            return (
              <div className={`mgmt-notif-row ${unread ? "unread" : ""}`} key={n.id}>
                <BadgePill label={n.kind} color={n.kind === "announcement" ? "#0F8E54" : "#2563EB"} />
                <div
                  style={{ flex: 1, cursor: n.entityId ? "pointer" : "default" }}
                  onClick={() => {
                    if (unread) void runAction("markNotificationsRead", { notificationId: n.id });
                    if (n.entityType === "task" && n.entityId) { onClose(); onSelectTask(n.entityId); }
                    if (n.entityType === "project" && n.entityId) { onClose(); onSelectProject(n.entityId); }
                  }}
                >
                  <b>{n.title}</b>
                  <small>{n.message} · {formatDate(n.createdAt)} {formatTime(n.createdAt)}</small>
                </div>
                {unread && (
                  <Button size="sm" onClick={() => void runAction("markNotificationsRead", { notificationId: n.id })}>Read</Button>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="mgmt-notif-list">
          {state.activityFeed.map((a) => {
            const actor = state.users.find((u) => u.id === a.actorId);
            return (
              <div className="mgmt-notif-row" key={a.id}>
                <div style={{ flex: 1 }}>
                  <b>{actor?.name ?? "Team"} · {a.action}</b>
                  {a.entityTitle && <span> — {a.entityTitle}</span>}
                  <small>{a.detail} · {formatDate(a.createdAt)} {formatTime(a.createdAt)}</small>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
