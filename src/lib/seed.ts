import type { CRMState, LeadStage, WorkspaceCurrency, WorkspaceSettings } from "@/lib/types";

const dateAtOffset = (days: number, hour = 11) => {
  const today = istCalendarDate(new Date());
  return new Date(Date.UTC(today.year, today.month - 1, today.day + days, hour, 0) - 330 * 60_000).toISOString();
};

const created = (daysAgo: number) => {
  const today = istCalendarDate(new Date());
  return new Date(Date.UTC(today.year, today.month - 1, today.day - daysAgo, 9, 30) - 330 * 60_000).toISOString();
};

function istCalendarDate(date: Date) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  return { year: get("year"), month: get("month"), day: get("day") };
}

const stages: LeadStage[] = [
  "Created",
  "Prospects",
  "Contacted",
  "Qualified",
  "Not Interested",
  "Interested",
  "Demo Booked",
  "Won",
  "Lost",
];

export const LEAD_SOURCES = ["Website", "Referral", "LinkedIn", "Event", "Manual entry", "Other"] as const;

export const WORKSPACE_TIMEZONES = [
  { value: "Asia/Kolkata", label: "Asia/Kolkata (UTC+05:30)" },
  { value: "UTC", label: "UTC (UTC+00:00)" },
  { value: "America/New_York", label: "America/New_York (Eastern)" },
  { value: "America/Los_Angeles", label: "America/Los_Angeles (Pacific)" },
  { value: "Europe/London", label: "Europe/London (UK)" },
  { value: "Asia/Dubai", label: "Asia/Dubai (UTC+04:00)" },
  { value: "Asia/Singapore", label: "Asia/Singapore (UTC+08:00)" },
] as const;

export const WORKSPACE_CURRENCIES: { value: WorkspaceCurrency; label: string }[] = [
  { value: "INR", label: "INR (₹)" },
  { value: "USD", label: "USD ($)" },
  { value: "EUR", label: "EUR (€)" },
  { value: "GBP", label: "GBP (£)" },
];

export const DEFAULT_WORKSPACE_SETTINGS: WorkspaceSettings = {
  name: "Luminyde CRM",
  subtitle: "Sales workspace",
  logoUrl: "",
  timezone: "Asia/Kolkata",
  currency: "INR",
  defaultLeadStage: "Created",
  defaultLeadSource: "Website",
  skipImportDuplicates: true,
};

export const seedState: CRMState = {
  currentUserId: "user-asif",
  users: [
    { id: "user-asif", name: "Asif", email: "asif@example.com", role: "admin", color: "#1FA463", slackUserId: null },
    { id: "user-anita", name: "Anita Rao", email: "anita@example.com", role: "member", color: "#B36C50", slackUserId: null },
    { id: "user-vikram", name: "Vikram Shah", email: "vikram@example.com", role: "member", color: "#7365A4", slackUserId: null },
    { id: "user-samira", name: "Samira Khan", email: "samira@example.com", role: "member", color: "#C08A36", slackUserId: null },
    { id: "user-dev", name: "Dev Malhotra", email: "dev@example.com", role: "member", color: "#4D7C93", slackUserId: null },
  ],
  leads: [
    { id: "lead-rahul", name: "Rahul Sharma", email: "rahul.sharma@example.com", phone: "+91 98765 43021", company: "Luminyde Labs", website: "", source: "Website", stage: "Demo Booked", ownerId: "user-asif", description: "Looking for a customer onboarding platform for a 40-person sales team. Interested in workflow automation and reporting.", createdAt: created(12), updatedAt: created(1) },
    { id: "lead-priya", name: "Priya Mehta", email: "priya.mehta@example.com", phone: "+91 98102 11458", company: "Mosaic Health", website: "", source: "Referral", stage: "Interested", ownerId: "user-anita", description: "Referred by the partnerships team. Asked for a short overview and pricing for a pilot.", createdAt: created(8), updatedAt: created(2) },
    { id: "lead-arjun", name: "Arjun Nair", email: "arjun.nair@example.com", phone: "+91 98470 22516", company: "Harbor & Pine", website: "", source: "LinkedIn", stage: "Qualified", ownerId: "user-vikram", description: "Operations lead evaluating two vendors. Budget and target dates confirmed.", createdAt: created(18), updatedAt: created(4) },
    { id: "lead-neha", name: "Neha Patel", email: "neha.patel@example.com", phone: "+91 98250 66143", company: "Brightpath Education", website: "", source: "Referral", stage: "Won", ownerId: "user-samira", description: "Converted after a successful team demonstration. Handoff to customer success is due this week.", createdAt: created(31), updatedAt: created(1) },
    { id: "lead-kabir", name: "Kabir Sethi", email: "kabir.sethi@example.com", phone: "+91 98111 73480", company: "Fieldnote Design", website: "", source: "Event", stage: "Created", ownerId: "user-asif", description: "Met at the Product Leaders Meetup. Follow up with a concise overview.", createdAt: created(3), updatedAt: created(3) },
    { id: "lead-isha", name: "Isha Menon", email: "isha.menon@example.com", phone: "+91 98461 88931", company: "Greenline Foods", website: "", source: "Website", stage: "Interested", ownerId: "user-dev", description: "Requested a workflow review for a distributed sales team.", createdAt: created(6), updatedAt: created(1) },
    { id: "lead-rohan", name: "Rohan Desai", email: "rohan.desai@example.com", phone: "+91 98200 58724", company: "Atlas Freight", website: "", source: "Manual entry", stage: "Not Interested", ownerId: "user-vikram", description: "Timing is not right this quarter. Permission to reconnect next quarter.", createdAt: created(24), updatedAt: created(10) },
    { id: "lead-ayesha", name: "Ayesha Khan", email: "ayesha.khan@example.com", phone: "+91 98190 74063", company: "Cedar House Studio", website: "", source: "Website", stage: "Qualified", ownerId: "user-anita", description: "Small team with a clear need for shared follow-up reminders and account notes.", createdAt: created(10), updatedAt: created(3) },
  ],
  tasks: [
    { id: "task-rahul-demo", leadId: "lead-rahul", title: "Run product demonstration", description: "Focus on team assignment and follow-up reminders.", assignedTo: "user-asif", dueAt: dateAtOffset(0, 15), status: "Pending", completedAt: null, createdAt: created(2) },
    { id: "task-priya-call", leadId: "lead-priya", title: "Call about pilot scope", description: "Confirm number of users and onboarding window.", assignedTo: "user-anita", dueAt: dateAtOffset(0, 16), status: "Pending", completedAt: null, createdAt: created(1) },
    { id: "task-kabir-email", leadId: "lead-kabir", title: "Send introductory overview", description: "Include the short product brief and ask about next steps.", assignedTo: "user-asif", dueAt: dateAtOffset(-1, 10), status: "Pending", completedAt: null, createdAt: created(2) },
    { id: "task-arjun-followup", leadId: "lead-arjun", title: "Share security overview", description: "Send the requested security summary.", assignedTo: "user-vikram", dueAt: dateAtOffset(1, 11), status: "Pending", completedAt: null, createdAt: created(1) },
    { id: "task-neha-handoff", leadId: "lead-neha", title: "Complete customer handoff", description: "Share success criteria and implementation contacts.", assignedTo: "user-samira", dueAt: dateAtOffset(2, 14), status: "Pending", completedAt: null, createdAt: created(1) },
    { id: "task-isha-review", leadId: "lead-isha", title: "Review workflow requirements", description: "Prepare questions for the discovery call.", assignedTo: "user-dev", dueAt: dateAtOffset(-2, 13), status: "Pending", completedAt: null, createdAt: created(4) },
    { id: "task-ayesha-done", leadId: "lead-ayesha", title: "Send qualification notes", description: "Summary sent after the first call.", assignedTo: "user-anita", dueAt: dateAtOffset(-1, 12), status: "Completed", completedAt: dateAtOffset(-1, 12), createdAt: created(3) },
  ],
  comments: [
    { id: "comment-rahul-1", leadId: "lead-rahul", userId: "user-anita", content: "The team is especially interested in ownership and reminders. @Asif please make sure those are included in the demo.", mentions: ["user-asif"], createdAt: dateAtOffset(-1, 14) },
    { id: "comment-priya-1", leadId: "lead-priya", userId: "user-anita", content: "Referral came through the partner network. They are hoping to start with a small pilot.", mentions: [], createdAt: dateAtOffset(-2, 10) },
    { id: "comment-kabir-1", leadId: "lead-kabir", userId: "user-asif", content: "Good conversation at the meetup. Follow up while the discussion is still fresh.", mentions: [], createdAt: dateAtOffset(-2, 16) },
  ],
  stageHistory: [
    { id: "history-rahul", leadId: "lead-rahul", from: "Interested", to: "Demo Booked", changedBy: "user-asif", createdAt: dateAtOffset(-1, 11) },
    { id: "history-priya", leadId: "lead-priya", from: "Qualified", to: "Interested", changedBy: "user-anita", createdAt: dateAtOffset(-2, 12) },
    { id: "history-neha", leadId: "lead-neha", from: "Demo Booked", to: "Won", changedBy: "user-samira", createdAt: dateAtOffset(-1, 15) },
  ],
  revenueProducts: [
    { id: "product-starter", name: "Luminyde Starter", description: "Core CRM tools for small teams.", category: "Subscription", monthlyPrice: 2500, yearlyPrice: 25000, active: true, createdAt: created(60), updatedAt: created(60) },
    { id: "product-growth", name: "Luminyde Growth", description: "Automation and shared reporting for growing teams.", category: "Subscription", monthlyPrice: 7500, yearlyPrice: 75000, active: true, createdAt: created(54), updatedAt: created(54) },
    { id: "product-enterprise", name: "Luminyde Enterprise", description: "Advanced rollout with onboarding support.", category: "Enterprise", monthlyPrice: 18000, yearlyPrice: 180000, active: true, createdAt: created(42), updatedAt: created(42) },
  ],
  revenues: [
    { id: "revenue-rahul", productId: "product-growth", productName: "Luminyde Growth", leadId: "lead-rahul", salesRepId: "user-asif", billingCycle: "yearly", unitPrice: 75000, discountPercent: 10, amount: 67500, status: "paid", bookedAt: dateAtOffset(-2, 11), notes: "Annual plan, paid in full.", createdBy: "user-asif", createdAt: dateAtOffset(-2, 11) },
    { id: "revenue-priya", productId: "product-starter", productName: "Luminyde Starter", leadId: "lead-priya", salesRepId: "user-anita", billingCycle: "monthly", unitPrice: 2500, discountPercent: 0, amount: 2500, status: "booked", bookedAt: dateAtOffset(-1, 15), notes: "Pilot subscription.", createdBy: "user-anita", createdAt: dateAtOffset(-1, 15) },
    { id: "revenue-arjun", productId: "product-enterprise", productName: "Luminyde Enterprise", leadId: "lead-arjun", salesRepId: "user-vikram", billingCycle: "yearly", unitPrice: 180000, discountPercent: 15, amount: 153000, status: "paid", bookedAt: dateAtOffset(-8, 10), notes: "Annual agreement.", createdBy: "user-vikram", createdAt: dateAtOffset(-8, 10) },
    { id: "revenue-neha", productId: "product-growth", productName: "Luminyde Growth", leadId: "lead-neha", salesRepId: "user-samira", billingCycle: "yearly", unitPrice: 75000, discountPercent: 5, amount: 71250, status: "paid", bookedAt: dateAtOffset(-22, 12), notes: "Yearly plan with a partner discount.", createdBy: "user-samira", createdAt: dateAtOffset(-22, 12) },
    { id: "revenue-isha", productId: "product-starter", productName: "Luminyde Starter", leadId: "lead-isha", salesRepId: "user-dev", billingCycle: "monthly", unitPrice: 2500, discountPercent: 0, amount: 2500, status: "cancelled", bookedAt: dateAtOffset(-4, 9), notes: "Cancelled during onboarding.", createdBy: "user-dev", createdAt: dateAtOffset(-4, 9) },
    { id: "revenue-ayesha", productId: "product-growth", productName: "Luminyde Growth", leadId: "lead-ayesha", salesRepId: "user-anita", billingCycle: "yearly", unitPrice: 75000, discountPercent: 8, amount: 69000, status: "booked", bookedAt: dateAtOffset(-15, 14), notes: "Awaiting first payment.", createdBy: "user-anita", createdAt: dateAtOffset(-15, 14) },
  ],
};

export const LEAD_STAGES = stages;
