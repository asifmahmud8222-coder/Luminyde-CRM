export type LeadStage =
  | "Created"
  | "Prospects"
  | "Contacted"
  | "Qualified"
  | "Not Interested"
  | "Interested"
  | "Demo Booked"
  | "Won"
  | "Lost";

export type TaskStatus = "Pending" | "Completed" | "Cancelled";
export type UserRole = "admin" | "member";
export type RevenueBillingCycle = "monthly" | "yearly";
export type RevenueStatus = "booked" | "paid" | "cancelled";
export type WorkspaceCurrency = "INR" | "USD" | "EUR" | "GBP";

export interface WorkspaceSettings {
  name: string;
  subtitle: string;
  logoUrl: string;
  timezone: string;
  currency: WorkspaceCurrency;
  defaultLeadStage: LeadStage;
  defaultLeadSource: string;
  skipImportDuplicates: boolean;
}

export interface NotificationOutcome {
  recipientId: string;
  recipientName: string;
  status: "delivered" | "skipped" | "failed";
  reason?: string;
}

export interface NotificationDispatchSummary {
  processed: number;
  delivered: number;
  skipped: number;
  failed: number;
  outcomes: NotificationOutcome[];
}

export interface CRMUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  color: string;
  slackUserId?: string | null;
}

export interface Lead {
  id: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  website: string;
  source: string;
  stage: LeadStage;
  ownerId: string;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export interface LeadTask {
  id: string;
  leadId: string;
  title: string;
  description: string;
  assignedTo: string;
  dueAt: string;
  status: TaskStatus;
  completedAt: string | null;
  createdAt: string;
}

export interface LeadComment {
  id: string;
  leadId: string;
  userId: string;
  content: string;
  mentions: string[];
  createdAt: string;
}

export interface StageChange {
  id: string;
  leadId: string;
  from: LeadStage | null;
  to: LeadStage;
  changedBy: string;
  createdAt: string;
}

export interface RevenueProduct {
  id: string;
  name: string;
  description: string;
  category: string;
  monthlyPrice: number | null;
  yearlyPrice: number | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RevenueEntry {
  id: string;
  productId: string;
  productName: string;
  leadId: string;
  salesRepId: string;
  billingCycle: RevenueBillingCycle;
  unitPrice: number;
  discountPercent: number;
  amount: number;
  status: RevenueStatus;
  bookedAt: string;
  notes: string;
  createdBy: string;
  createdAt: string;
}

export interface CRMState {
  users: CRMUser[];
  leads: Lead[];
  tasks: LeadTask[];
  comments: LeadComment[];
  stageHistory: StageChange[];
  revenueProducts: RevenueProduct[];
  revenues: RevenueEntry[];
  currentUserId: string;
}

export type LeadInput = Omit<Lead, "id" | "createdAt" | "updatedAt">;
export type LeadImportInput = LeadInput & Partial<Pick<Lead, "createdAt" | "updatedAt">>;
export type TaskInput = Omit<LeadTask, "id" | "createdAt" | "completedAt">;
export type RevenueProductInput = Omit<RevenueProduct, "id" | "createdAt" | "updatedAt">;
export type RevenueInput = Omit<RevenueEntry, "id" | "productName" | "amount" | "createdBy" | "createdAt">;
