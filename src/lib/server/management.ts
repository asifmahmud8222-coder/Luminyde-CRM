import type { SupabaseClient } from "@supabase/supabase-js";
import { hasManagementPermission, resolveManagementRole } from "@/lib/management-permissions";
import {
  buildDefaultManagementState,
  DEFAULT_DASHBOARD_LAYOUT,
  DEFAULT_MANAGEMENT_CONFIG,
  DEFAULT_SAVED_VIEWS,
  DEFAULT_TEMPLATES,
} from "@/lib/management-seed";
import type {
  DashboardSectionPref,
  FeedbackSeverity,
  FeedbackStatus,
  FeedbackType,
  ManagementActivityItem,
  ManagementAttachment,
  ManagementCalendarEvent,
  ManagementChecklistItem,
  ManagementComment,
  ManagementConfig,
  ManagementFeedback,
  ManagementIdea,
  ManagementNotification,
  ManagementProject,
  ManagementRole,
  ManagementSavedView,
  ManagementState,
  ManagementTask,
  ManagementTemplate,
  ManagementUser,
  ProjectMilestone,
  RoadmapBucket,
} from "@/lib/management-types";
import { buildCombinedActivityFeed, extractManagementMentions, isTaskBlocked, isTaskCompleted } from "@/lib/management-utils";
import { createServiceClient, isServerSupabaseConfigured } from "@/lib/server/supabase";
import { updateTeamMemberRole } from "@/lib/server/team";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function uid() {
  return globalThis.crypto?.randomUUID?.() ?? `mgmt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function nullableUuid(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return UUID_RE.test(trimmed) ? trimmed : null;
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function asRecord(value: unknown): Record<string, string | number | boolean> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, string | number | boolean>)
    : {};
}

function isMissingManagementSchemaError(error: { code?: string; message?: string } | null | undefined) {
  if (!error) return false;
  return (
    error.code === "PGRST205"
    || error.code === "PGRST204"
    || error.code === "42P01"
    || error.code === "42703"
    || (/(management_|management_role|avatar_url)/i.test(error.message ?? "") && /does not exist|schema cache|Could not find/i.test(error.message ?? ""))
  );
}

function mergeConfig(raw: unknown): ManagementConfig {
  const input = raw && typeof raw === "object" ? (raw as Partial<ManagementConfig>) : {};
  const rolePermissions = { ...DEFAULT_MANAGEMENT_CONFIG.rolePermissions };
  if (input.rolePermissions) {
    (Object.keys(rolePermissions) as ManagementRole[]).forEach((role) => {
      rolePermissions[role] = {
        ...rolePermissions[role],
        ...(input.rolePermissions?.[role] ?? {}),
      };
    });
  }
  return {
    taskStatuses: asArray(input.taskStatuses).length ? asArray(input.taskStatuses) : DEFAULT_MANAGEMENT_CONFIG.taskStatuses,
    priorityLevels: asArray(input.priorityLevels).length ? asArray(input.priorityLevels) : DEFAULT_MANAGEMENT_CONFIG.priorityLevels,
    taskCategories: asArray(input.taskCategories).length ? asArray(input.taskCategories) : DEFAULT_MANAGEMENT_CONFIG.taskCategories,
    projectStatuses: asArray(input.projectStatuses).length ? asArray(input.projectStatuses) : DEFAULT_MANAGEMENT_CONFIG.projectStatuses,
    ideaStages: asArray(input.ideaStages).length ? asArray(input.ideaStages) : DEFAULT_MANAGEMENT_CONFIG.ideaStages,
    roadmapPeriods: asArray(input.roadmapPeriods).length ? asArray(input.roadmapPeriods) : DEFAULT_MANAGEMENT_CONFIG.roadmapPeriods,
    tags: asArray(input.tags).length ? asArray(input.tags) : DEFAULT_MANAGEMENT_CONFIG.tags,
    customFields: Array.isArray(input.customFields) ? input.customFields : DEFAULT_MANAGEMENT_CONFIG.customFields,
    rolePermissions,
    notificationPrefs: {
      ...DEFAULT_MANAGEMENT_CONFIG.notificationPrefs,
      ...(input.notificationPrefs ?? {}),
    },
    defaultDashboardLayout: asArray<DashboardSectionPref>(input.defaultDashboardLayout).length
      ? asArray<DashboardSectionPref>(input.defaultDashboardLayout)
      : DEFAULT_DASHBOARD_LAYOUT,
  };
}

function mapProjectRow(row: Record<string, unknown>): ManagementProject {
  return {
    id: String(row.id),
    name: String(row.name ?? ""),
    description: String(row.description ?? ""),
    ownerId: String(row.owner_id ?? ""),
    memberIds: asArray<string>(row.member_ids),
    status: String(row.status ?? "Planned"),
    startDate: String(row.start_date ?? ""),
    targetDate: String(row.target_date ?? ""),
    milestones: asArray<ProjectMilestone>(row.milestones),
    comments: asArray<ManagementComment>(row.comments),
    attachments: asArray<ManagementAttachment>(row.attachments),
    customFields: asRecord(row.custom_fields),
    history: asArray<ManagementActivityItem>(row.history),
    sourceIdeaId: row.source_idea_id ? String(row.source_idea_id) : undefined,
    createdBy: String(row.created_by ?? ""),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapTaskRow(row: Record<string, unknown>): ManagementTask {
  return {
    id: String(row.id),
    title: String(row.title ?? ""),
    description: String(row.description ?? ""),
    category: String(row.category ?? "Features"),
    projectId: String(row.project_id ?? ""),
    assigneeId: String(row.assignee_id ?? ""),
    priority: String(row.priority ?? "Medium"),
    startDate: String(row.start_date ?? ""),
    deadline: String(row.deadline ?? ""),
    status: String(row.status ?? "To Do"),
    tags: asArray<string>(row.tags),
    attachments: asArray<ManagementAttachment>(row.attachments),
    checklist: asArray<ManagementChecklistItem>(row.checklist),
    comments: asArray<ManagementComment>(row.comments),
    completionCriteria: String(row.completion_criteria ?? ""),
    customFields: asRecord(row.custom_fields),
    history: asArray<ManagementActivityItem>(row.history),
    sourceIdeaId: row.source_idea_id ? String(row.source_idea_id) : undefined,
    sourceFeedbackId: row.source_feedback_id ? String(row.source_feedback_id) : undefined,
    createdBy: String(row.created_by ?? ""),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapIdeaRow(row: Record<string, unknown>): ManagementIdea {
  return {
    id: String(row.id),
    title: String(row.title ?? ""),
    problemDescription: String(row.problem_description ?? ""),
    proposedSolution: String(row.proposed_solution ?? ""),
    intendedFor: String(row.intended_for ?? ""),
    expectedImpact: (row.expected_impact === "High" || row.expected_impact === "Low" ? row.expected_impact : "Medium"),
    impactNotes: String(row.impact_notes ?? ""),
    estimatedEffort: (["XS", "S", "M", "L", "XL"].includes(String(row.estimated_effort)) ? String(row.estimated_effort) : "M") as ManagementIdea["estimatedEffort"],
    source: String(row.source ?? "Team Brainstorm"),
    attachments: asArray<ManagementAttachment>(row.attachments),
    comments: asArray<ManagementComment>(row.comments),
    votes: asArray<string>(row.votes),
    status: String(row.status ?? "Submitted"),
    roadmapBucket: (["Now", "Next", "Later", "Unscheduled"].includes(String(row.roadmap_bucket)) ? String(row.roadmap_bucket) : "Unscheduled") as RoadmapBucket,
    roadmapPeriod: String(row.roadmap_period ?? "Q1 2027"),
    linkedProjectId: row.linked_project_id ? String(row.linked_project_id) : undefined,
    linkedTaskId: row.linked_task_id ? String(row.linked_task_id) : undefined,
    createdBy: String(row.created_by ?? ""),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapFeedbackRow(row: Record<string, unknown>): ManagementFeedback {
  return {
    id: String(row.id),
    title: String(row.title ?? ""),
    description: String(row.description ?? ""),
    issueType: (row.issue_type ? String(row.issue_type) : "Bug") as FeedbackType,
    severity: (row.severity ? String(row.severity) : "Medium") as FeedbackSeverity,
    projectId: String(row.project_id ?? ""),
    customerName: String(row.customer_name ?? ""),
    attachments: asArray<ManagementAttachment>(row.attachments),
    reportedBy: String(row.reported_by ?? ""),
    assignedTo: String(row.assigned_to ?? ""),
    status: (row.status ? String(row.status) : "New") as FeedbackStatus,
    comments: asArray<ManagementComment>(row.comments),
    linkedTaskId: row.linked_task_id ? String(row.linked_task_id) : undefined,
    linkedIdeaId: row.linked_idea_id ? String(row.linked_idea_id) : undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapEventRow(row: Record<string, unknown>): ManagementCalendarEvent {
  return {
    id: String(row.id),
    title: String(row.title ?? ""),
    description: String(row.description ?? ""),
    eventType: (row.event_type ? String(row.event_type) : "Meeting") as ManagementCalendarEvent["eventType"],
    date: String(row.date ?? ""),
    time: String(row.time ?? "10:00"),
    projectId: String(row.project_id ?? ""),
    participantIds: asArray<string>(row.participant_ids),
    createdBy: String(row.created_by ?? ""),
    createdAt: String(row.created_at),
  };
}

function mapTemplateRow(row: Record<string, unknown>): ManagementTemplate {
  return {
    id: String(row.id),
    kind: row.kind === "project" ? "project" : "task",
    name: String(row.name ?? ""),
    description: String(row.description ?? ""),
    category: String(row.category ?? "Features"),
    priority: String(row.priority ?? "Medium"),
    defaultStatus: String(row.default_status ?? "To Do"),
    completionCriteria: String(row.completion_criteria ?? ""),
    tags: asArray<string>(row.tags),
    checklist: asArray<string>(row.checklist),
    createdBy: String(row.created_by ?? "system"),
    createdAt: String(row.created_at),
  };
}

function mapSavedViewRow(row: Record<string, unknown>): ManagementSavedView {
  return {
    id: String(row.id),
    name: String(row.name ?? ""),
    scope: (row.scope ? String(row.scope) : "tasks") as ManagementSavedView["scope"],
    ownerId: row.owner_id ? String(row.owner_id) : null,
    shared: Boolean(row.shared),
    filters: (row.filters && typeof row.filters === "object" ? row.filters : {}) as ManagementSavedView["filters"],
  };
}

function mapNotificationRow(row: Record<string, unknown>): ManagementNotification {
  return {
    id: String(row.id),
    kind: (row.kind ? String(row.kind) : "announcement") as ManagementNotification["kind"],
    title: String(row.title ?? ""),
    message: String(row.message ?? ""),
    recipientIds: asArray<string>(row.recipient_ids),
    readBy: asArray<string>(row.read_by),
    actorId: String(row.actor_id ?? ""),
    entityType: row.entity_type ? (String(row.entity_type) as ManagementNotification["entityType"]) : undefined,
    entityId: row.entity_id ? String(row.entity_id) : undefined,
    createdAt: String(row.created_at),
  };
}

async function loadUsers(service: SupabaseClient): Promise<ManagementUser[]> {
  const fullQuery = await service
    .from("profiles")
    .select("id,full_name,email,role,management_role,avatar_color,avatar_url")
    .order("full_name");

  if (!fullQuery.error && fullQuery.data) {
    return fullQuery.data.map((row) => ({
      id: String(row.id),
      name: String(row.full_name || "Team member"),
      email: String(row.email || ""),
      crmRole: row.role === "admin" ? "admin" : "member",
      managementRole: resolveManagementRole(row.role === "admin" ? "admin" : "member", row.management_role),
      color: String(row.avatar_color || "#1FA463"),
      avatarUrl: String(row.avatar_url || ""),
    }));
  }

  const baseQuery = await service
    .from("profiles")
    .select("id,full_name,email,role,avatar_color")
    .order("full_name");

  if (baseQuery.error) throw baseQuery.error;
  return (baseQuery.data ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.full_name || "Team member"),
    email: String(row.email || ""),
    crmRole: row.role === "admin" ? "admin" : "member",
    managementRole: row.role === "admin" ? "administrator" : "team_member",
    color: String(row.avatar_color || "#1FA463"),
    avatarUrl: "",
  }));
}

async function ensureSeededIfEmpty(service: SupabaseClient, users: ManagementUser[]) {
  const { data: cfg } = await service.from("management_configs").select("id").eq("id", "default").maybeSingle();
  if (cfg) return;

  const starter = buildDefaultManagementState(users);
  await service.from("management_configs").upsert({ id: "default", config: starter.config });
  if (starter.templates.length) {
    await service.from("management_templates").upsert(
      starter.templates.map((t) => ({
        id: t.id,
        kind: t.kind,
        name: t.name,
        description: t.description,
        category: t.category,
        priority: t.priority,
        default_status: t.defaultStatus,
        completion_criteria: t.completionCriteria,
        tags: t.tags,
        checklist: t.checklist,
        created_by: t.createdBy,
        created_at: t.createdAt,
      })),
    );
  }
  if (starter.savedViews.length) {
    await service.from("management_saved_views").upsert(
      starter.savedViews.map((v) => ({
        id: v.id,
        name: v.name,
        scope: v.scope,
        owner_id: nullableUuid(v.ownerId),
        shared: v.shared,
        filters: v.filters,
      })),
    );
  }
  if (starter.projects.length) {
    await service.from("management_projects").upsert(
      starter.projects.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        owner_id: nullableUuid(p.ownerId),
        member_ids: p.memberIds,
        status: p.status,
        start_date: p.startDate,
        target_date: p.targetDate,
        milestones: p.milestones,
        comments: p.comments,
        attachments: p.attachments,
        custom_fields: p.customFields,
        history: p.history,
        created_by: nullableUuid(p.createdBy),
        created_at: p.createdAt,
        updated_at: p.updatedAt,
      })),
    );
  }
  if (starter.tasks.length) {
    await service.from("management_tasks").upsert(
      starter.tasks.map((t) => ({
        id: t.id,
        title: t.title,
        description: t.description,
        category: t.category,
        project_id: t.projectId,
        assignee_id: nullableUuid(t.assigneeId),
        priority: t.priority,
        start_date: t.startDate,
        deadline: t.deadline,
        status: t.status,
        tags: t.tags,
        attachments: t.attachments,
        checklist: t.checklist,
        comments: t.comments,
        completion_criteria: t.completionCriteria,
        custom_fields: t.customFields,
        history: t.history,
        created_by: nullableUuid(t.createdBy),
        created_at: t.createdAt,
        updated_at: t.updatedAt,
      })),
    );
  }
  if (starter.ideas.length) {
    await service.from("management_ideas").upsert(
      starter.ideas.map((i) => ({
        id: i.id,
        title: i.title,
        problem_description: i.problemDescription,
        proposed_solution: i.proposedSolution,
        intended_for: i.intendedFor,
        expected_impact: i.expectedImpact,
        impact_notes: i.impactNotes,
        estimated_effort: i.estimatedEffort,
        source: i.source,
        attachments: i.attachments,
        comments: i.comments,
        votes: i.votes,
        status: i.status,
        roadmap_bucket: i.roadmapBucket,
        roadmap_period: i.roadmapPeriod,
        created_by: nullableUuid(i.createdBy),
        created_at: i.createdAt,
        updated_at: i.updatedAt,
      })),
    );
  }
  if (starter.feedback.length) {
    await service.from("management_feedback").upsert(
      starter.feedback.map((f) => ({
        id: f.id,
        title: f.title,
        description: f.description,
        issue_type: f.issueType,
        severity: f.severity,
        project_id: f.projectId,
        customer_name: f.customerName,
        attachments: f.attachments,
        reported_by: nullableUuid(f.reportedBy),
        assigned_to: nullableUuid(f.assignedTo),
        status: f.status,
        comments: f.comments,
        created_at: f.createdAt,
        updated_at: f.updatedAt,
      })),
    );
  }
  if (starter.events.length) {
    await service.from("management_events").upsert(
      starter.events.map((e) => ({
        id: e.id,
        title: e.title,
        description: e.description,
        event_type: e.eventType,
        date: e.date,
        time: e.time,
        project_id: e.projectId,
        participant_ids: e.participantIds,
        created_by: nullableUuid(e.createdBy),
        created_at: e.createdAt,
      })),
    );
  }
  if (starter.notifications.length) {
    await service.from("management_notifications").upsert(
      starter.notifications.map((n) => ({
        id: n.id,
        kind: n.kind,
        title: n.title,
        message: n.message,
        recipient_ids: n.recipientIds,
        read_by: n.readBy,
        actor_id: nullableUuid(n.actorId),
        entity_type: n.entityType ?? null,
        entity_id: n.entityId ?? null,
        created_at: n.createdAt,
      })),
    );
  }
}

export async function getManagementSnapshot(userId: string): Promise<ManagementState> {
  if (!isServerSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return buildDefaultManagementState();
  }

  const service = createServiceClient();
  const users = await loadUsers(service);

  const probe = await service.from("management_configs").select("config").eq("id", "default").maybeSingle();
  if (probe.error && isMissingManagementSchemaError(probe.error)) {
    return {
      ...buildDefaultManagementState(users),
      schemaReady: false,
    };
  }
  if (probe.error) throw probe.error;

  await ensureSeededIfEmpty(service, users);

  const [cfgRes, projRes, taskRes, ideaRes, fbRes, evtRes, tplRes, viewRes, notifRes, prefRes] = await Promise.all([
    service.from("management_configs").select("config").eq("id", "default").maybeSingle(),
    service.from("management_projects").select("*").order("updated_at", { ascending: false }),
    service.from("management_tasks").select("*").order("updated_at", { ascending: false }),
    service.from("management_ideas").select("*").order("updated_at", { ascending: false }),
    service.from("management_feedback").select("*").order("updated_at", { ascending: false }),
    service.from("management_events").select("*").order("date"),
    service.from("management_templates").select("*").order("name"),
    service.from("management_saved_views").select("*").order("name"),
    service.from("management_notifications").select("*").order("created_at", { ascending: false }).limit(80),
    service.from("management_user_preferences").select("dashboard_layout").eq("user_id", userId).maybeSingle(),
  ]);

  if (projRes.error && isMissingManagementSchemaError(projRes.error)) {
    return { ...buildDefaultManagementState(users), schemaReady: false };
  }

  const config = mergeConfig(cfgRes.data?.config);
  const storedLayout = asArray<DashboardSectionPref>(prefRes.data?.dashboard_layout);
  const dashboardLayout = storedLayout.length ? storedLayout : config.defaultDashboardLayout;
  const projects = (projRes.data ?? []).map((r) => mapProjectRow(r as Record<string, unknown>));
  const tasks = (taskRes.data ?? []).map((r) => mapTaskRow(r as Record<string, unknown>));

  return {
    schemaReady: true,
    config,
    dashboardLayout,
    users,
    projects,
    tasks,
    ideas: (ideaRes.data ?? []).map((r) => mapIdeaRow(r as Record<string, unknown>)),
    feedback: (fbRes.data ?? []).map((r) => mapFeedbackRow(r as Record<string, unknown>)),
    events: (evtRes.data ?? []).map((r) => mapEventRow(r as Record<string, unknown>)),
    templates: (tplRes.data ?? []).map((r) => mapTemplateRow(r as Record<string, unknown>)),
    savedViews: (viewRes.data ?? [])
      .map((r) => mapSavedViewRow(r as Record<string, unknown>))
      .filter((v) => v.shared || v.ownerId === userId),
    notifications: (notifRes.data ?? []).map((r) => mapNotificationRow(r as Record<string, unknown>)),
    activityFeed: buildCombinedActivityFeed(tasks, projects).slice(0, 60),
  };
}

async function emitNotification(
  service: SupabaseClient,
  config: ManagementConfig,
  prefKey: keyof ManagementConfig["notificationPrefs"],
  notif: Omit<ManagementNotification, "id" | "createdAt" | "readBy">,
) {
  if (!config.notificationPrefs[prefKey]) return;
  const recipients = Array.from(new Set(notif.recipientIds.filter((id) => id && id !== notif.actorId)));
  if (recipients.length === 0 && notif.kind !== "announcement") return;
  await service.from("management_notifications").insert({
    id: uid(),
    kind: notif.kind,
    title: notif.title,
    message: notif.message,
    recipient_ids: notif.kind === "announcement" ? notif.recipientIds : recipients,
    read_by: [notif.actorId].filter(Boolean),
    actor_id: nullableUuid(notif.actorId),
    entity_type: notif.entityType ?? null,
    entity_id: notif.entityId ?? null,
    created_at: new Date().toISOString(),
  });
}

export class ManagementActionError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export async function executeManagementAction({
  actorId,
  action,
  payload,
  adminClient,
  accessToken,
}: {
  actorId: string;
  action: string;
  payload: Record<string, unknown>;
  adminClient: SupabaseClient | null;
  accessToken: string | null;
}): Promise<{ state: ManagementState; extra?: Record<string, unknown> }> {
  const service = createServiceClient();
  const users = await loadUsers(service);
  const actor = users.find((u) => u.id === actorId);
  if (!actor) throw new ManagementActionError("User profile not found.", 403);

  const probe = await service.from("management_configs").select("config").eq("id", "default").maybeSingle();
  if (probe.error && isMissingManagementSchemaError(probe.error)) {
    throw new ManagementActionError(
      "Run supabase/migrations/0009_management_workspace.sql in Supabase SQL Editor before saving Management changes.",
      400,
    );
  }
  await ensureSeededIfEmpty(service, users);
  const { data: cfgRow } = await service.from("management_configs").select("config").eq("id", "default").maybeSingle();
  const config = mergeConfig(cfgRow?.config);
  const role = actor.managementRole;
  const now = new Date().toISOString();

  const requirePerm = (perm: Parameters<typeof hasManagementPermission>[1], message: string) => {
    if (!hasManagementPermission(role, perm, config)) {
      throw new ManagementActionError(message, 403);
    }
  };

  if (action === "updateDashboardLayout") {
    const layout = asArray<DashboardSectionPref>(payload.layout);
    await service.from("management_user_preferences").upsert({
      user_id: actorId,
      dashboard_layout: layout.length ? layout : DEFAULT_DASHBOARD_LAYOUT,
      updated_at: now,
    });
    return { state: await getManagementSnapshot(actorId) };
  }

  if (action === "markNotificationsRead") {
    const notificationId = typeof payload.notificationId === "string" ? payload.notificationId : "";
    if (notificationId) {
      const { data: row } = await service.from("management_notifications").select("read_by").eq("id", notificationId).maybeSingle();
      if (row) {
        const readBy = Array.from(new Set([...asArray<string>(row.read_by), actorId]));
        await service.from("management_notifications").update({ read_by: readBy }).eq("id", notificationId);
      }
    } else {
      const { data: rows } = await service.from("management_notifications").select("id,read_by").limit(80);
      await Promise.all(
        (rows ?? []).map((row) => {
          const readBy = asArray<string>(row.read_by);
          if (readBy.includes(actorId)) return Promise.resolve();
          return service.from("management_notifications").update({ read_by: [...readBy, actorId] }).eq("id", row.id);
        }),
      );
    }
    return { state: await getManagementSnapshot(actorId) };
  }

  if (action === "postAnnouncement") {
    if (!hasManagementPermission(role, "manageProjects", config) && !hasManagementPermission(role, "manageWorkspace", config)) {
      throw new ManagementActionError("Only administrators, product managers, or team leads can post announcements.", 403);
    }
    const title = String(payload.title ?? "").trim();
    const message = String(payload.message ?? "").trim();
    if (!title) throw new ManagementActionError("Enter an announcement title.");
    await emitNotification(service, config, "announcements", {
      kind: "announcement",
      title,
      message,
      recipientIds: users.map((u) => u.id),
      actorId,
      entityType: "announcement",
    });
    return { state: await getManagementSnapshot(actorId) };
  }

  if (action === "createTask" || action === "updateTask") {
    const isCreate = action === "createTask";
    const taskId = isCreate ? uid() : String(payload.id ?? "");
    const existingRes = isCreate
      ? null
      : await service.from("management_tasks").select("*").eq("id", taskId).maybeSingle();
    const existing = existingRes?.data ? mapTaskRow(existingRes.data as Record<string, unknown>) : null;
    if (!isCreate && !existing) throw new ManagementActionError("Task was not found.", 404);

    if (isCreate) {
      if (!hasManagementPermission(role, "manageTasks", config) && !hasManagementPermission(role, "editAssignedTasks", config)) {
        throw new ManagementActionError("Viewers cannot create tasks.", 403);
      }
    } else if (
      !hasManagementPermission(role, "manageTasks", config)
      && !(hasManagementPermission(role, "editAssignedTasks", config)
        && (existing?.assigneeId === actorId || existing?.createdBy === actorId))
    ) {
      throw new ManagementActionError("You can only update your own or assigned tasks.", 403);
    }

    const title = String(payload.title ?? existing?.title ?? "").trim();
    if (!title) throw new ManagementActionError("Task title is required.");
    const assigneeId = payload.assigneeId !== undefined ? String(payload.assigneeId ?? "") : (existing?.assigneeId ?? "");
    const deadline = payload.deadline !== undefined ? String(payload.deadline ?? "") : (existing?.deadline ?? "");
    const status = payload.status !== undefined ? String(payload.status ?? "To Do") : (existing?.status ?? "To Do");
    const priority = payload.priority !== undefined ? String(payload.priority ?? "Medium") : (existing?.priority ?? "Medium");

    const historyEntries: ManagementActivityItem[] = [...(existing?.history ?? [])];
    if (isCreate) {
      historyEntries.unshift({
        id: uid(),
        actorId,
        action: "Created task",
        detail: `${actor.name} created "${title}"`,
        createdAt: now,
      });
    } else if (existing) {
      const changes: string[] = [];
      if (status !== existing.status) changes.push(`status: ${existing.status} -> ${status}`);
      if (priority !== existing.priority) changes.push(`priority: ${existing.priority} -> ${priority}`);
      if (assigneeId !== existing.assigneeId) {
        const nextName = users.find((u) => u.id === assigneeId)?.name ?? "Unassigned";
        changes.push(`assignee: ${nextName}`);
      }
      if (deadline !== existing.deadline) changes.push(`deadline: ${deadline || "Cleared"}`);
      if (changes.length) {
        historyEntries.unshift({
          id: uid(),
          actorId,
          action: "Updated task",
          detail: changes.join(" · "),
          createdAt: now,
        });
      }
    }

    const rowData = {
      id: taskId,
      title,
      description: String(payload.description ?? existing?.description ?? ""),
      category: String(payload.category ?? existing?.category ?? "Features"),
      project_id: String(payload.projectId ?? existing?.projectId ?? ""),
      assignee_id: nullableUuid(assigneeId),
      priority,
      start_date: String(payload.startDate ?? existing?.startDate ?? ""),
      deadline,
      status,
      tags: payload.tags !== undefined ? asArray<string>(payload.tags) : (existing?.tags ?? []),
      attachments: payload.attachments !== undefined ? asArray<ManagementAttachment>(payload.attachments) : (existing?.attachments ?? []),
      checklist: payload.checklist !== undefined ? asArray<ManagementChecklistItem>(payload.checklist) : (existing?.checklist ?? []),
      comments: existing?.comments ?? [],
      completion_criteria: String(payload.completionCriteria ?? existing?.completionCriteria ?? ""),
      custom_fields: payload.customFields !== undefined ? asRecord(payload.customFields) : (existing?.customFields ?? {}),
      history: historyEntries.slice(0, 40),
      source_idea_id: payload.sourceIdeaId ? String(payload.sourceIdeaId) : (existing?.sourceIdeaId ?? null),
      source_feedback_id: payload.sourceFeedbackId ? String(payload.sourceFeedbackId) : (existing?.sourceFeedbackId ?? null),
      created_by: nullableUuid(existing?.createdBy ?? actorId),
      created_at: existing?.createdAt ?? now,
      updated_at: now,
    };

    const { error } = await service.from("management_tasks").upsert(rowData);
    if (error) throw error;

    if (isCreate && assigneeId) {
      await emitNotification(service, config, "assignments", {
        kind: "assignment",
        title: `Assigned task: ${title}`,
        message: `${actor.name} assigned you "${title}".`,
        recipientIds: [assigneeId],
        actorId,
        entityType: "task",
        entityId: taskId,
      });
    } else if (existing) {
      if (assigneeId && assigneeId !== existing.assigneeId) {
        await emitNotification(service, config, "reassignments", {
          kind: "reassignment",
          title: `Task reassigned: ${title}`,
          message: `${actor.name} assigned "${title}" to you.`,
          recipientIds: [assigneeId],
          actorId,
          entityType: "task",
          entityId: taskId,
        });
      }
      if (deadline !== existing.deadline && assigneeId) {
        await emitNotification(service, config, "deadlineChanges", {
          kind: "deadline",
          title: `Deadline updated: ${title}`,
          message: `${actor.name} changed deadline to ${deadline || "unset"}.`,
          recipientIds: [assigneeId],
          actorId,
          entityType: "task",
          entityId: taskId,
        });
      }
      if (status !== existing.status) {
        if (isTaskCompleted({ status }, config)) {
          await emitNotification(service, config, "completions", {
            kind: "completion",
            title: `Task completed: ${title}`,
            message: `${actor.name} marked "${title}" as ${status}.`,
            recipientIds: [existing.createdBy, existing.assigneeId],
            actorId,
            entityType: "task",
            entityId: taskId,
          });
        } else if (isTaskBlocked({ status }, config)) {
          const leads = users.filter((u) => u.managementRole !== "team_member" && u.managementRole !== "viewer").map((u) => u.id);
          await emitNotification(service, config, "blockedAlerts", {
            kind: "blocked",
            title: `Task blocked: ${title}`,
            message: `${actor.name} flagged "${title}" as Blocked.`,
            recipientIds: [existing.createdBy, ...leads],
            actorId,
            entityType: "task",
            entityId: taskId,
          });
        }
      }
    }

    return { state: await getManagementSnapshot(actorId), extra: { taskId } };
  }

  if (action === "deleteTask") {
    requirePerm("manageTasks", "Only administrators, product managers, or team leads can delete tasks.");
    const taskId = String(payload.id ?? "");
    await service.from("management_tasks").delete().eq("id", taskId);
    return { state: await getManagementSnapshot(actorId) };
  }

  if (action === "addTaskComment") {
    requirePerm("commentAndDiscuss", "Viewers do not have permission to post comments.");
    const taskId = String(payload.taskId ?? "");
    const body = String(payload.body ?? "").trim();
    if (!body) throw new ManagementActionError("Write a comment before posting.");
    const { data: row } = await service.from("management_tasks").select("*").eq("id", taskId).maybeSingle();
    if (!row) throw new ManagementActionError("Task was not found.", 404);
    const task = mapTaskRow(row as Record<string, unknown>);
    const mentions = extractManagementMentions(body, users);
    const comment: ManagementComment = {
      id: uid(),
      authorId: actorId,
      body,
      mentions,
      attachments: asArray<ManagementAttachment>(payload.attachments),
      createdAt: now,
    };
    const nextHistory: ManagementActivityItem[] = [
      { id: uid(), actorId, action: "Commented", detail: body.slice(0, 120), createdAt: now },
      ...task.history,
    ].slice(0, 40);
    await service
      .from("management_tasks")
      .update({ comments: [...task.comments, comment], history: nextHistory, updated_at: now })
      .eq("id", taskId);
    await emitNotification(service, config, "commentsAndMentions", {
      kind: "mention",
      title: `Comment on task: ${task.title}`,
      message: `${actor.name}: ${body.slice(0, 140)}`,
      recipientIds: [task.assigneeId, task.createdBy, ...mentions],
      actorId,
      entityType: "task",
      entityId: taskId,
    });
    return { state: await getManagementSnapshot(actorId) };
  }

  if (action === "createProject" || action === "updateProject") {
    requirePerm("manageProjects", "Only administrators, product managers, or team leads can manage projects.");
    const isCreate = action === "createProject";
    const projectId = isCreate ? uid() : String(payload.id ?? "");
    const existingRes = isCreate
      ? null
      : await service.from("management_projects").select("*").eq("id", projectId).maybeSingle();
    const existing = existingRes?.data ? mapProjectRow(existingRes.data as Record<string, unknown>) : null;
    if (!isCreate && !existing) throw new ManagementActionError("Project was not found.", 404);

    const name = String(payload.name ?? existing?.name ?? "").trim();
    if (!name) throw new ManagementActionError("Project name is required.");
    const status = String(payload.status ?? existing?.status ?? "Active");
    const memberIds = payload.memberIds !== undefined ? asArray<string>(payload.memberIds) : (existing?.memberIds ?? [actorId]);
    const ownerId = payload.ownerId !== undefined ? String(payload.ownerId ?? "") : (existing?.ownerId ?? actorId);
    const historyEntries: ManagementActivityItem[] = [...(existing?.history ?? [])];
    if (isCreate) {
      historyEntries.unshift({ id: uid(), actorId, action: "Created project", detail: `Started ${name} (${status})`, createdAt: now });
    } else if (existing && status !== existing.status) {
      historyEntries.unshift({ id: uid(), actorId, action: "Updated project status", detail: `${existing.status} -> ${status}`, createdAt: now });
    } else if (existing) {
      historyEntries.unshift({ id: uid(), actorId, action: "Updated project", detail: `Updated details & milestones for ${name}`, createdAt: now });
    }

    const rowData = {
      id: projectId,
      name,
      description: String(payload.description ?? existing?.description ?? ""),
      owner_id: nullableUuid(ownerId),
      member_ids: memberIds,
      status,
      start_date: String(payload.startDate ?? existing?.startDate ?? ""),
      target_date: String(payload.targetDate ?? existing?.targetDate ?? ""),
      milestones: payload.milestones !== undefined ? asArray<ProjectMilestone>(payload.milestones) : (existing?.milestones ?? []),
      comments: existing?.comments ?? [],
      attachments: payload.attachments !== undefined ? asArray<ManagementAttachment>(payload.attachments) : (existing?.attachments ?? []),
      custom_fields: payload.customFields !== undefined ? asRecord(payload.customFields) : (existing?.customFields ?? {}),
      history: historyEntries.slice(0, 40),
      source_idea_id: payload.sourceIdeaId ? String(payload.sourceIdeaId) : (existing?.sourceIdeaId ?? null),
      created_by: nullableUuid(existing?.createdBy ?? actorId),
      created_at: existing?.createdAt ?? now,
      updated_at: now,
    };
    const { error } = await service.from("management_projects").upsert(rowData);
    if (error) throw error;

    await emitNotification(service, config, "projectUpdates", {
      kind: "project",
      title: isCreate ? `New project: ${name}` : `Project updated: ${name}`,
      message: `${actor.name} ${isCreate ? "created" : "updated"} "${name}" (${status}).`,
      recipientIds: [ownerId, ...memberIds],
      actorId,
      entityType: "project",
      entityId: projectId,
    });
    return { state: await getManagementSnapshot(actorId), extra: { projectId } };
  }

  if (action === "deleteProject") {
    requirePerm("manageProjects", "Only administrators, product managers, or team leads can delete projects.");
    const projectId = String(payload.id ?? "");
    await service.from("management_projects").delete().eq("id", projectId);
    return { state: await getManagementSnapshot(actorId) };
  }

  if (action === "addProjectComment") {
    requirePerm("commentAndDiscuss", "Viewers do not have permission to post comments.");
    const projectId = String(payload.projectId ?? "");
    const body = String(payload.body ?? "").trim();
    if (!body) throw new ManagementActionError("Write a comment before posting.");
    const { data: row } = await service.from("management_projects").select("*").eq("id", projectId).maybeSingle();
    if (!row) throw new ManagementActionError("Project was not found.", 404);
    const project = mapProjectRow(row as Record<string, unknown>);
    const mentions = extractManagementMentions(body, users);
    const comment: ManagementComment = {
      id: uid(),
      authorId: actorId,
      body,
      mentions,
      attachments: asArray<ManagementAttachment>(payload.attachments),
      createdAt: now,
    };
    await service
      .from("management_projects")
      .update({
        comments: [...project.comments, comment],
        history: [{ id: uid(), actorId, action: "Commented", detail: body.slice(0, 120), createdAt: now }, ...project.history].slice(0, 40),
        updated_at: now,
      })
      .eq("id", projectId);
    await emitNotification(service, config, "commentsAndMentions", {
      kind: "mention",
      title: `Project discussion: ${project.name}`,
      message: `${actor.name}: ${body.slice(0, 140)}`,
      recipientIds: [project.ownerId, ...project.memberIds, ...mentions],
      actorId,
      entityType: "project",
      entityId: projectId,
    });
    return { state: await getManagementSnapshot(actorId) };
  }

  if (action === "createIdea" || action === "updateIdea") {
    const isCreate = action === "createIdea";
    if (isCreate) {
      requirePerm("submitIdeasAndFeedback", "Viewers cannot submit ideas.");
    } else {
      requirePerm("manageRoadmap", "Only administrators or product managers can edit roadmap ideas.");
    }
    const ideaId = isCreate ? uid() : String(payload.id ?? "");
    const existingRes = isCreate ? null : await service.from("management_ideas").select("*").eq("id", ideaId).maybeSingle();
    const existing = existingRes?.data ? mapIdeaRow(existingRes.data as Record<string, unknown>) : null;
    if (!isCreate && !existing) throw new ManagementActionError("Idea was not found.", 404);
    const title = String(payload.title ?? existing?.title ?? "").trim();
    if (!title) throw new ManagementActionError("Idea title is required.");

    await service.from("management_ideas").upsert({
      id: ideaId,
      title,
      problem_description: String(payload.problemDescription ?? existing?.problemDescription ?? ""),
      proposed_solution: String(payload.proposedSolution ?? existing?.proposedSolution ?? ""),
      intended_for: String(payload.intendedFor ?? existing?.intendedFor ?? ""),
      expected_impact: String(payload.expectedImpact ?? existing?.expectedImpact ?? "Medium"),
      impact_notes: String(payload.impactNotes ?? existing?.impactNotes ?? ""),
      estimated_effort: String(payload.estimatedEffort ?? existing?.estimatedEffort ?? "M"),
      source: String(payload.source ?? existing?.source ?? "Team Brainstorm"),
      attachments: payload.attachments !== undefined ? asArray<ManagementAttachment>(payload.attachments) : (existing?.attachments ?? []),
      comments: existing?.comments ?? [],
      votes: existing?.votes ?? [actorId],
      status: String(payload.status ?? existing?.status ?? "Submitted"),
      roadmap_bucket: String(payload.roadmapBucket ?? existing?.roadmapBucket ?? "Unscheduled"),
      roadmap_period: String(payload.roadmapPeriod ?? existing?.roadmapPeriod ?? "Q1 2027"),
      linked_project_id: existing?.linkedProjectId ?? null,
      linked_task_id: existing?.linkedTaskId ?? null,
      created_by: nullableUuid(existing?.createdBy ?? actorId),
      created_at: existing?.createdAt ?? now,
      updated_at: now,
    });
    return { state: await getManagementSnapshot(actorId), extra: { ideaId } };
  }

  if (action === "toggleIdeaVote") {
    requirePerm("commentAndDiscuss", "Viewers cannot vote on ideas.");
    const ideaId = String(payload.ideaId ?? "");
    const { data: row } = await service.from("management_ideas").select("votes").eq("id", ideaId).maybeSingle();
    if (!row) throw new ManagementActionError("Idea was not found.", 404);
    const current = asArray<string>(row.votes);
    const next = current.includes(actorId) ? current.filter((id) => id !== actorId) : [...current, actorId];
    await service.from("management_ideas").update({ votes: next, updated_at: now }).eq("id", ideaId);
    return { state: await getManagementSnapshot(actorId) };
  }

  if (action === "addIdeaComment") {
    requirePerm("commentAndDiscuss", "Viewers cannot comment on ideas.");
    const ideaId = String(payload.ideaId ?? "");
    const body = String(payload.body ?? "").trim();
    if (!body) throw new ManagementActionError("Write a comment before posting.");
    const { data: row } = await service.from("management_ideas").select("*").eq("id", ideaId).maybeSingle();
    if (!row) throw new ManagementActionError("Idea was not found.", 404);
    const idea = mapIdeaRow(row as Record<string, unknown>);
    const mentions = extractManagementMentions(body, users);
    const comment: ManagementComment = {
      id: uid(),
      authorId: actorId,
      body,
      mentions,
      attachments: asArray<ManagementAttachment>(payload.attachments),
      createdAt: now,
    };
    await service.from("management_ideas").update({ comments: [...idea.comments, comment], updated_at: now }).eq("id", ideaId);
    await emitNotification(service, config, "commentsAndMentions", {
      kind: "mention",
      title: `Idea discussion: ${idea.title}`,
      message: `${actor.name}: ${body.slice(0, 140)}`,
      recipientIds: [idea.createdBy, ...mentions],
      actorId,
      entityType: "idea",
      entityId: ideaId,
    });
    return { state: await getManagementSnapshot(actorId) };
  }

  if (action === "convertIdea") {
    requirePerm("manageRoadmap", "Only administrators or product managers can convert ideas.");
    const ideaId = String(payload.ideaId ?? "");
    const target = payload.target === "project" ? "project" : "task";
    const { data: row } = await service.from("management_ideas").select("*").eq("id", ideaId).maybeSingle();
    if (!row) throw new ManagementActionError("Idea was not found.", 404);
    const idea = mapIdeaRow(row as Record<string, unknown>);

    if (target === "project") {
      const projectId = uid();
      await service.from("management_projects").insert({
        id: projectId,
        name: idea.title,
        description: `${idea.problemDescription}\n\nProposed solution: ${idea.proposedSolution}`.trim(),
        owner_id: nullableUuid(actorId),
        member_ids: [actorId],
        status: "Planned",
        start_date: now.slice(0, 10),
        target_date: "",
        milestones: [],
        comments: [],
        attachments: idea.attachments,
        custom_fields: {},
        history: [{ id: uid(), actorId, action: "Converted from idea", detail: `Created from idea "${idea.title}"`, createdAt: now }],
        source_idea_id: idea.id,
        created_by: nullableUuid(actorId),
        created_at: now,
        updated_at: now,
      });
      await service.from("management_ideas").update({ status: "Planned", linked_project_id: projectId, updated_at: now }).eq("id", ideaId);
    } else {
      const taskId = uid();
      await service.from("management_tasks").insert({
        id: taskId,
        title: idea.title,
        description: `Problem: ${idea.problemDescription}\nSolution: ${idea.proposedSolution}`.trim(),
        category: "Features",
        project_id: idea.linkedProjectId ?? "",
        assignee_id: nullableUuid(actorId),
        priority: idea.expectedImpact === "High" ? "High" : "Medium",
        start_date: now.slice(0, 10),
        deadline: "",
        status: "To Do",
        tags: [],
        attachments: idea.attachments,
        checklist: [],
        comments: [],
        completion_criteria: idea.impactNotes,
        custom_fields: {},
        history: [{ id: uid(), actorId, action: "Converted from idea", detail: `Created from idea "${idea.title}"`, createdAt: now }],
        source_idea_id: idea.id,
        created_by: nullableUuid(actorId),
        created_at: now,
        updated_at: now,
      });
      await service.from("management_ideas").update({ status: "Planned", linked_task_id: taskId, updated_at: now }).eq("id", ideaId);
    }
    return { state: await getManagementSnapshot(actorId) };
  }

  if (action === "deleteIdea") {
    requirePerm("manageRoadmap", "Only administrators or product managers can delete ideas.");
    await service.from("management_ideas").delete().eq("id", String(payload.id ?? ""));
    return { state: await getManagementSnapshot(actorId) };
  }

  if (action === "createFeedback" || action === "updateFeedback") {
    const isCreate = action === "createFeedback";
    if (isCreate) {
      requirePerm("submitIdeasAndFeedback", "Viewers cannot report issues or feedback.");
    } else {
      requirePerm("manageFeedback", "Only administrators, product managers, or team leads can triage feedback.");
    }
    const feedbackId = isCreate ? uid() : String(payload.id ?? "");
    const existingRes = isCreate ? null : await service.from("management_feedback").select("*").eq("id", feedbackId).maybeSingle();
    const existing = existingRes?.data ? mapFeedbackRow(existingRes.data as Record<string, unknown>) : null;
    if (!isCreate && !existing) throw new ManagementActionError("Feedback item was not found.", 404);
    const title = String(payload.title ?? existing?.title ?? "").trim();
    if (!title) throw new ManagementActionError("Issue or feedback title is required.");
    const assignedTo = payload.assignedTo !== undefined ? String(payload.assignedTo ?? "") : (existing?.assignedTo ?? "");

    await service.from("management_feedback").upsert({
      id: feedbackId,
      title,
      description: String(payload.description ?? existing?.description ?? ""),
      issue_type: String(payload.issueType ?? existing?.issueType ?? "Bug"),
      severity: String(payload.severity ?? existing?.severity ?? "Medium"),
      project_id: String(payload.projectId ?? existing?.projectId ?? ""),
      customer_name: String(payload.customerName ?? existing?.customerName ?? ""),
      attachments: payload.attachments !== undefined ? asArray<ManagementAttachment>(payload.attachments) : (existing?.attachments ?? []),
      reported_by: nullableUuid(existing?.reportedBy ?? actorId),
      assigned_to: nullableUuid(assignedTo),
      status: String(payload.status ?? existing?.status ?? "New"),
      comments: existing?.comments ?? [],
      linked_task_id: existing?.linkedTaskId ?? null,
      linked_idea_id: existing?.linkedIdeaId ?? null,
      created_at: existing?.createdAt ?? now,
      updated_at: now,
    });

    if (isCreate) {
      const triageUsers = users.filter((u) => hasManagementPermission(u.managementRole, "manageFeedback", config)).map((u) => u.id);
      await emitNotification(service, config, "newFeedback", {
        kind: "feedback",
        title: `New ${String(payload.severity ?? "Medium")} ${String(payload.issueType ?? "Bug")}: ${title}`,
        message: `${actor.name} reported "${title}"${payload.customerName ? ` (${String(payload.customerName)})` : ""}.`,
        recipientIds: [assignedTo, ...triageUsers],
        actorId,
        entityType: "feedback",
        entityId: feedbackId,
      });
    }
    return { state: await getManagementSnapshot(actorId), extra: { feedbackId } };
  }

  if (action === "addFeedbackComment") {
    requirePerm("commentAndDiscuss", "Viewers cannot comment on feedback.");
    const feedbackId = String(payload.feedbackId ?? "");
    const body = String(payload.body ?? "").trim();
    if (!body) throw new ManagementActionError("Write a comment before posting.");
    const { data: row } = await service.from("management_feedback").select("*").eq("id", feedbackId).maybeSingle();
    if (!row) throw new ManagementActionError("Feedback item was not found.", 404);
    const fb = mapFeedbackRow(row as Record<string, unknown>);
    const mentions = extractManagementMentions(body, users);
    const comment: ManagementComment = {
      id: uid(),
      authorId: actorId,
      body,
      mentions,
      attachments: asArray<ManagementAttachment>(payload.attachments),
      createdAt: now,
    };
    await service.from("management_feedback").update({ comments: [...fb.comments, comment], updated_at: now }).eq("id", feedbackId);
    await emitNotification(service, config, "commentsAndMentions", {
      kind: "mention",
      title: `Feedback comment: ${fb.title}`,
      message: `${actor.name}: ${body.slice(0, 140)}`,
      recipientIds: [fb.reportedBy, fb.assignedTo, ...mentions],
      actorId,
      entityType: "feedback",
      entityId: feedbackId,
    });
    return { state: await getManagementSnapshot(actorId) };
  }

  if (action === "convertFeedback") {
    requirePerm("manageFeedback", "Only administrators, product managers, or team leads can convert feedback.");
    const feedbackId = String(payload.feedbackId ?? "");
    const target = payload.target === "idea" ? "idea" : "task";
    const { data: row } = await service.from("management_feedback").select("*").eq("id", feedbackId).maybeSingle();
    if (!row) throw new ManagementActionError("Feedback item was not found.", 404);
    const fb = mapFeedbackRow(row as Record<string, unknown>);

    if (target === "idea") {
      const ideaId = uid();
      await service.from("management_ideas").insert({
        id: ideaId,
        title: fb.title,
        problem_description: `${fb.description}${fb.customerName ? `\n\nReported by gym/customer: ${fb.customerName}` : ""}`,
        proposed_solution: "",
        intended_for: fb.customerName || "FitKhata gym partners",
        expected_impact: fb.severity === "Critical" || fb.severity === "High" ? "High" : "Medium",
        impact_notes: `Converted from ${fb.issueType} (${fb.severity}).`,
        estimated_effort: "M",
        source: "Customer Request",
        attachments: fb.attachments,
        comments: [],
        votes: [actorId],
        status: "Submitted",
        roadmap_bucket: "Unscheduled",
        roadmap_period: config.roadmapPeriods[0] ?? "Q1 2027",
        created_by: nullableUuid(actorId),
        created_at: now,
        updated_at: now,
      });
      await service.from("management_feedback").update({ linked_idea_id: ideaId, status: "Triaged", updated_at: now }).eq("id", feedbackId);
    } else {
      const taskId = uid();
      await service.from("management_tasks").insert({
        id: taskId,
        title: fb.title,
        description: `${fb.description}${fb.customerName ? `\n\nCustomer / Gym: ${fb.customerName}` : ""}`,
        category: fb.issueType === "Bug" || fb.issueType === "Performance" || fb.issueType === "Data Issue" ? "Bugs" : "Customer feedback",
        project_id: fb.projectId,
        assignee_id: nullableUuid(fb.assignedTo || actorId),
        priority: fb.severity,
        start_date: now.slice(0, 10),
        deadline: "",
        status: "To Do",
        tags: [],
        attachments: fb.attachments,
        checklist: [],
        comments: [],
        completion_criteria: `Resolve ${fb.issueType.toLowerCase()} reported${fb.customerName ? ` by ${fb.customerName}` : ""}.`,
        custom_fields: {},
        history: [{ id: uid(), actorId, action: "Converted from feedback", detail: `Created from ${fb.issueType}: "${fb.title}"`, createdAt: now }],
        source_feedback_id: fb.id,
        created_by: nullableUuid(actorId),
        created_at: now,
        updated_at: now,
      });
      await service.from("management_feedback").update({ linked_task_id: taskId, status: "In Progress", updated_at: now }).eq("id", feedbackId);
    }
    return { state: await getManagementSnapshot(actorId) };
  }

  if (action === "deleteFeedback") {
    requirePerm("manageFeedback", "Only administrators, product managers, or team leads can delete feedback.");
    await service.from("management_feedback").delete().eq("id", String(payload.id ?? ""));
    return { state: await getManagementSnapshot(actorId) };
  }

  if (action === "createEvent" || action === "deleteEvent") {
    if (role === "viewer") throw new ManagementActionError("Viewers cannot modify calendar events.", 403);
    if (action === "deleteEvent") {
      await service.from("management_events").delete().eq("id", String(payload.id ?? ""));
      return { state: await getManagementSnapshot(actorId) };
    }
    const title = String(payload.title ?? "").trim();
    const date = String(payload.date ?? "").trim();
    if (!title || !date) throw new ManagementActionError("Event title and date are required.");
    await service.from("management_events").insert({
      id: uid(),
      title,
      description: String(payload.description ?? ""),
      event_type: String(payload.eventType ?? "Meeting"),
      date,
      time: String(payload.time ?? "10:00"),
      project_id: String(payload.projectId ?? ""),
      participant_ids: asArray<string>(payload.participantIds),
      created_by: nullableUuid(actorId),
      created_at: now,
    });
    return { state: await getManagementSnapshot(actorId) };
  }

  if (action === "saveTemplate" || action === "deleteTemplate") {
    requirePerm("manageTemplates", "You do not have permission to manage templates.");
    if (action === "deleteTemplate") {
      await service.from("management_templates").delete().eq("id", String(payload.id ?? ""));
      return { state: await getManagementSnapshot(actorId) };
    }
    const name = String(payload.name ?? "").trim();
    if (!name) throw new ManagementActionError("Template name is required.");
    await service.from("management_templates").upsert({
      id: typeof payload.id === "string" && payload.id ? payload.id : uid(),
      kind: payload.kind === "project" ? "project" : "task",
      name,
      description: String(payload.description ?? ""),
      category: String(payload.category ?? "Features"),
      priority: String(payload.priority ?? "Medium"),
      default_status: String(payload.defaultStatus ?? "To Do"),
      completion_criteria: String(payload.completionCriteria ?? ""),
      tags: asArray<string>(payload.tags),
      checklist: asArray<string>(payload.checklist),
      created_by: actorId,
      created_at: now,
    });
    return { state: await getManagementSnapshot(actorId) };
  }

  if (action === "saveView" || action === "deleteView") {
    if (role === "viewer" && action === "saveView" && Boolean(payload.shared)) {
      throw new ManagementActionError("Viewers cannot create shared workspace views.", 403);
    }
    if (action === "deleteView") {
      await service.from("management_saved_views").delete().eq("id", String(payload.id ?? ""));
      return { state: await getManagementSnapshot(actorId) };
    }
    const name = String(payload.name ?? "").trim();
    if (!name) throw new ManagementActionError("Saved view name is required.");
    await service.from("management_saved_views").upsert({
      id: typeof payload.id === "string" && payload.id ? payload.id : uid(),
      name,
      scope: String(payload.scope ?? "tasks"),
      owner_id: payload.shared ? null : nullableUuid(actorId),
      shared: Boolean(payload.shared && hasManagementPermission(role, "manageWorkspace", config)),
      filters: payload.filters && typeof payload.filters === "object" ? payload.filters : {},
    });
    return { state: await getManagementSnapshot(actorId) };
  }

  if (action === "updateConfig") {
    requirePerm("manageWorkspace", "Only administrators can customize workspace configuration.");
    const nextConfig = mergeConfig({ ...config, ...(payload.config as Record<string, unknown>) });
    await service.from("management_configs").upsert({ id: "default", config: nextConfig, updated_at: now });
    return { state: await getManagementSnapshot(actorId) };
  }

  if (action === "updateMemberProfile") {
    const targetUserId = String(payload.userId ?? "");
    if (!targetUserId) throw new ManagementActionError("Select a team member.");

    if (payload.managementRole !== undefined) {
      requirePerm("manageUsers", "Only administrators can change team member roles.");
      const nextMgmtRole = String(payload.managementRole) as ManagementRole;
      if (!["administrator", "product_manager", "team_lead", "team_member", "viewer"].includes(nextMgmtRole)) {
        throw new ManagementActionError("Invalid operational role.");
      }
      if (targetUserId === actorId && nextMgmtRole !== "administrator") {
        throw new ManagementActionError("Ask another administrator before changing your own administrator role.");
      }
      const nextCrmRole = nextMgmtRole === "administrator" ? "admin" : "member";
      await updateTeamMemberRole({
        targetUserId,
        role: nextCrmRole,
        adminClient,
        accessToken,
      });
      await service.from("profiles").update({ management_role: nextMgmtRole }).eq("id", targetUserId);
    }

    if (payload.avatarUrl !== undefined) {
      if (targetUserId !== actorId) {
        requirePerm("manageUsers", "Only administrators can change another member's profile picture.");
      }
      const avatarUrl = String(payload.avatarUrl ?? "").trim();
      await service.from("profiles").update({ avatar_url: avatarUrl }).eq("id", targetUserId);
    }

    return { state: await getManagementSnapshot(actorId) };
  }

  throw new ManagementActionError(`Unsupported management action: ${action}`, 400);
}

// Keep TypeScript helper referenced cleanly if templates constant is imported dynamically elsewhere.
export { DEFAULT_TEMPLATES, DEFAULT_SAVED_VIEWS };
