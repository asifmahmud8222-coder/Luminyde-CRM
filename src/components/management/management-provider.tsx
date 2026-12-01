"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useCRM } from "@/components/crm-provider";
import { hasManagementPermission, resolveManagementRole } from "@/lib/management-permissions";
import { buildDefaultManagementState, DEFAULT_DASHBOARD_LAYOUT } from "@/lib/management-seed";
import type {
  DashboardSectionPref,
  ManagementActivityItem,
  ManagementCalendarEvent,
  ManagementComment,
  ManagementConfig,
  ManagementFeedback,
  ManagementIdea,
  ManagementNotification,
  ManagementPermission,
  ManagementProject,
  ManagementRole,
  ManagementSavedView,
  ManagementState,
  ManagementTask,
  ManagementTemplate,
  ManagementUser,
} from "@/lib/management-types";
import { buildCombinedActivityFeed, extractManagementMentions } from "@/lib/management-utils";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const LOCAL_STORAGE_KEY = "fitkhata-management-workspace:v1";

function uid() {
  return globalThis.crypto?.randomUUID?.() ?? `mgmt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

interface ManagementContextValue {
  state: ManagementState;
  currentMember: ManagementUser;
  loading: boolean;
  error: string;
  busy: boolean;
  clearError: () => void;
  reload: () => Promise<void>;
  runAction: (action: string, payload?: Record<string, unknown>) => Promise<Record<string, unknown> | void>;
  can: (permission: ManagementPermission) => boolean;
}

const ManagementContext = createContext<ManagementContextValue | null>(null);

function applyLocalAction(
  prev: ManagementState,
  actor: ManagementUser,
  action: string,
  payload: Record<string, unknown>,
): ManagementState {
  const now = new Date().toISOString();
  const next: ManagementState = {
    ...prev,
    projects: [...prev.projects],
    tasks: [...prev.tasks],
    ideas: [...prev.ideas],
    feedback: [...prev.feedback],
    events: [...prev.events],
    templates: [...prev.templates],
    savedViews: [...prev.savedViews],
    notifications: [...prev.notifications],
  };

  if (action === "updateDashboardLayout") {
    next.dashboardLayout = (payload.layout as DashboardSectionPref[]) ?? DEFAULT_DASHBOARD_LAYOUT;
  } else if (action === "markNotificationsRead") {
    const id = typeof payload.notificationId === "string" ? payload.notificationId : "";
    next.notifications = next.notifications.map((n) =>
      !id || n.id === id
        ? { ...n, readBy: Array.from(new Set([...n.readBy, actor.id])) }
        : n,
    );
  } else if (action === "postAnnouncement") {
    next.notifications = [
      {
        id: uid(),
        kind: "announcement",
        title: String(payload.title ?? ""),
        message: String(payload.message ?? ""),
        recipientIds: next.users.map((u) => u.id),
        readBy: [actor.id],
        actorId: actor.id,
        entityType: "announcement",
        createdAt: now,
      },
      ...next.notifications,
    ];
  } else if (action === "createTask" || action === "updateTask") {
    const isCreate = action === "createTask";
    const taskId = isCreate ? uid() : String(payload.id ?? "");
    const existing = next.tasks.find((t) => t.id === taskId);
    const title = String(payload.title ?? existing?.title ?? "").trim();
    const status = String(payload.status ?? existing?.status ?? "To Do");
    const priority = String(payload.priority ?? existing?.priority ?? "Medium");
    const assigneeId = payload.assigneeId !== undefined ? String(payload.assigneeId ?? "") : (existing?.assigneeId ?? "");
    const deadline = payload.deadline !== undefined ? String(payload.deadline ?? "") : (existing?.deadline ?? "");
    const history: ManagementActivityItem[] = [
      {
        id: uid(),
        actorId: actor.id,
        action: isCreate ? "Created task" : "Updated task",
        detail: isCreate ? `Created "${title}"` : `Status: ${status} · Priority: ${priority}`,
        createdAt: now,
      },
      ...(existing?.history ?? []),
    ];
    const updatedTask: ManagementTask = {
      id: taskId,
      title,
      description: String(payload.description ?? existing?.description ?? ""),
      category: String(payload.category ?? existing?.category ?? "Features"),
      projectId: String(payload.projectId ?? existing?.projectId ?? ""),
      assigneeId,
      priority,
      startDate: String(payload.startDate ?? existing?.startDate ?? ""),
      deadline,
      status,
      tags: (payload.tags as string[]) ?? existing?.tags ?? [],
      attachments: (payload.attachments as ManagementTask["attachments"]) ?? existing?.attachments ?? [],
      checklist: (payload.checklist as ManagementTask["checklist"]) ?? existing?.checklist ?? [],
      comments: existing?.comments ?? [],
      completionCriteria: String(payload.completionCriteria ?? existing?.completionCriteria ?? ""),
      customFields: (payload.customFields as ManagementTask["customFields"]) ?? existing?.customFields ?? {},
      history,
      createdBy: existing?.createdBy ?? actor.id,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    next.tasks = isCreate ? [updatedTask, ...next.tasks] : next.tasks.map((t) => (t.id === taskId ? updatedTask : t));
    if (isCreate && assigneeId && assigneeId !== actor.id) {
      next.notifications = [
        {
          id: uid(),
          kind: "assignment",
          title: `Assigned task: ${title}`,
          message: `${actor.name} assigned "${title}" to you.`,
          recipientIds: [assigneeId],
          readBy: [actor.id],
          actorId: actor.id,
          entityType: "task",
          entityId: taskId,
          createdAt: now,
        },
        ...next.notifications,
      ];
    }
  } else if (action === "deleteTask") {
    next.tasks = next.tasks.filter((t) => t.id !== payload.id);
  } else if (action === "addTaskComment") {
    const taskId = String(payload.taskId ?? "");
    const body = String(payload.body ?? "");
    const comment: ManagementComment = {
      id: uid(),
      authorId: actor.id,
      body,
      mentions: extractManagementMentions(body, next.users),
      attachments: [],
      createdAt: now,
    };
    next.tasks = next.tasks.map((t) =>
      t.id === taskId
        ? {
            ...t,
            comments: [...t.comments, comment],
            history: [{ id: uid(), actorId: actor.id, action: "Commented", detail: body.slice(0, 120), createdAt: now }, ...t.history],
            updatedAt: now,
          }
        : t,
    );
  } else if (action === "createProject" || action === "updateProject") {
    const isCreate = action === "createProject";
    const projectId = isCreate ? uid() : String(payload.id ?? "");
    const existing = next.projects.find((p) => p.id === projectId);
    const name = String(payload.name ?? existing?.name ?? "");
    const status = String(payload.status ?? existing?.status ?? "Active");
    const updatedProj: ManagementProject = {
      id: projectId,
      name,
      description: String(payload.description ?? existing?.description ?? ""),
      ownerId: String(payload.ownerId ?? existing?.ownerId ?? actor.id),
      memberIds: (payload.memberIds as string[]) ?? existing?.memberIds ?? [actor.id],
      status,
      startDate: String(payload.startDate ?? existing?.startDate ?? ""),
      targetDate: String(payload.targetDate ?? existing?.targetDate ?? ""),
      milestones: (payload.milestones as ManagementProject["milestones"]) ?? existing?.milestones ?? [],
      comments: existing?.comments ?? [],
      attachments: (payload.attachments as ManagementProject["attachments"]) ?? existing?.attachments ?? [],
      customFields: (payload.customFields as ManagementProject["customFields"]) ?? existing?.customFields ?? {},
      history: [{ id: uid(), actorId: actor.id, action: isCreate ? "Created project" : "Updated project", detail: `${name} (${status})`, createdAt: now }, ...(existing?.history ?? [])],
      createdBy: existing?.createdBy ?? actor.id,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    next.projects = isCreate ? [updatedProj, ...next.projects] : next.projects.map((p) => (p.id === projectId ? updatedProj : p));
  } else if (action === "deleteProject") {
    next.projects = next.projects.filter((p) => p.id !== payload.id);
  } else if (action === "addProjectComment") {
    const projectId = String(payload.projectId ?? "");
    const body = String(payload.body ?? "");
    const comment: ManagementComment = { id: uid(), authorId: actor.id, body, mentions: extractManagementMentions(body, next.users), attachments: [], createdAt: now };
    next.projects = next.projects.map((p) => (p.id === projectId ? { ...p, comments: [...p.comments, comment], updatedAt: now } : p));
  } else if (action === "createIdea" || action === "updateIdea") {
    const isCreate = action === "createIdea";
    const ideaId = isCreate ? uid() : String(payload.id ?? "");
    const existing = next.ideas.find((i) => i.id === ideaId);
    const updatedIdea: ManagementIdea = {
      id: ideaId,
      title: String(payload.title ?? existing?.title ?? ""),
      problemDescription: String(payload.problemDescription ?? existing?.problemDescription ?? ""),
      proposedSolution: String(payload.proposedSolution ?? existing?.proposedSolution ?? ""),
      intendedFor: String(payload.intendedFor ?? existing?.intendedFor ?? ""),
      expectedImpact: (payload.expectedImpact as ManagementIdea["expectedImpact"]) ?? existing?.expectedImpact ?? "Medium",
      impactNotes: String(payload.impactNotes ?? existing?.impactNotes ?? ""),
      estimatedEffort: (payload.estimatedEffort as ManagementIdea["estimatedEffort"]) ?? existing?.estimatedEffort ?? "M",
      source: String(payload.source ?? existing?.source ?? "Team Brainstorm"),
      attachments: (payload.attachments as ManagementIdea["attachments"]) ?? existing?.attachments ?? [],
      comments: existing?.comments ?? [],
      votes: existing?.votes ?? [actor.id],
      status: String(payload.status ?? existing?.status ?? "Submitted"),
      roadmapBucket: (payload.roadmapBucket as ManagementIdea["roadmapBucket"]) ?? existing?.roadmapBucket ?? "Unscheduled",
      roadmapPeriod: String(payload.roadmapPeriod ?? existing?.roadmapPeriod ?? "Q1 2027"),
      linkedProjectId: existing?.linkedProjectId,
      linkedTaskId: existing?.linkedTaskId,
      createdBy: existing?.createdBy ?? actor.id,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    next.ideas = isCreate ? [updatedIdea, ...next.ideas] : next.ideas.map((i) => (i.id === ideaId ? updatedIdea : i));
  } else if (action === "toggleIdeaVote") {
    const ideaId = String(payload.ideaId ?? "");
    next.ideas = next.ideas.map((i) =>
      i.id === ideaId
        ? { ...i, votes: i.votes.includes(actor.id) ? i.votes.filter((v) => v !== actor.id) : [...i.votes, actor.id] }
        : i,
    );
  } else if (action === "addIdeaComment") {
    const ideaId = String(payload.ideaId ?? "");
    const body = String(payload.body ?? "");
    const comment: ManagementComment = { id: uid(), authorId: actor.id, body, mentions: [], attachments: [], createdAt: now };
    next.ideas = next.ideas.map((i) => (i.id === ideaId ? { ...i, comments: [...i.comments, comment] } : i));
  } else if (action === "convertIdea") {
    const idea = next.ideas.find((i) => i.id === payload.ideaId);
    if (idea) {
      if (payload.target === "project") {
        const projectId = uid();
        next.projects = [{
          id: projectId, name: idea.title, description: `${idea.problemDescription}\n\n${idea.proposedSolution}`, ownerId: actor.id, memberIds: [actor.id],
          status: "Planned", startDate: now.slice(0, 10), targetDate: "", milestones: [], comments: [], attachments: idea.attachments, customFields: {},
          history: [{ id: uid(), actorId: actor.id, action: "Converted from idea", detail: idea.title, createdAt: now }], sourceIdeaId: idea.id, createdBy: actor.id, createdAt: now, updatedAt: now,
        }, ...next.projects];
        next.ideas = next.ideas.map((i) => (i.id === idea.id ? { ...i, status: "Planned", linkedProjectId: projectId } : i));
      } else {
        const taskId = uid();
        next.tasks = [{
          id: taskId, title: idea.title, description: `${idea.problemDescription}\n\n${idea.proposedSolution}`, category: "Features", projectId: "", assigneeId: actor.id,
          priority: idea.expectedImpact === "High" ? "High" : "Medium", startDate: now.slice(0, 10), deadline: "", status: "To Do", tags: [], attachments: idea.attachments, checklist: [], comments: [],
          completionCriteria: idea.impactNotes, customFields: {}, history: [{ id: uid(), actorId: actor.id, action: "Converted from idea", detail: idea.title, createdAt: now }],
          sourceIdeaId: idea.id, createdBy: actor.id, createdAt: now, updatedAt: now,
        }, ...next.tasks];
        next.ideas = next.ideas.map((i) => (i.id === idea.id ? { ...i, status: "Planned", linkedTaskId: taskId } : i));
      }
    }
  } else if (action === "deleteIdea") {
    next.ideas = next.ideas.filter((i) => i.id !== payload.id);
  } else if (action === "createFeedback" || action === "updateFeedback") {
    const isCreate = action === "createFeedback";
    const feedbackId = isCreate ? uid() : String(payload.id ?? "");
    const existing = next.feedback.find((f) => f.id === feedbackId);
    const updatedFb: ManagementFeedback = {
      id: feedbackId,
      title: String(payload.title ?? existing?.title ?? ""),
      description: String(payload.description ?? existing?.description ?? ""),
      issueType: (payload.issueType as ManagementFeedback["issueType"]) ?? existing?.issueType ?? "Bug",
      severity: (payload.severity as ManagementFeedback["severity"]) ?? existing?.severity ?? "Medium",
      projectId: String(payload.projectId ?? existing?.projectId ?? ""),
      customerName: String(payload.customerName ?? existing?.customerName ?? ""),
      attachments: (payload.attachments as ManagementFeedback["attachments"]) ?? existing?.attachments ?? [],
      reportedBy: existing?.reportedBy ?? actor.id,
      assignedTo: String(payload.assignedTo ?? existing?.assignedTo ?? ""),
      status: (payload.status as ManagementFeedback["status"]) ?? existing?.status ?? "New",
      comments: existing?.comments ?? [],
      linkedTaskId: existing?.linkedTaskId,
      linkedIdeaId: existing?.linkedIdeaId,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    next.feedback = isCreate ? [updatedFb, ...next.feedback] : next.feedback.map((f) => (f.id === feedbackId ? updatedFb : f));
  } else if (action === "addFeedbackComment") {
    const fbId = String(payload.feedbackId ?? "");
    const body = String(payload.body ?? "");
    const comment: ManagementComment = { id: uid(), authorId: actor.id, body, mentions: [], attachments: [], createdAt: now };
    next.feedback = next.feedback.map((f) => (f.id === fbId ? { ...f, comments: [...f.comments, comment] } : f));
  } else if (action === "convertFeedback") {
    const fb = next.feedback.find((f) => f.id === payload.feedbackId);
    if (fb) {
      if (payload.target === "idea") {
        const ideaId = uid();
        next.ideas = [{
          id: ideaId, title: fb.title, problemDescription: fb.description, proposedSolution: "", intendedFor: fb.customerName || "Gym owners",
          expectedImpact: fb.severity === "Critical" || fb.severity === "High" ? "High" : "Medium", impactNotes: "", estimatedEffort: "M", source: "Customer Request",
          attachments: fb.attachments, comments: [], votes: [actor.id], status: "Submitted", roadmapBucket: "Unscheduled", roadmapPeriod: "Q1 2027", createdBy: actor.id, createdAt: now, updatedAt: now,
        }, ...next.ideas];
        next.feedback = next.feedback.map((f) => (f.id === fb.id ? { ...f, linkedIdeaId: ideaId, status: "Triaged" } : f));
      } else {
        const taskId = uid();
        next.tasks = [{
          id: taskId, title: fb.title, description: fb.description, category: fb.issueType === "Bug" ? "Bugs" : "Customer feedback", projectId: fb.projectId, assigneeId: fb.assignedTo || actor.id,
          priority: fb.severity, startDate: now.slice(0, 10), deadline: "", status: "To Do", tags: [], attachments: fb.attachments, checklist: [], comments: [],
          completionCriteria: "", customFields: {}, history: [{ id: uid(), actorId: actor.id, action: "Converted from feedback", detail: fb.title, createdAt: now }],
          sourceFeedbackId: fb.id, createdBy: actor.id, createdAt: now, updatedAt: now,
        }, ...next.tasks];
        next.feedback = next.feedback.map((f) => (f.id === fb.id ? { ...f, linkedTaskId: taskId, status: "In Progress" } : f));
      }
    }
  } else if (action === "deleteFeedback") {
    next.feedback = next.feedback.filter((f) => f.id !== payload.id);
  } else if (action === "createEvent") {
    const evt: ManagementCalendarEvent = {
      id: uid(),
      title: String(payload.title ?? ""),
      description: String(payload.description ?? ""),
      eventType: (payload.eventType as ManagementCalendarEvent["eventType"]) ?? "Meeting",
      date: String(payload.date ?? ""),
      time: String(payload.time ?? "10:00"),
      projectId: String(payload.projectId ?? ""),
      participantIds: (payload.participantIds as string[]) ?? [],
      createdBy: actor.id,
      createdAt: now,
    };
    next.events = [...next.events, evt];
  } else if (action === "deleteEvent") {
    next.events = next.events.filter((e) => e.id !== payload.id);
  } else if (action === "saveTemplate") {
    const tplId = typeof payload.id === "string" && payload.id ? payload.id : uid();
    const tpl: ManagementTemplate = {
      id: tplId,
      kind: payload.kind === "project" ? "project" : "task",
      name: String(payload.name ?? ""),
      description: String(payload.description ?? ""),
      category: String(payload.category ?? "Features"),
      priority: String(payload.priority ?? "Medium"),
      defaultStatus: String(payload.defaultStatus ?? "To Do"),
      completionCriteria: String(payload.completionCriteria ?? ""),
      tags: (payload.tags as string[]) ?? [],
      checklist: (payload.checklist as string[]) ?? [],
      createdBy: actor.id,
      createdAt: now,
    };
    const exists = next.templates.some((t) => t.id === tplId);
    next.templates = exists ? next.templates.map((t) => (t.id === tplId ? tpl : t)) : [tpl, ...next.templates];
  } else if (action === "deleteTemplate") {
    next.templates = next.templates.filter((t) => t.id !== payload.id);
  } else if (action === "saveView") {
    const viewId = typeof payload.id === "string" && payload.id ? payload.id : uid();
    const view: ManagementSavedView = {
      id: viewId,
      name: String(payload.name ?? ""),
      scope: (payload.scope as ManagementSavedView["scope"]) ?? "tasks",
      ownerId: payload.shared ? null : actor.id,
      shared: Boolean(payload.shared),
      filters: (payload.filters as ManagementSavedView["filters"]) ?? {},
    };
    const exists = next.savedViews.some((v) => v.id === viewId);
    next.savedViews = exists ? next.savedViews.map((v) => (v.id === viewId ? view : v)) : [...next.savedViews, view];
  } else if (action === "deleteView") {
    next.savedViews = next.savedViews.filter((v) => v.id !== payload.id);
  } else if (action === "updateConfig") {
    next.config = { ...next.config, ...(payload.config as Partial<ManagementConfig>) };
  } else if (action === "updateMemberProfile") {
    next.users = next.users.map((u) => {
      if (u.id !== payload.userId) return u;
      const mgmtRole = (payload.managementRole as ManagementRole | undefined) ?? u.managementRole;
      return {
        ...u,
        managementRole: mgmtRole,
        crmRole: mgmtRole === "administrator" ? "admin" : payload.managementRole ? "member" : u.crmRole,
        avatarUrl: payload.avatarUrl !== undefined ? String(payload.avatarUrl ?? "") : u.avatarUrl,
      };
    });
  }

  next.activityFeed = buildCombinedActivityFeed(next.tasks, next.projects);
  return next;
}

export function ManagementProvider({ children }: { children: React.ReactNode }) {
  const { users: crmUsers, currentUser, remoteMode, refresh: refreshCRM, session } = useCRM();
  const baseUsers = useMemo<ManagementUser[]>(
    () =>
      crmUsers.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        crmRole: u.role,
        managementRole: resolveManagementRole(u.role),
        color: u.color,
        avatarUrl: "",
      })),
    [crmUsers],
  );

  const [state, setState] = useState<ManagementState>(() => buildDefaultManagementState(baseUsers));
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const getAccessToken = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } };
    return data.session?.access_token ?? session?.access_token ?? "";
  }, [session?.access_token]);

  const reload = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      if (!remoteMode) {
        try {
          const saved = window.localStorage.getItem(LOCAL_STORAGE_KEY);
          if (saved) {
            const parsed = JSON.parse(saved) as ManagementState;
            setState({ ...parsed, users: baseUsers.length ? baseUsers : parsed.users });
            return;
          }
        } catch {
          // Ignore malformed local storage
        }
        setState(buildDefaultManagementState(baseUsers));
        return;
      }

      const token = await getAccessToken();
      const res = await fetch("/api/management", {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      const json = (await res.json().catch(() => ({}))) as ManagementState & { error?: string };
      if (!res.ok) throw new Error(json.error || `Could not load Management (${res.status}).`);
      if (!json.schemaReady) {
        try {
          const saved = window.localStorage.getItem(LOCAL_STORAGE_KEY);
          if (saved) {
            const parsed = JSON.parse(saved) as ManagementState;
            setState({ ...parsed, schemaReady: false, users: json.users });
            return;
          }
        } catch {
          // Ignore malformed cache
        }
      }
      setState(json);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load Management workspace.");
    } finally {
      setLoading(false);
    }
  }, [baseUsers, getAccessToken, remoteMode]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const currentMember = useMemo<ManagementUser>(() => {
    const found = state.users.find((u) => u.id === currentUser.id);
    if (found) return found;
    return {
      id: currentUser.id,
      name: currentUser.name,
      email: currentUser.email,
      crmRole: currentUser.role,
      managementRole: resolveManagementRole(currentUser.role),
      color: currentUser.color,
      avatarUrl: "",
    };
  }, [currentUser, state.users]);

  const can = useCallback(
    (permission: ManagementPermission) =>
      hasManagementPermission(currentMember.managementRole, permission, state.config),
    [currentMember.managementRole, state.config],
  );

  const runAction = useCallback(
    async (action: string, payload: Record<string, unknown> = {}) => {
      setBusy(true);
      setError("");
      try {
        if (!remoteMode || !state.schemaReady) {
          let nextState!: ManagementState;
          setState((prev) => {
            nextState = applyLocalAction(prev, currentMember, action, payload);
            try {
              window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(nextState));
            } catch {
              // Ignore quota errors
            }
            return nextState;
          });
          return;
        }

        const token = await getAccessToken();
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (token) headers.Authorization = `Bearer ${token}`;

        const res = await fetch("/api/management", {
          method: "POST",
          headers,
          body: JSON.stringify({ action, ...payload }),
        });
        const json = (await res.json().catch(() => ({}))) as {
          state?: ManagementState;
          extra?: Record<string, unknown>;
          error?: string;
        };
        if (!res.ok || !json.state) {
          throw new Error(json.error || `Action failed (HTTP ${res.status}).`);
        }
        setState(json.state);
        if (action === "updateMemberProfile" && payload.managementRole !== undefined) {
          void refreshCRM().catch(() => undefined);
        }
        return json.extra;
      } catch (cause) {
        const msg = cause instanceof Error ? cause.message : "Could not save Management update.";
        setError(msg);
        throw new Error(msg);
      } finally {
        setBusy(false);
      }
    },
    [currentMember, getAccessToken, refreshCRM, remoteMode, state.schemaReady],
  );

  const value = useMemo<ManagementContextValue>(
    () => ({
      state,
      currentMember,
      loading,
      error,
      busy,
      clearError: () => setError(""),
      reload,
      runAction,
      can,
    }),
    [busy, can, currentMember, error, loading, reload, runAction, state],
  );

  return <ManagementContext.Provider value={value}>{children}</ManagementContext.Provider>;
}

export function useManagement() {
  const ctx = useContext(ManagementContext);
  if (!ctx) throw new Error("useManagement must be used inside ManagementProvider");
  return ctx;
}
