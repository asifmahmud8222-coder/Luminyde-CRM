import { createServiceClient } from "@/lib/server/supabase";
import { appBaseUrl, decryptToken } from "@/lib/server/tokens";
import { getWorkspaceSettings } from "@/lib/server/workspace";
import type { NotificationDispatchSummary, NotificationOutcome } from "@/lib/types";

export type { NotificationDispatchSummary, NotificationOutcome };

interface OutboxItem {
  id: string;
  recipient_id: string;
  kind: "followup" | "mention";
  lead_id: string;
  task_id: string | null;
  comment_id: string | null;
  attempts: number;
}

export interface SlackWorkspaceMember {
  id: string;
  name: string;
  realName: string;
  email: string | null;
}

export async function slackCall<T>(token: string, method: string, payload?: Record<string, unknown>, httpMethod: "POST" | "GET" = "POST"): Promise<T> {
  const url = new URL(`https://slack.com/api/${method}`);
  let response: Response;
  if (httpMethod === "GET") {
    if (payload) {
      for (const [key, value] of Object.entries(payload)) {
        if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
      }
    }
    response = await fetch(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
  } else {
    response = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify(payload ?? {}),
      cache: "no-store",
    });
  }
  const result = await response.json() as T & { ok?: boolean; error?: string };
  if (!response.ok || result.ok === false) {
    const errorCode = result.error ?? response.statusText;
    if (errorCode === "messages_tab_disabled") {
      throw new Error("Slack blocked this DM because the app's Messages Tab is disabled (messages_tab_disabled). In api.slack.com/apps -> select your Slack app -> Features -> App Home -> Show Tabs -> turn Messages Tab ON.");
    }
    throw new Error(`Slack ${method}: ${errorCode}`);
  }
  return result;
}

function escapeSlackText(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function dateForSlack(value: string, timeZone = "Asia/Kolkata") {
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone, timeZoneName: "short" }).format(new Date(value));
}

export async function getWorkspaceSlackToken(service = createServiceClient()): Promise<string | null> {
  const { data, error } = await service
    .from("integration_connections")
    .select("access_token_ciphertext")
    .eq("provider", "slack")
    .eq("connection_scope", "workspace")
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data?.access_token_ciphertext) return null;
  return decryptToken(data.access_token_ciphertext);
}

/**
 * Fetches human (non-bot, non-deleted) Slack workspace members when `users:read` is granted.
 */
export async function listSlackWorkspaceMembers(token: string): Promise<{ members: SlackWorkspaceMember[]; missingScope: boolean }> {
  try {
    const members: SlackWorkspaceMember[] = [];
    let cursor: string | undefined;
    do {
      const page = await slackCall<{
        members?: Array<{
          id?: string;
          name?: string;
          deleted?: boolean;
          is_bot?: boolean;
          is_app_user?: boolean;
          real_name?: string;
          profile?: { email?: string; display_name?: string; real_name?: string };
        }>;
        response_metadata?: { next_cursor?: string };
      }>(token, "users.list", { limit: 200, ...(cursor ? { cursor } : {}) }, "GET");
      for (const item of page.members ?? []) {
        if (!item.id || item.deleted || item.is_bot || item.is_app_user || item.id === "USLACKBOT") continue;
        members.push({
          id: item.id,
          name: item.profile?.display_name || item.real_name || item.profile?.real_name || item.name || item.id,
          realName: item.real_name || item.profile?.real_name || item.name || item.id,
          email: item.profile?.email?.toLowerCase() ?? null,
        });
      }
      cursor = page.response_metadata?.next_cursor || undefined;
    } while (cursor);
    return { members, missingScope: false };
  } catch (cause) {
    if (cause instanceof Error && cause.message.includes("missing_scope")) {
      return { members: [], missingScope: true };
    }
    throw cause;
  }
}

async function resolveSlackUserIdByEmail(token: string, email: string): Promise<{ slackUserId: string | null; missingScope: boolean }> {
  const trimmed = email.trim();
  if (!trimmed) return { slackUserId: null, missingScope: false };
  try {
    const lookup = await slackCall<{ user?: { id?: string } }>(token, "users.lookupByEmail", { email: trimmed }, "GET");
    return { slackUserId: lookup.user?.id ?? null, missingScope: false };
  } catch (cause) {
    if (cause instanceof Error && cause.message.includes("missing_scope")) {
      return { slackUserId: null, missingScope: true };
    }
    if (cause instanceof Error && cause.message.includes("users_not_found")) {
      return { slackUserId: null, missingScope: false };
    }
    throw cause;
  }
}

/**
 * Matches unlinked CRM profiles with Slack accounts by email and stores their `slack_user_id`.
 */
export async function syncSlackProfilesFromWorkspace(token: string, service = createServiceClient()): Promise<{ updated: number; missingScope: boolean }> {
  const { data: unlinked, error } = await service.from("profiles").select("id,email").is("slack_user_id", null);
  if (error) throw error;
  if (!unlinked?.length) return { updated: 0, missingScope: false };

  let updated = 0;
  let missingScope = false;

  const { members, missingScope: listMissingScope } = await listSlackWorkspaceMembers(token);
  if (!listMissingScope && members.some((m) => m.email)) {
    const byEmail = new Map(members.filter((m) => m.email).map((m) => [m.email!, m.id]));
    for (const profile of unlinked) {
      const email = String(profile.email ?? "").trim().toLowerCase();
      const matchedId = email ? byEmail.get(email) : undefined;
      if (matchedId) {
        const { error: updateError } = await service.from("profiles").update({ slack_user_id: matchedId }).eq("id", profile.id);
        if (!updateError) updated += 1;
      }
    }
    return { updated, missingScope: false };
  }

  for (const profile of unlinked) {
    const email = String(profile.email ?? "").trim();
    if (!email) continue;
    const result = await resolveSlackUserIdByEmail(token, email);
    if (result.missingScope) {
      missingScope = true;
      break;
    }
    if (result.slackUserId) {
      const { error: updateError } = await service.from("profiles").update({ slack_user_id: result.slackUserId }).eq("id", profile.id);
      if (!updateError) updated += 1;
    }
  }
  return { updated, missingScope };
}

/**
 * Processes due `notification_outbox` items (all due rows, or scoped to a single `commentId`).
 */
export async function processDueNotifications(options?: { commentId?: string }): Promise<NotificationDispatchSummary> {
  const service = createServiceClient();
  const now = new Date().toISOString();
  let query = service
    .from("notification_outbox")
    .select("id,recipient_id,kind,lead_id,task_id,comment_id,attempts")
    .eq("status", "queued")
    .lte("scheduled_at", now)
    .order("scheduled_at")
    .limit(50);

  if (options?.commentId) {
    query = query.eq("kind", "mention").eq("comment_id", options.commentId);
  }

  const { data: dueItems, error: queueError } = await query;
  if (queueError) throw queueError;

  let delivered = 0;
  let skipped = 0;
  let failed = 0;
  const outcomes: NotificationOutcome[] = [];
  const processedRecipientIds = new Set<string>();
  const base = appBaseUrl();
  const workspaceSettings = await getWorkspaceSettings();

  for (const item of (dueItems ?? []) as OutboxItem[]) {
    processedRecipientIds.add(item.recipient_id);
    const nextAttempt = item.attempts + 1;
    const { data: claimed, error: claimError } = await service
      .from("notification_outbox")
      .update({ status: "processing", attempts: nextAttempt })
      .eq("id", item.id)
      .eq("status", "queued")
      .select("id")
      .maybeSingle();
    if (claimError || !claimed) {
      skipped += 1;
      continue;
    }

    let recipientName = "Team member";
    try {
      let task: { title: string; description: string; due_at: string; assigned_to: string; status: string } | null = null;
      let comment: { content: string; user_id: string } | null = null;

      if (item.kind === "followup" && item.task_id) {
        const { data, error } = await service.from("lead_tasks").select("title,description,due_at,assigned_to,status").eq("id", item.task_id).maybeSingle();
        if (error) throw error;
        task = data;
        if (!task || task.status !== "Pending") {
          await service.from("notification_outbox").update({ status: "cancelled", last_error: "Task is no longer pending." }).eq("id", item.id);
          skipped += 1;
          continue;
        }
      } else if (item.kind === "mention" && item.comment_id) {
        const { data, error } = await service.from("lead_comments").select("content,user_id").eq("id", item.comment_id).maybeSingle();
        if (error) throw error;
        comment = data;
        if (!comment || comment.user_id === item.recipient_id) {
          const { data: selfProfile } = await service.from("profiles").select("full_name").eq("id", item.recipient_id).maybeSingle();
          recipientName = selfProfile?.full_name || recipientName;
          await service.from("notification_outbox").update({ status: "cancelled", last_error: "Mention no longer needs a separate notification." }).eq("id", item.id);
          skipped += 1;
          outcomes.push({ recipientId: item.recipient_id, recipientName, status: "skipped", reason: "Self-mentions do not send a Slack notification." });
          continue;
        }
      }

      const [{ data: recipient, error: recipientError }, { data: lead, error: leadError }, workspaceToken] = await Promise.all([
        service.from("profiles").select("full_name,email,slack_user_id,role").eq("id", item.recipient_id).maybeSingle(),
        service.from("leads").select("name,assigned_to").eq("id", item.lead_id).maybeSingle(),
        getWorkspaceSlackToken(service),
      ]);
      if (recipientError || leadError) throw recipientError || leadError;
      if (recipient?.full_name) recipientName = recipient.full_name;
      if (!lead) throw new Error("The customer record is no longer available.");
      if (!lead.assigned_to && recipient?.role !== "admin") {
        const reason = "Unassigned leads are restricted to administrators.";
        await service.from("notification_outbox").update({ status: "cancelled", last_error: reason }).eq("id", item.id);
        skipped += 1;
        outcomes.push({ recipientId: item.recipient_id, recipientName, status: "skipped", reason });
        continue;
      }
      if (!workspaceToken) throw new Error("Slack is not connected yet. Connect Slack in Settings.");

      let slackUserId = recipient?.slack_user_id ?? null;
      if (!slackUserId && recipient?.email) {
        const lookup = await resolveSlackUserIdByEmail(workspaceToken, recipient.email);
        if (lookup.slackUserId) {
          slackUserId = lookup.slackUserId;
          await service.from("profiles").update({ slack_user_id: slackUserId }).eq("id", item.recipient_id);
        } else if (lookup.missingScope) {
          throw new Error(`${recipientName} has not linked Slack yet. Reconnect Slack in Settings to auto-match teammates by email, or have them click Connect Slack.`);
        }
      }

      if (!slackUserId) {
        throw new Error(`${recipientName} does not have a matching Slack account linked in Settings.`);
      }

      const opened = await slackCall<{ channel?: { id?: string } }>(workspaceToken, "conversations.open", { users: slackUserId });
      if (!opened.channel?.id) throw new Error("Slack did not return a direct message channel.");

      const leadLink = `${base}/leads/${item.lead_id}`;
      let message: string;
      if (task) {
        message = `Follow-up reminder · ${escapeSlackText(lead.name ?? "Customer")}\n${escapeSlackText(task.title)}${task.description ? `\n${escapeSlackText(task.description)}` : ""}\nScheduled for ${dateForSlack(task.due_at, workspaceSettings.timezone)}\n<${leadLink}|Open customer profile>`;
      } else {
        const { data: author } = await service.from("profiles").select("full_name").eq("id", comment!.user_id).maybeSingle();
        message = `${escapeSlackText(author?.full_name ?? "A teammate")} mentioned you on *${escapeSlackText(lead.name ?? "a customer")}*\n“${escapeSlackText(comment!.content)}”\n<${leadLink}|Open customer profile>`;
      }

      await slackCall(workspaceToken, "chat.postMessage", {
        channel: opened.channel.id,
        text: message,
        unfurl_links: false,
        unfurl_media: false,
      });

      const { error: markError } = await service
        .from("notification_outbox")
        .update({ status: "delivered", delivered_at: new Date().toISOString(), last_error: null })
        .eq("id", item.id);
      if (markError) throw markError;
      delivered += 1;
      outcomes.push({ recipientId: item.recipient_id, recipientName, status: "delivered" });
    } catch (cause) {
      const message = (cause instanceof Error ? cause.message : "Notification delivery failed.").slice(0, 1000);
      const exhausted = nextAttempt >= 5;
      const retryDelayMinutes = [1, 5, 15, 60][Math.min(nextAttempt - 1, 3)];
      const scheduledAt = new Date(Date.now() + retryDelayMinutes * 60_000).toISOString();
      await service
        .from("notification_outbox")
        .update({ status: exhausted ? "failed" : "queued", scheduled_at: scheduledAt, last_error: message })
        .eq("id", item.id);
      failed += 1;
      outcomes.push({ recipientId: item.recipient_id, recipientName, status: "failed", reason: message });
    }
  }

  // Surface any comment mentions that were intentionally not queued by the DB trigger
  // (for example, tagging a non-admin teammate on an unassigned lead).
  if (options?.commentId) {
    const { data: commentMentions } = await service
      .from("comment_mentions")
      .select("profile_id,profiles(full_name,role),lead_comments(lead_id,leads(assigned_to))")
      .eq("comment_id", options.commentId);

    for (const row of (commentMentions ?? []) as Array<{
      profile_id: string;
      profiles?: { full_name?: string; role?: string } | { full_name?: string; role?: string }[] | null;
      lead_comments?: { lead_id?: string; leads?: { assigned_to?: string | null } | { assigned_to?: string | null }[] | null } | { lead_id?: string; leads?: { assigned_to?: string | null } | { assigned_to?: string | null }[] | null }[] | null;
    }>) {
      if (processedRecipientIds.has(row.profile_id)) continue;
      const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
      const comment = Array.isArray(row.lead_comments) ? row.lead_comments[0] : row.lead_comments;
      const lead = comment ? (Array.isArray(comment.leads) ? comment.leads[0] : comment.leads) : null;
      const recipientName = profile?.full_name || "Team member";
      if (lead && !lead.assigned_to && profile?.role !== "admin") {
        skipped += 1;
        outcomes.push({
          recipientId: row.profile_id,
          recipientName,
          status: "skipped",
          reason: `${recipientName} cannot receive notifications for unassigned leads (assign the lead first, or grant admin access).`,
        });
      }
    }
  }

  return {
    processed: (dueItems ?? []).length,
    delivered,
    skipped,
    failed,
    outcomes,
  };
}
