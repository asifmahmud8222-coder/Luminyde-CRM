import { extractMentionedUsers } from "@/lib/format";
import type {
  ManagementActivityItem,
  ManagementAttachment,
  ManagementConfig,
  ManagementProject,
  ManagementTask,
  ManagementUser,
} from "@/lib/management-types";

export function todayDateKey(timeZone = "Asia/Kolkata"): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "01";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function addDaysDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function isTaskCompleted(task: Pick<ManagementTask, "status">, config: ManagementConfig): boolean {
  const opt = config.taskStatuses.find((item) => item.label === task.status);
  if (opt?.kind) return opt.kind === "done";
  return /^done|completed|closed$/i.test(task.status);
}

export function isTaskBlocked(task: Pick<ManagementTask, "status">, config: ManagementConfig): boolean {
  const opt = config.taskStatuses.find((item) => item.label === task.status);
  if (opt?.kind) return opt.kind === "blocked";
  return /^blocked|stuck$/i.test(task.status);
}

export function isTaskInProgress(task: Pick<ManagementTask, "status">, config: ManagementConfig): boolean {
  const opt = config.taskStatuses.find((item) => item.label === task.status);
  if (opt?.kind) return opt.kind === "active";
  return /progress|review/i.test(task.status);
}

export function isTaskOverdue(
  task: Pick<ManagementTask, "deadline" | "status">,
  config: ManagementConfig,
  todayKey = todayDateKey(),
): boolean {
  if (!task.deadline || isTaskCompleted(task, config)) return false;
  return task.deadline < todayKey;
}

export function isTaskDueToday(
  task: Pick<ManagementTask, "deadline" | "status">,
  config: ManagementConfig,
  todayKey = todayDateKey(),
): boolean {
  if (!task.deadline || isTaskCompleted(task, config)) return false;
  return task.deadline === todayKey;
}

export function isTaskDueWithinDays(
  task: Pick<ManagementTask, "deadline" | "status">,
  days: number,
  config: ManagementConfig,
  todayKey = todayDateKey(),
): boolean {
  if (!task.deadline || isTaskCompleted(task, config)) return false;
  const endKey = addDaysDateKey(todayKey, days);
  return task.deadline >= todayKey && task.deadline <= endKey;
}

export function priorityWeight(priorityLabel: string, config: ManagementConfig): number {
  const opt = config.priorityLevels.find((p) => p.label.toLowerCase() === priorityLabel.toLowerCase());
  return opt?.weight ?? 1;
}

export function isHighPriority(priorityLabel: string, config: ManagementConfig): boolean {
  return priorityWeight(priorityLabel, config) >= 3;
}

export function statusColor(statusLabel: string, options: { label: string; color: string }[]): string {
  return options.find((item) => item.label === statusLabel)?.color ?? "#64748B";
}

export function priorityColor(priorityLabel: string, config: ManagementConfig): string {
  return config.priorityLevels.find((item) => item.label === priorityLabel)?.color ?? "#64748B";
}

export function getProjectProgress(
  project: ManagementProject,
  tasks: ManagementTask[],
  config: ManagementConfig,
  todayKey = todayDateKey(),
) {
  const related = tasks.filter((task) => task.projectId === project.id);
  const completed = related.filter((task) => isTaskCompleted(task, config));
  const blocked = related.filter((task) => isTaskBlocked(task, config));
  const overdue = related.filter((task) => isTaskOverdue(task, config, todayKey));
  const pending = related.filter((task) => !isTaskCompleted(task, config));
  const percent = related.length ? Math.round((completed.length / related.length) * 100) : 0;
  return {
    total: related.length,
    completed: completed.length,
    pending: pending.length,
    overdue: overdue.length,
    blocked: blocked.length,
    percent,
    tasks: related,
  };
}

export function getUserWorkload(
  user: ManagementUser,
  tasks: ManagementTask[],
  projects: ManagementProject[],
  config: ManagementConfig,
  todayKey = todayDateKey(),
) {
  const assigned = tasks.filter((task) => task.assigneeId === user.id);
  const openTasks = assigned.filter((task) => !isTaskCompleted(task, config));
  const completedTasks = assigned.filter((task) => isTaskCompleted(task, config));
  const overdueTasks = openTasks.filter((task) => isTaskOverdue(task, config, todayKey));
  const blockedTasks = openTasks.filter((task) => isTaskBlocked(task, config));
  const highPriorityTasks = openTasks.filter((task) => isHighPriority(task.priority, config));
  const upcomingDeadlines = openTasks
    .filter((task) => isTaskDueWithinDays(task, 7, config, todayKey))
    .sort((a, b) => a.deadline.localeCompare(b.deadline));
  const activeProjects = projects.filter(
    (project) =>
      project.status !== "Completed"
      && project.status !== "Archived"
      && (project.ownerId === user.id || project.memberIds.includes(user.id)),
  );
  const score = openTasks.length + overdueTasks.length * 2 + highPriorityTasks.length;
  const loadLevel: "Light" | "Balanced" | "Heavy" | "Overloaded" =
    score >= 10 || overdueTasks.length >= 3
      ? "Overloaded"
      : score >= 6
        ? "Heavy"
        : score >= 2
          ? "Balanced"
          : "Light";

  return {
    assigned,
    openTasks,
    completedTasks,
    overdueTasks,
    blockedTasks,
    highPriorityTasks,
    upcomingDeadlines,
    activeProjects,
    loadLevel,
    capacityPercent: Math.min(100, Math.round((score / 10) * 100)),
  };
}

export function extractManagementMentions(body: string, users: ManagementUser[]): string[] {
  const crmUsers = users.map((user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.crmRole,
    color: user.color,
  }));
  return extractMentionedUsers(body, crmUsers).map((user) => user.id);
}

export function detectAttachmentKind(name: string, mimeOrUrl: string): ManagementAttachment["kind"] {
  const sample = `${name} ${mimeOrUrl}`.toLowerCase();
  if (/^data:image\/|\.(png|jpe?g|gif|webp|svg)(\?|$)/.test(sample)) return "image";
  if (/^data:video\/|\.(mp4|mov|webm)|\b(loom\.com|youtube\.com|youtu\.be|vimeo\.com)\b/.test(sample)) return "video";
  if (/^https?:\/\//.test(mimeOrUrl) && !/\.(pdf|docx?|xlsx?|csv|txt)(\?|$)/i.test(sample)) return "link";
  return "document";
}

export async function fileToAttachment(file: File, uploadedBy: string): Promise<ManagementAttachment> {
  if (file.size > 250 * 1024) {
    throw new Error("Uploaded files must be 250 KB or smaller. For larger screenshots or videos, attach a shareable link.");
  }
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Could not read file."));
    reader.readAsDataURL(file);
  });
  const kb = Math.max(1, Math.round(file.size / 1024));
  return {
    id: globalThis.crypto?.randomUUID?.() ?? `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: file.name,
    url,
    kind: detectAttachmentKind(file.name, file.type),
    sizeLabel: `${kb} KB`,
    uploadedBy,
    createdAt: new Date().toISOString(),
  };
}

export function buildCombinedActivityFeed(
  tasks: ManagementTask[],
  projects: ManagementProject[],
): ManagementActivityItem[] {
  return [
    ...tasks.flatMap((task) =>
      task.history.map((item) => ({
        ...item,
        entityType: "task" as const,
        entityId: task.id,
        entityTitle: task.title,
      })),
    ),
    ...projects.flatMap((project) =>
      project.history.map((item) => ({
        ...item,
        entityType: "project" as const,
        entityId: project.id,
        entityTitle: project.name,
      })),
    ),
  ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}
