"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BellRing, Check, CircleHelp, Copy, Globe2, KeyRound, LockKeyhole, LogOut, MessageCircle, RefreshCw, ShieldCheck, SlidersHorizontal, UserPlus, UsersRound } from "lucide-react";
import { useCRM } from "@/components/crm-provider";
import { Avatar, Button, Input, PageHeader, Select } from "@/components/ui";
import { WorkspaceSettingsDialog } from "@/components/workspace-settings-dialog";
import { getOperationErrorMessage } from "@/lib/error-message";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { UserRole } from "@/lib/types";

interface IntegrationState {
  slack: boolean;
  slackWorkspaceConnected?: boolean;
  google: boolean;
  workspace: string | null;
}

interface SlackMemberOption {
  id: string;
  name: string;
  realName: string;
  email: string | null;
}

export default function SettingsPage() {
  const router = useRouter();
  const { users, currentUser, remoteMode, refresh, signOut, updateMemberRole, inviteMember, workspace } = useCRM();
  const [loggingOut, setLoggingOut] = useState(false);
  const [showWorkspaceModal, setShowWorkspaceModal] = useState(false);
  const [connections, setConnections] = useState<IntegrationState>({
    slack: Boolean(currentUser.slackUserId),
    slackWorkspaceConnected: Boolean(currentUser.slackUserId),
    google: false,
    workspace: null,
  });
  const [slackMembers, setSlackMembers] = useState<SlackMemberOption[]>([]);
  const [slackMissingScope, setSlackMissingScope] = useState(false);
  const [syncingSlack, setSyncingSlack] = useState(false);
  const [editingSlackUserId, setEditingSlackUserId] = useState<string | null>(null);
  const [manualSlackId, setManualSlackId] = useState("");
  const [savingSlackMap, setSavingSlackMap] = useState<string | null>(null);
  const [showInvite, setShowInvite] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<UserRole>("member");
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState("");
  const [roleError, setRoleError] = useState("");
  const [pendingRole, setPendingRole] = useState<{ userId: string; role: UserRole } | null>(null);
  const [notice, setNotice] = useState("");
  const [generatingLinkFor, setGeneratingLinkFor] = useState<string | null>(null);
  const [generatedLink, setGeneratedLink] = useState<{ title: string; subtitle: string; url: string } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const loadSlackDirectory = useCallback(async () => {
    if (!remoteMode || currentUser.role !== "admin") return;
    try {
      const response = await fetch("/api/integrations/slack/members");
      if (!response.ok) return;
      const data = await response.json() as { connected?: boolean; missingScope?: boolean; members?: SlackMemberOption[] };
      setSlackMissingScope(Boolean(data.missingScope));
      setSlackMembers(data.members ?? []);
    } catch {
      // Directory lookup is supplementary for admins.
    }
  }, [currentUser.role, remoteMode]);

  useEffect(() => {
    if (!remoteMode) return;
    fetch("/api/integrations/status")
      .then(async (response) => {
        if (response.ok) setConnections(await response.json() as IntegrationState);
      })
      .catch(() => undefined);
    void loadSlackDirectory();
  }, [loadSlackDirectory, remoteMode]);

  useEffect(() => {
    const result = new URLSearchParams(window.location.search);
    const message = result.get("connected");
    const error = result.get("integration_error");
    if (message) {
      setNotice(`${message === "slack" ? "Slack" : "Google Sheets"} connected successfully.`);
      if (message === "slack") void refresh();
    } else if (error) {
      const decoded = decodeURIComponent(error);
      const friendly = decoded === "slack_state" ? "OAuth state verification failed. Please try connecting again."
        : decoded === "slack_denied" ? "Slack authorization was cancelled or denied."
          : decoded === "slack_config" ? "Slack credentials or redirect URI missing in .env.local."
            : decoded === "slack_exchange" ? "Slack token exchange failed. Check your client secret and scopes."
              : decoded;
      setNotice(`Connection failed: ${friendly}`);
    }
    if (message || error) window.history.replaceState({}, "", "/settings");
  }, [refresh]);

  async function changeRole(userId: string, role: UserRole) {
    setInviteError("");
    setRoleError("");
    setPendingRole({ userId, role });
    const targetUser = users.find((item) => item.id === userId);
    try {
      await updateMemberRole(userId, role);
      setNotice(`${targetUser?.name ?? "Team member"} is now ${role === "admin" ? "an Administrator" : "a Team member"}.`);
    } catch (cause) {
      setRoleError(getOperationErrorMessage(cause, "Could not update that role."));
    } finally {
      setPendingRole(null);
    }
  }

  async function syncSlackMembers() {
    setSyncingSlack(true);
    setInviteError("");
    try {
      const response = await fetch("/api/integrations/slack/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync" }),
      });
      const result = await response.json().catch(() => ({})) as { updated?: number; missingScope?: boolean; error?: string };
      if (!response.ok) throw new Error(result.error || "Could not sync Slack members.");
      if (result.missingScope) {
        setSlackMissingScope(true);
        setNotice("Click Reconnect on Slack notifications to allow matching teammates by email.");
      } else {
        await refresh();
        await loadSlackDirectory();
        setNotice(result.updated ? `Matched ${result.updated} team member${result.updated === 1 ? "" : "s"} with Slack.` : "All matching Slack accounts are already linked.");
      }
    } catch (cause) {
      setInviteError(cause instanceof Error ? cause.message : "Could not sync Slack members.");
    } finally {
      setSyncingSlack(false);
    }
  }

  async function saveSlackMapping(profileId: string, slackUserId: string | null) {
    setSavingSlackMap(profileId);
    setInviteError("");
    try {
      const response = await fetch("/api/integrations/slack/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId, slackUserId }),
      });
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Could not update Slack user link.");
      setEditingSlackUserId(null);
      setManualSlackId("");
      await refresh();
      setNotice(slackUserId ? "Slack member linked." : "Slack link removed.");
    } catch (cause) {
      setInviteError(cause instanceof Error ? cause.message : "Could not update Slack user link.");
    } finally {
      setSavingSlackMap(null);
    }
  }

  async function generateResetLink(userId: string, targetEmail: string, targetName: string) {
    setGeneratingLinkFor(userId);
    setInviteError("");
    setRoleError("");
    setCopiedLink(false);
    try {
      const supabase = getSupabaseBrowserClient();
      const { data: sessionData } = await supabase?.auth.getSession() ?? { data: { session: null } };
      const accessToken = sessionData.session?.access_token ?? "";
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
      const response = await fetch("/api/team/recovery-link", {
        method: "POST",
        headers,
        body: JSON.stringify({ email: targetEmail }),
      });
      const result = await response.json().catch(() => ({})) as { actionLink?: string; error?: string };
      if (!response.ok || !result.actionLink) {
        throw new Error(result.error || "Could not generate a password reset link.");
      }
      setGeneratedLink({
        title: `Password reset link for ${targetName}`,
        subtitle: `Share this one-time link with ${targetEmail}. Opening it skips email rate limits and lets them set a new password directly.`,
        url: result.actionLink,
      });
    } catch (cause) {
      setInviteError(cause instanceof Error ? cause.message : "Could not generate a password reset link.");
    } finally {
      setGeneratingLinkFor(null);
    }
  }

  async function submitInvite(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setInviteBusy(true); setInviteError(""); setRoleError(""); setCopiedLink(false);
    try {
      const trimmedName = name.trim();
      const trimmedEmail = email.trim();
      const result = await inviteMember(trimmedName, trimmedEmail, inviteRole);
      const roleLabel = (result?.role ?? inviteRole) === "admin" ? "Administrator" : "Team member";
      if (result && result.actionLink) {
        setGeneratedLink({
          title: `Invitation link for ${trimmedName}`,
          subtitle: `Supabase's built-in email limit was reached, so share this direct ${roleLabel} invite link with ${trimmedEmail}.`,
          url: result.actionLink,
        });
        setNotice(`Account created for ${trimmedEmail} (${roleLabel}). Share the invite link directly.`);
      } else {
        setNotice(remoteMode ? `An invitation was sent to ${trimmedEmail} as ${roleLabel}.` : `${trimmedName} was added to the local demo team as ${roleLabel}.`);
      }
      if (result?.roleWarning) {
        setRoleError(result.roleWarning);
      }
      setName(""); setEmail(""); setInviteRole("member"); setShowInvite(false);
    }
    catch (cause) { setInviteError(getOperationErrorMessage(cause, "Could not invite this team member.")); }
    finally { setInviteBusy(false); }
  }

  const slackWorkspaceReady = Boolean(connections.slackWorkspaceConnected || connections.slack);

  return <>
    <PageHeader eyebrow="Workspace setup" title="Settings" description="Manage team access, notification connections and the details behind your CRM workspace." />
    {notice && <div className="settings-success"><Check size={14} />{notice}<button onClick={() => setNotice("")}>Dismiss</button></div>}
    {inviteError && !showInvite && <div className="settings-error">{inviteError}</div>}
    <section className="grid settings-grid">
      <div className="grid" style={{ gap: 14 }}>
        <div className="panel">
          <div className="panel-head">
            <div><h2>Team members</h2><p>{users.length} people have access to this workspace</p></div>
            <div className="member-actions">
              {currentUser.role === "admin" && remoteMode && slackWorkspaceReady && (
                <Button size="sm" icon={<RefreshCw size={12} />} disabled={syncingSlack} onClick={() => void syncSlackMembers()}>
                  {syncingSlack ? "Syncing…" : "Sync Slack"}
                </Button>
              )}
              {currentUser.role === "admin" && (
                <Button size="sm" icon={<UserPlus size={13} />} onClick={() => setShowInvite(true)}>Invite member</Button>
              )}
            </div>
          </div>
          {roleError && <div className="team-inline-error">{roleError}</div>}
          <div className="panel-body team-list">
            {users.map((user) => (
              <div className="member-row" key={user.id}>
                <Avatar name={user.name} color={user.color} />
                <div className="member-detail">
                  <b>{user.name}{user.id === currentUser.id ? " (you)" : ""}</b>
                  <small>{user.email}</small>
                  {remoteMode && (
                    <div className="member-slack-line">
                      <span className={`member-slack-pill ${user.slackUserId ? "linked" : ""}`}>
                        {user.slackUserId ? `Slack linked (${user.slackUserId})` : "Slack not linked"}
                      </span>
                    </div>
                  )}
                </div>
                <div className="member-actions">
                  {currentUser.role === "admin" && remoteMode && slackWorkspaceReady && (
                    slackMembers.length > 0 ? (
                      <Select
                        aria-label={`Slack user for ${user.name}`}
                        className="slack-member-select"
                        disabled={savingSlackMap === user.id}
                        value={user.slackUserId ?? ""}
                        onChange={(e) => void saveSlackMapping(user.id, e.target.value || null)}
                      >
                        <option value="">Slack: Not linked</option>
                        {slackMembers.map((member) => (
                          <option key={member.id} value={member.id}>
                            Slack: {member.name}{member.email ? ` (${member.email})` : ""}
                          </option>
                        ))}
                      </Select>
                    ) : editingSlackUserId === user.id ? (
                      <div className="slack-id-inline">
                        <Input
                          value={manualSlackId}
                          onChange={(e) => setManualSlackId(e.target.value)}
                          placeholder="U0123ABCD"
                          aria-label={`Slack Member ID for ${user.name}`}
                        />
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={savingSlackMap === user.id}
                          onClick={() => void saveSlackMapping(user.id, manualSlackId.trim() || null)}
                        >
                          Save
                        </Button>
                        <Button size="sm" onClick={() => { setEditingSlackUserId(null); setManualSlackId(""); }}>
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <Button
                        size="sm"
                        onClick={() => { setEditingSlackUserId(user.id); setManualSlackId(user.slackUserId ?? ""); }}
                      >
                        {user.slackUserId ? "Edit Slack ID" : "Link Slack ID"}
                      </Button>
                    )
                  )}
                  {currentUser.role === "admin" && remoteMode && user.email && (
                    <Button
                      size="sm"
                      icon={<KeyRound size={12} />}
                      disabled={generatingLinkFor === user.id}
                      onClick={() => void generateResetLink(user.id, user.email, user.name)}
                    >
                      {generatingLinkFor === user.id ? "Creating…" : "Reset link"}
                    </Button>
                  )}
                  {user.id === currentUser.id && user.role === "admin" ? (
                    <span className="role-label admin-role"><ShieldCheck size={12} />Administrator</span>
                  ) : currentUser.role === "admin" ? (
                    <Select
                      aria-label={`Role for ${user.name}`}
                      className="role-select"
                      disabled={pendingRole?.userId === user.id}
                      value={pendingRole?.userId === user.id ? pendingRole.role : user.role}
                      onChange={(e) => void changeRole(user.id, e.target.value as UserRole)}
                    >
                      <option value="member">Team member</option>
                      <option value="admin">Administrator</option>
                    </Select>
                  ) : (
                    <span className={`role-label ${user.role === "admin" ? "admin-role" : ""}`}>{user.role === "admin" ? "Administrator" : "Team member"}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="panel-foot"><LockKeyhole size={13} />Team members can view assigned leads; unassigned leads are admin-only.</div>
        </div>
        <div className="panel">
          <div className="panel-head">
            <div><h2>Workspace preferences</h2><p>Shared identity and defaults for {workspace.name}</p></div>
            <Button size="sm" icon={<SlidersHorizontal size={13} />} onClick={() => setShowWorkspaceModal(true)}>
              {currentUser.role === "admin" ? "Edit workspace" : "View settings"}
            </Button>
          </div>
          <div className="preferences-body">
            <div className="preference-row"><div><b>Workspace name</b><small>{workspace.subtitle}</small></div><span className="timezone-pill">{workspace.name}</span></div>
            <div className="preference-row"><div><b>Display timezone</b><small>Dates are stored in UTC and shown in your team timezone.</small></div><span className="timezone-pill">{workspace.timezone}</span></div>
            <div className="preference-row"><div><b>Workspace currency</b><small>Used across revenue metrics, charts, and deal records.</small></div><span className="stage-count-pill">{workspace.currency}</span></div>
            <div className="preference-row"><div><b>Default lead stage & source</b><small>Applied automatically to new leads and spreadsheet imports.</small></div><span className="stage-count-pill">{workspace.defaultLeadStage} · {workspace.defaultLeadSource}</span></div>
            <div className="preference-row"><div><b>Signed-in session</b><small>{currentUser.email || currentUser.name}</small></div><Button size="sm" variant="danger" icon={<LogOut size={13} />} disabled={loggingOut} onClick={() => { setLoggingOut(true); void signOut().then(() => router.replace("/")).finally(() => setLoggingOut(false)); }}>{loggingOut ? "Logging out…" : remoteMode ? "Log out" : "Reset demo"}</Button></div>
          </div>
        </div>
      </div>
      <aside>
        <div className="eyebrow settings-aside-eyebrow">NOTIFICATIONS AND DATA</div>
        <div className="integration-card">
          <div className="integration-top">
            <div className="integration-logo slack-logo"><MessageCircle size={18} /></div>
            <div className="integration-name">
              <b>Slack notifications</b>
              <small>{connections.workspace ? `Workspace: ${connections.workspace}` : "Follow-up reminders and mentions"}</small>
            </div>
            <span className={`connection-status ${connections.slack ? "connected" : ""}`}>{connections.slack ? "Connected" : "Not connected"}</span>
          </div>
          <p>
            Connect your Slack account to receive direct messages when a follow-up is due or a teammate mentions you on a lead.
            {slackWorkspaceReady && slackMissingScope && " Reconnect once to let Luminyde automatically match teammates by email."}
          </p>
          <div className="integration-foot">
            <span className="small-note">Bot messages use the CRM Slack app.</span>
            <a className="button button-sm" href={remoteMode ? "/api/integrations/slack/start" : undefined} onClick={!remoteMode ? (event) => { event.preventDefault(); setNotice("Connect Supabase and add Slack OAuth credentials to enable account linking."); } : undefined}>{connections.slack ? "Reconnect" : "Connect Slack"}</a>
          </div>
        </div>
        <div className="integration-card"><div className="integration-top"><div className="integration-logo google"><Globe2 size={18} /></div><div className="integration-name"><b>Google Sheets</b><small>Spreadsheet imports</small></div><span className={`connection-status ${connections.google ? "connected" : ""}`}>{connections.google ? "Connected" : "Not connected"}</span></div><p>Grant read-only access to choose a Google Sheet and import customer rows. No ongoing sync is enabled.</p><div className="integration-foot"><span className="small-note">Read-only Sheets access</span><a className="button button-sm" href={remoteMode ? "/api/integrations/google/start" : undefined} onClick={!remoteMode ? (event) => { event.preventDefault(); setNotice("Connect Supabase and add Google OAuth credentials to enable Sheets imports."); } : undefined}>{connections.google ? "Reconnect" : "Connect Google"}</a></div></div>
        <div className="settings-note"><BellRing size={15} /><span>Mention notifications are delivered immediately to Slack, and follow-up reminders are sent while tasks stay pending.</span></div>
        <div className="settings-note subtle-note"><CircleHelp size={15} /><span>For production sign-in, import the database migration and add the required values from <code>.env.example</code>.</span></div>
      </aside>
    </section>
    {showInvite && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowInvite(false); }}><div className="modal" role="dialog" aria-modal="true" aria-label="Invite a team member"><div className="modal-head"><div><h2>Invite a team member</h2><p>Give a colleague access to the customer workspace.</p></div><button className="icon-button" onClick={() => setShowInvite(false)} aria-label="Close">×</button></div><form className="form-grid one-column" onSubmit={submitInvite}><label className="form-field"><span>Full name</span><Input required autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" /></label><label className="form-field"><span>Work email</span><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" /></label><label className="form-field"><span>Role</span><Select value={inviteRole} onChange={(e) => setInviteRole(e.target.value as UserRole)}><option value="member">Team member</option><option value="admin">Administrator</option></Select></label>{inviteError && <div className="form-error">{inviteError}</div>}<div className="invite-role-note"><UsersRound size={14} />{inviteRole === "admin" ? "Administrators can manage all leads, team roles, products, and workspace settings." : "Team members can manage assigned leads and their own revenue records."}</div><div className="modal-actions"><Button type="button" onClick={() => setShowInvite(false)}>Cancel</Button><Button variant="primary" disabled={inviteBusy}>{inviteBusy ? "Sending…" : remoteMode ? "Send invitation" : "Add to demo team"}</Button></div></form></div></div>}
    {generatedLink && (
      <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setGeneratedLink(null); }}>
        <div className="modal" role="dialog" aria-modal="true" aria-label={generatedLink.title}>
          <div className="modal-head">
            <div><h2>{generatedLink.title}</h2><p>{generatedLink.subtitle}</p></div>
            <button className="icon-button" onClick={() => setGeneratedLink(null)} aria-label="Close">×</button>
          </div>
          <div className="form-grid one-column">
            <label className="form-field">
              <span>One-time direct link</span>
              <div className="generated-link-row">
                <Input readOnly value={generatedLink.url} onFocus={(e) => e.target.select()} />
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  icon={copiedLink ? <Check size={13} /> : <Copy size={13} />}
                  onClick={() => {
                    void navigator.clipboard?.writeText(generatedLink.url).then(() => setCopiedLink(true)).catch(() => undefined);
                  }}
                >
                  {copiedLink ? "Copied" : "Copy link"}
                </Button>
              </div>
            </label>
            <div className="invite-role-note">
              <KeyRound size={14} />
              If testing this yourself, log out first (or open this link in a private/incognito window).
            </div>
            <div className="modal-actions">
              <Button type="button" onClick={() => setGeneratedLink(null)}>Done</Button>
            </div>
          </div>
        </div>
      </div>
    )}
    {showWorkspaceModal && <WorkspaceSettingsDialog onClose={() => setShowWorkspaceModal(false)} />}
  </>;
}
