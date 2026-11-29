import type { CRMUser, LeadStage, LeadTask, WorkspaceCurrency } from "@/lib/types";

let activeTimezone = "Asia/Kolkata";
let activeCurrency: WorkspaceCurrency = "INR";

export function setFormattingPreferences(prefs: { timezone?: string; currency?: WorkspaceCurrency }) {
  if (prefs.timezone) activeTimezone = prefs.timezone;
  if (prefs.currency) activeCurrency = prefs.currency;
}

export function currencySymbol(currency: WorkspaceCurrency = activeCurrency): string {
  switch (currency) {
    case "USD":
      return "$";
    case "EUR":
      return "€";
    case "GBP":
      return "£";
    default:
      return "₹";
  }
}

export const stageClass: Record<LeadStage, string> = {
  Created: "stage-created",
  Prospects: "stage-prospects",
  Contacted: "stage-contacted",
  Qualified: "stage-qualified",
  "Not Interested": "stage-not-interested",
  Interested: "stage-interested",
  "Demo Booked": "stage-demo-booked",
  Won: "stage-won",
  Lost: "stage-lost",
};

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("");
}

export function formatDate(value: string | Date, options?: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("en-IN", options ?? { day: "numeric", month: "short", year: "numeric", timeZone: activeTimezone }).format(new Date(value));
}

export function formatTime(value: string | Date) {
  return new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: activeTimezone }).format(new Date(value));
}

export function formatCurrency(value: number, currency: WorkspaceCurrency = activeCurrency) {
  const locale = currency === "INR" ? "en-IN" : "en-US";
  return new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: 2 }).format(value);
}

export function formatRelativeDay(value: string | Date) {
  const dayParts = (date: Date) => {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: activeTimezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
    const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
    return { year: get("year"), month: get("month"), day: get("day") };
  };
  const target = dayParts(new Date(value));
  const today = dayParts(new Date());
  const diff = Math.round((Date.UTC(target.year, target.month - 1, target.day) - Date.UTC(today.year, today.month - 1, today.day)) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  return formatDate(value, { day: "numeric", month: "short", timeZone: activeTimezone });
}

export function taskIsOverdue(task: LeadTask) {
  return task.status === "Pending" && new Date(task.dueAt).getTime() < Date.now();
}

export function userName(users: CRMUser[], id: string) {
  return users.find((user) => user.id === id)?.name ?? "Unassigned";
}

export function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function sortedMentionNames(users: CRMUser[]) {
  return users
    .map((user) => ({ user, name: user.name.trim() }))
    .filter((entry) => entry.name.length > 0)
    .sort((a, b) => b.name.length - a.name.length);
}

/**
 * Extracts unique users referenced via `@Name` in a comment, matching longer names first
 * so prefix-overlapping names (e.g. `@asif` vs `@asif1`) never mis-attribute mentions.
 */
export function extractMentionedUsers(content: string, users: CRMUser[]): CRMUser[] {
  const entries = sortedMentionNames(users);
  if (!entries.length || !content) return [];
  const pattern = new RegExp(`(^|[\\s(])@(${entries.map((entry) => escapeRegExp(entry.name)).join("|")})(?=\\s|$|[,.!?;:)])`, "gi");
  const byLowerName = new Map(entries.map((entry) => [entry.name.toLowerCase(), entry.user]));
  const matched = new Map<string, CRMUser>();
  for (const match of content.matchAll(pattern)) {
    const user = byLowerName.get(match[2].toLowerCase());
    if (user && !matched.has(user.id)) matched.set(user.id, user);
  }
  return Array.from(matched.values());
}

/**
 * Builds a regex for splitting comment content into plain chunks and `@Name` tokens.
 */
export function buildMentionHighlightPattern(users: CRMUser[]): RegExp | null {
  const entries = sortedMentionNames(users);
  if (!entries.length) return null;
  return new RegExp(`(@(?:${entries.map((entry) => escapeRegExp(entry.name)).join("|")})(?=\\s|$|[,.!?;:)]))`, "gi");
}

export function websiteHref(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(candidate);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : "";
  } catch {
    return "";
  }
}
