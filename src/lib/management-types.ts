import type { UserRole } from "@/lib/types";

export type ManagementRole =
  | "administrator"
  | "product_manager"
  | "team_lead"
  | "team_member"
  | "viewer";

export type ManagementPermission =
  | "manageWorkspace"
  | "manageUsers"
  | "manageProjects"
  | "manageTasks"
  | "manageRoadmap"
  | "manageFeedback"
  | "manageTemplates"
  | "editAssignedTasks"
  | "submitIdeasAndFeedback"
  | "commentAndDiscuss";

export type ManagementTab =
  | "dashboard"
  | "tasks"
  | "projects"
  | "roadmap"
  | "feedback"
  | "calendar"
  | "team"
  | "customize";

export type TaskViewMode = "list" | "kanban" | "calendar" | "timeline";
export type TaskGroupBy = "none" | "status" | "priority" | "assignee" | "project" | "category";
export type TaskSortBy = "deadline" | "priority" | "updatedAt" | "title" | "status";

export type CustomFieldType = "text" | "dropdown" | "date" | "number" | "checkbox";
export type CustomFieldTarget = "task" | "project";
export type CustomFieldValue = string | number | boolean;

export type RoadmapBucket = "Now" | "Next" | "Later" | "Unscheduled";
export type FeedbackType = "Bug" | "Customer Feedback" | "Feature Request" | "UX Issue" | "Performance" | "Data Issue";
export type FeedbackSeverity = "Critical" | "High" | "Medium" | "Low";
export type FeedbackStatus = "New" | "Triaged" | "In Progress" | "Waiting on Customer" | "Resolved" | "Closed";
export type CalendarEventType = "Meeting" | "Product Release" | "Event" | "Planned Activity" | "Important Date";

export interface ManagementUser {
  id: string;
  name: string;
  email: string;
  crmRole: UserRole;
  managementRole: ManagementRole;
  color: string;
  avatarUrl: string;
}

export interface StatusOption {
  id: string;
  label: string;
  color: string;
  kind?: "todo" | "active" | "blocked" | "done";
}

export interface PriorityOption {
  id: string;
  label: string;
  color: string;
  weight: number;
}

export interface ManagementCustomField {
  id: string;
  target: CustomFieldTarget;
  label: string;
  type: CustomFieldType;
  options: string[];
  required: boolean;
}

export interface ManagementAttachment {
  id: string;
  name: string;
  url: string;
  kind: "link" | "image" | "video" | "document";
  sizeLabel: string;
  uploadedBy: string;
  createdAt: string;
}

export interface ManagementChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface ManagementComment {
  id: string;
  authorId: string;
  body: string;
  mentions: string[];
  attachments: ManagementAttachment[];
  createdAt: string;
}

export interface ManagementActivityItem {
  id: string;
  actorId: string;
  action: string;
  detail: string;
  createdAt: string;
  entityType?: "task" | "project" | "idea" | "feedback" | "event" | "announcement" | "config";
  entityId?: string;
  entityTitle?: string;
}

export interface ManagementTask {
  id: string;
  title: string;
  description: string;
  category: string;
  projectId: string;
  assigneeId: string;
  priority: string;
  startDate: string;
  deadline: string;
  status: string;
  tags: string[];
  attachments: ManagementAttachment[];
  checklist: ManagementChecklistItem[];
  comments: ManagementComment[];
  completionCriteria: string;
  customFields: Record<string, CustomFieldValue>;
  history: ManagementActivityItem[];
  sourceIdeaId?: string;
  sourceFeedbackId?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectMilestone {
  id: string;
  title: string;
  description: string;
  dueDate: string;
  ownerId: string;
  status: "Pending" | "Completed" | "At Risk";
}

export interface ManagementProject {
  id: string;
  name: string;
  description: string;
  ownerId: string;
  memberIds: string[];
  status: string;
  startDate: string;
  targetDate: string;
  milestones: ProjectMilestone[];
  comments: ManagementComment[];
  attachments: ManagementAttachment[];
  customFields: Record<string, CustomFieldValue>;
  history: ManagementActivityItem[];
  sourceIdeaId?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ManagementIdea {
  id: string;
  title: string;
  problemDescription: string;
  proposedSolution: string;
  intendedFor: string;
  expectedImpact: "High" | "Medium" | "Low";
  impactNotes: string;
  estimatedEffort: "XS" | "S" | "M" | "L" | "XL";
  source: string;
  attachments: ManagementAttachment[];
  comments: ManagementComment[];
  votes: string[];
  status: string;
  roadmapBucket: RoadmapBucket;
  roadmapPeriod: string;
  linkedProjectId?: string;
  linkedTaskId?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ManagementFeedback {
  id: string;
  title: string;
  description: string;
  issueType: FeedbackType;
  severity: FeedbackSeverity;
  projectId: string;
  customerName: string;
  attachments: ManagementAttachment[];
  reportedBy: string;
  assignedTo: string;
  status: FeedbackStatus;
  comments: ManagementComment[];
  linkedTaskId?: string;
  linkedIdeaId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ManagementCalendarEvent {
  id: string;
  title: string;
  description: string;
  eventType: CalendarEventType;
  date: string;
  time: string;
  projectId: string;
  participantIds: string[];
  createdBy: string;
  createdAt: string;
}

export interface ManagementTemplate {
  id: string;
  kind: "task" | "project";
  name: string;
  description: string;
  category: string;
  priority: string;
  defaultStatus: string;
  completionCriteria: string;
  tags: string[];
  checklist: string[];
  createdBy: string;
  createdAt: string;
}

export type SavedViewScope = "tasks" | "projects" | "feedback" | "roadmap" | "calendar";

export interface ManagementSavedView {
  id: string;
  name: string;
  scope: SavedViewScope;
  ownerId: string | null;
  shared: boolean;
  filters: {
    query?: string;
    assigneeId?: string;
    priority?: string;
    status?: string;
    category?: string;
    projectId?: string;
    severity?: string;
    overdueOnly?: boolean;
    dueThisWeek?: boolean;
    blockedOnly?: boolean;
    assignedToMe?: boolean;
    groupBy?: TaskGroupBy;
    sortBy?: TaskSortBy;
    viewMode?: TaskViewMode;
  };
}

export type DashboardSectionId =
  | "assigned_to_me"
  | "due_today"
  | "overdue"
  | "high_priority"
  | "in_progress"
  | "blocked"
  | "upcoming_deadlines"
  | "active_projects"
  | "recent_activity"
  | "upcoming_milestones";

export interface DashboardSectionPref {
  id: DashboardSectionId;
  label: string;
  visible: boolean;
  order: number;
}

export interface NotificationPrefs {
  assignments: boolean;
  reassignments: boolean;
  deadlineChanges: boolean;
  commentsAndMentions: boolean;
  completions: boolean;
  overdueAlerts: boolean;
  blockedAlerts: boolean;
  projectUpdates: boolean;
  newFeedback: boolean;
  announcements: boolean;
}

export interface ManagementNotification {
  id: string;
  kind:
    | "assignment"
    | "reassignment"
    | "deadline"
    | "mention"
    | "completion"
    | "overdue"
    | "blocked"
    | "project"
    | "feedback"
    | "announcement";
  title: string;
  message: string;
  recipientIds: string[];
  readBy: string[];
  actorId: string;
  entityType?: "task" | "project" | "idea" | "feedback" | "event" | "announcement";
  entityId?: string;
  createdAt: string;
}

export interface ManagementConfig {
  taskStatuses: StatusOption[];
  priorityLevels: PriorityOption[];
  taskCategories: string[];
  projectStatuses: StatusOption[];
  ideaStages: string[];
  roadmapPeriods: string[];
  tags: { id: string; label: string; color: string }[];
  customFields: ManagementCustomField[];
  rolePermissions: Record<ManagementRole, Record<ManagementPermission, boolean>>;
  notificationPrefs: NotificationPrefs;
  defaultDashboardLayout: DashboardSectionPref[];
}

export interface ManagementState {
  schemaReady: boolean;
  config: ManagementConfig;
  dashboardLayout: DashboardSectionPref[];
  users: ManagementUser[];
  projects: ManagementProject[];
  tasks: ManagementTask[];
  ideas: ManagementIdea[];
  feedback: ManagementFeedback[];
  events: ManagementCalendarEvent[];
  templates: ManagementTemplate[];
  savedViews: ManagementSavedView[];
  notifications: ManagementNotification[];
  activityFeed: ManagementActivityItem[];
}
