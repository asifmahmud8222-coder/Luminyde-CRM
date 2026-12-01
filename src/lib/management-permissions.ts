import type {
  ManagementConfig,
  ManagementPermission,
  ManagementRole,
} from "@/lib/management-types";
import type { UserRole } from "@/lib/types";

export const MANAGEMENT_ROLE_LABELS: Record<ManagementRole, string> = {
  administrator: "Administrator",
  product_manager: "Product Manager",
  team_lead: "Team Lead",
  team_member: "Team Member",
  viewer: "Viewer",
};

export const MANAGEMENT_ROLE_DESCRIPTIONS: Record<ManagementRole, string> = {
  administrator: "Full control over workspace configuration, user roles, permissions, projects, and operations.",
  product_manager: "Plans roadmap, manages projects, priorities, templates, triage, and team assignments.",
  team_lead: "Coordinates team execution, schedules deadlines, unblocks tasks, and manages assigned workstreams.",
  team_member: "Creates and updates assigned tasks, logs feedback, shares ideas, and collaborates with teammates.",
  viewer: "Read-only access to dashboards, tasks, projects, roadmap, calendar, and reports.",
};

export const MANAGEMENT_PERMISSION_LABELS: Record<ManagementPermission, string> = {
  manageWorkspace: "Customize workspace & settings",
  manageUsers: "Change roles & permissions",
  manageProjects: "Create & manage projects/milestones",
  manageTasks: "Manage & reassign all tasks",
  manageRoadmap: "Curate idea pipeline & roadmap",
  manageFeedback: "Triage & resolve bugs/feedback",
  manageTemplates: "Create & edit templates",
  editAssignedTasks: "Work on & update own/assigned tasks",
  submitIdeasAndFeedback: "Submit ideas & report bugs/feedback",
  commentAndDiscuss: "Post comments & @mentions",
};

export const DEFAULT_ROLE_PERMISSIONS: Record<ManagementRole, Record<ManagementPermission, boolean>> = {
  administrator: {
    manageWorkspace: true,
    manageUsers: true,
    manageProjects: true,
    manageTasks: true,
    manageRoadmap: true,
    manageFeedback: true,
    manageTemplates: true,
    editAssignedTasks: true,
    submitIdeasAndFeedback: true,
    commentAndDiscuss: true,
  },
  product_manager: {
    manageWorkspace: false,
    manageUsers: false,
    manageProjects: true,
    manageTasks: true,
    manageRoadmap: true,
    manageFeedback: true,
    manageTemplates: true,
    editAssignedTasks: true,
    submitIdeasAndFeedback: true,
    commentAndDiscuss: true,
  },
  team_lead: {
    manageWorkspace: false,
    manageUsers: false,
    manageProjects: true,
    manageTasks: true,
    manageRoadmap: false,
    manageFeedback: true,
    manageTemplates: true,
    editAssignedTasks: true,
    submitIdeasAndFeedback: true,
    commentAndDiscuss: true,
  },
  team_member: {
    manageWorkspace: false,
    manageUsers: false,
    manageProjects: false,
    manageTasks: false,
    manageRoadmap: false,
    manageFeedback: false,
    manageTemplates: false,
    editAssignedTasks: true,
    submitIdeasAndFeedback: true,
    commentAndDiscuss: true,
  },
  viewer: {
    manageWorkspace: false,
    manageUsers: false,
    manageProjects: false,
    manageTasks: false,
    manageRoadmap: false,
    manageFeedback: false,
    manageTemplates: false,
    editAssignedTasks: false,
    submitIdeasAndFeedback: false,
    commentAndDiscuss: false,
  },
};

export function resolveManagementRole(crmRole: UserRole, storedManagementRole?: unknown): ManagementRole {
  if (crmRole === "admin") return "administrator";
  if (
    storedManagementRole === "product_manager"
    || storedManagementRole === "team_lead"
    || storedManagementRole === "team_member"
    || storedManagementRole === "viewer"
  ) {
    return storedManagementRole;
  }
  return "team_member";
}

export function hasManagementPermission(
  role: ManagementRole,
  permission: ManagementPermission,
  config?: Pick<ManagementConfig, "rolePermissions"> | null,
): boolean {
  if (role === "administrator") return true;
  const custom = config?.rolePermissions?.[role]?.[permission];
  if (typeof custom === "boolean") return custom;
  return DEFAULT_ROLE_PERMISSIONS[role][permission];
}
