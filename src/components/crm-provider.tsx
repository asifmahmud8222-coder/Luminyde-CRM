"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { EmailOtpType, Session, SupabaseClient, User } from "@supabase/supabase-js";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { DEFAULT_WORKSPACE_SETTINGS, seedState } from "@/lib/seed";
import type { CRMState, CRMUser, Lead, LeadComment, LeadImportInput, LeadInput, LeadTask, NotificationDispatchSummary, RevenueEntry, RevenueInput, RevenueProduct, RevenueProductInput, StageChange, TaskInput, UserRole, WorkspaceSettings } from "@/lib/types";
import { extractMentionedUsers, setFormattingPreferences } from "@/lib/format";
import { getOperationErrorMessage } from "@/lib/error-message";

const STORAGE_KEY = "lightweight-crm:v1";
const WORKSPACE_STORAGE_KEY = "lightweight-crm:workspace:v1";
const PASSWORD_SETUP_STORAGE_KEY = "lightweight-crm:password-setup-mode";

export type PasswordSetupMode = "recovery" | "invite" | null;
export type AuthNotice = { tone: "error" | "success"; text: string } | null;

function readStoredPasswordSetupMode(): PasswordSetupMode {
  if (typeof window === "undefined") return null;
  try {
    const value = window.sessionStorage.getItem(PASSWORD_SETUP_STORAGE_KEY);
    return value === "recovery" || value === "invite" ? value : null;
  } catch {
    return null;
  }
}

function writeStoredPasswordSetupMode(mode: PasswordSetupMode) {
  if (typeof window === "undefined") return;
  try {
    if (mode) window.sessionStorage.setItem(PASSWORD_SETUP_STORAGE_KEY, mode);
    else window.sessionStorage.removeItem(PASSWORD_SETUP_STORAGE_KEY);
  } catch {
    // Ignore storage quota or private mode restrictions.
  }
}

function formatAuthUrlError(errorCode: string, description: string) {
  const clean = description.replace(/\+/g, " ").trim();
  if (errorCode === "otp_expired" || /expired|invalid/i.test(clean)) {
    return "This password reset or sign-in link has expired or was already used. Request a new reset link below.";
  }
  return clean || "Authentication could not be completed. Request a new link and try again.";
}

interface CRMContextValue extends CRMState {
  currentUser: CRMUser;
  remoteMode: boolean;
  authReady: boolean;
  loadError: string;
  loadWarning: string;
  session: Session | null;
  passwordSetupMode: PasswordSetupMode;
  authNotice: AuthNotice;
  clearAuthNotice: () => void;
  refresh: () => Promise<void>;
  retryLoad: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  completePasswordSetup: (password: string) => Promise<void>;
  cancelPasswordSetup: () => Promise<void>;
  addLead: (input: LeadInput) => Promise<Lead>;
  updateLead: (id: string, patch: Partial<LeadInput>) => Promise<void>;
  bulkUpdateLeads: (ids: string[], patch: Pick<Partial<LeadInput>, "stage" | "ownerId">) => Promise<number>;
  deleteLeads: (ids: string[]) => Promise<number>;
  addTask: (input: TaskInput) => Promise<void>;
  updateTask: (id: string, patch: Partial<LeadTask>) => Promise<void>;
  addComment: (leadId: string, content: string) => Promise<NotificationDispatchSummary | null>;
  importLeads: (rows: LeadImportInput[]) => Promise<number>;
  addRevenueProduct: (input: RevenueProductInput) => Promise<RevenueProduct>;
  updateRevenueProduct: (id: string, patch: Partial<RevenueProductInput>) => Promise<void>;
  addRevenue: (input: RevenueInput) => Promise<RevenueEntry>;
  updateRevenueStatus: (id: string, status: RevenueEntry["status"]) => Promise<void>;
  updateMemberRole: (id: string, role: UserRole) => Promise<void>;
  inviteMember: (name: string, email: string, role?: UserRole) => Promise<{ actionLink?: string; emailFallback?: boolean; role?: UserRole; roleWarning?: string } | void>;
  workspace: WorkspaceSettings;
  updateWorkspace: (patch: Partial<WorkspaceSettings>) => Promise<WorkspaceSettings>;
}

const CRMContext = createContext<CRMContextValue | null>(null);
const cloneSeed = (): CRMState => JSON.parse(JSON.stringify(seedState)) as CRMState;
const id = () => globalThis.crypto?.randomUUID?.() ?? `crm-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

function mapProfile(row: Record<string, unknown>): CRMUser {
  const name = String(row.full_name || row.name || "Team member");
  return {
    id: String(row.id),
    name,
    email: String(row.email || ""),
    role: row.role === "admin" ? "admin" : "member",
    color: String(row.avatar_color || "#1FA463"),
    slackUserId: (row.slack_user_id as string | null) ?? null,
  };
}

function mapLead(row: Record<string, unknown>): Lead {
  return {
    id: String(row.id), name: String(row.name ?? ""), email: String(row.email ?? ""),
    phone: String(row.phone ?? ""), company: String(row.company ?? ""), website: String(row.website ?? ""),
    source: String(row.source ?? "Manual entry"), stage: row.stage as Lead["stage"],
    ownerId: String(row.assigned_to ?? ""), description: String(row.description ?? ""),
    createdAt: String(row.created_at), updatedAt: String(row.updated_at),
  };
}

function mapTask(row: Record<string, unknown>): LeadTask {
  return {
    id: String(row.id), leadId: String(row.lead_id), title: String(row.title ?? ""),
    description: String(row.description ?? ""), assignedTo: String(row.assigned_to ?? ""),
    dueAt: String(row.due_at), status: row.status as LeadTask["status"],
    completedAt: (row.completed_at as string | null) ?? null, createdAt: String(row.created_at),
  };
}

function mapComment(row: Record<string, unknown>): LeadComment {
  return {
    id: String(row.id), leadId: String(row.lead_id), userId: String(row.user_id),
    content: String(row.content ?? ""), mentions: [], createdAt: String(row.created_at),
  };
}

function mapHistory(row: Record<string, unknown>): StageChange {
  return {
    id: String(row.id), leadId: String(row.lead_id), from: (row.from_stage as StageChange["from"]) ?? null,
    to: row.to_stage as StageChange["to"], changedBy: String(row.changed_by ?? ""), createdAt: String(row.created_at),
  };
}

function mapRevenueProduct(row: Record<string, unknown>): RevenueProduct {
  return {
    id: String(row.id), name: String(row.name ?? ""), description: String(row.description ?? ""),
    category: String(row.category ?? ""), monthlyPrice: row.monthly_price == null ? null : Number(row.monthly_price),
    yearlyPrice: row.yearly_price == null ? null : Number(row.yearly_price), active: Boolean(row.active),
    createdAt: String(row.created_at), updatedAt: String(row.updated_at),
  };
}

function mapRevenue(row: Record<string, unknown>): RevenueEntry {
  return {
    id: String(row.id), productId: String(row.product_id ?? ""), productName: String(row.product_name ?? ""),
    leadId: String(row.lead_id ?? ""), salesRepId: String(row.sales_rep_id ?? ""),
    billingCycle: row.billing_cycle === "yearly" ? "yearly" : "monthly", unitPrice: Number(row.unit_price ?? 0),
    discountPercent: Number(row.discount_percent ?? 0), amount: Number(row.amount ?? 0),
    status: row.status === "paid" || row.status === "cancelled" ? row.status : "booked",
    bookedAt: String(row.booked_at), notes: String(row.notes ?? ""), createdBy: String(row.created_by ?? ""), createdAt: String(row.created_at),
  };
}

async function fetchAllRevenueRows(supabase: SupabaseClient) {
  const rows: Record<string, unknown>[] = [];
  for (let offset = 0; ; offset += 1000) {
    const page = await supabase.from("revenue_entries").select("*").order("booked_at", { ascending: false }).range(offset, offset + 999);
    if (page.error) return { data: null, error: page.error };
    const batch = (page.data ?? []) as Record<string, unknown>[];
    rows.push(...batch);
    if (batch.length < 1000) return { data: rows, error: null };
  }
}

export function CRMProvider({ children }: { children: React.ReactNode }) {
  const [crm, setCRM] = useState<CRMState>(cloneSeed);
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [loadWarning, setLoadWarning] = useState("");
  const [workspace, setWorkspace] = useState<WorkspaceSettings>(DEFAULT_WORKSPACE_SETTINGS);
  const [passwordSetupMode, setPasswordSetupModeState] = useState<PasswordSetupMode>(null);
  const [authNotice, setAuthNotice] = useState<AuthNotice>(null);
  const passwordSetupModeRef = useRef<PasswordSetupMode>(null);
  const loadedUserIdRef = useRef<string | null>(null);
  const hasLoadedRef = useRef(false);
  const loadErrorRef = useRef("");
  const bootstrappedRef = useRef(false);

  const updatePasswordSetupMode = useCallback((mode: PasswordSetupMode) => {
    passwordSetupModeRef.current = mode;
    writeStoredPasswordSetupMode(mode);
    setPasswordSetupModeState(mode);
  }, []);

  const clearAuthNotice = useCallback(() => setAuthNotice(null), []);

  const refresh = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const { data: authData, error: authError } = await supabase.auth.getSession();
    if (authError) throw authError;
    const nextSession = authData.session;
    setSession((prev) =>
      prev?.user.id === nextSession?.user.id && prev?.access_token === nextSession?.access_token
        ? prev
        : nextSession,
    );
    if (!nextSession) {
      loadedUserIdRef.current = null;
      hasLoadedRef.current = false;
      loadErrorRef.current = "";
      setCRM(cloneSeed());
      setLoadError("");
      setLoadWarning("");
      setLoaded(true);
      return;
    }
    const [profiles, leads, tasks, comments, history, mentions, products, revenues, workspaceRes] = await Promise.all([
      supabase.from("profiles").select("id,full_name,email,role,avatar_color,slack_user_id").order("full_name"),
      supabase.from("leads").select("*").order("updated_at", { ascending: false }),
      supabase.from("lead_tasks").select("*").order("due_at"),
      supabase.from("lead_comments").select("*").order("created_at", { ascending: false }),
      supabase.from("lead_stage_history").select("*").order("created_at", { ascending: false }),
      supabase.from("comment_mentions").select("comment_id,profile_id"),
      supabase.from("revenue_products").select("*").order("name"),
      fetchAllRevenueRows(supabase),
      fetch("/api/workspace", {
        headers: authData.session?.access_token ? { Authorization: `Bearer ${authData.session.access_token}` } : undefined,
      }).then(async (res) => (res.ok ? (await res.json() as WorkspaceSettings) : null)).catch(() => null),
    ]);
    if (workspaceRes) {
      setFormattingPreferences({ timezone: workspaceRes.timezone, currency: workspaceRes.currency });
      setWorkspace(workspaceRes);
    }
    // Profiles and leads are required for the workspace. A failure in an optional
    // section should not prevent the core CRM from opening.
    if (profiles.error) throw profiles.error;
    if (leads.error) throw leads.error;
    const optionalFailures = [
      tasks.error ? `Tasks: ${getOperationErrorMessage(tasks.error, "could not load")}` : "",
      comments.error ? `Comments: ${getOperationErrorMessage(comments.error, "could not load")}` : "",
      history.error ? `Stage history: ${getOperationErrorMessage(history.error, "could not load")}` : "",
      mentions.error ? `Mentions: ${getOperationErrorMessage(mentions.error, "could not load")}` : "",
      products.error ? `Products: ${getOperationErrorMessage(products.error, "could not load")}` : "",
      revenues.error ? `Revenue: ${getOperationErrorMessage(revenues.error, "could not load")}` : "",
    ].filter(Boolean);
    setLoadWarning(optionalFailures.join(" · "));
    const userList = (profiles.data ?? []).map((row) => mapProfile(row as Record<string, unknown>));
    const mentionMap = new Map<string, string[]>();
    for (const mention of mentions.data ?? []) {
      const key = String(mention.comment_id);
      mentionMap.set(key, [...(mentionMap.get(key) ?? []), String(mention.profile_id)]);
    }
    const commentRows = (comments.data ?? []).map((row) => ({ ...mapComment(row as Record<string, unknown>), mentions: mentionMap.get(String(row.id)) ?? [] }));
    const currentUserId = authData.session.user.id;
    const authUser = authData.session.user;
    const fallbackProfile = userList.find((user) => user.id === currentUserId) ?? mapProfile({ id: authUser.id, full_name: authUser.user_metadata.full_name ?? authUser.email?.split("@")[0] ?? "Team member", email: authUser.email ?? "", role: "member" });
    setCRM({
      currentUserId,
      users: userList.length ? userList : [fallbackProfile],
      leads: (leads.data ?? []).map((row) => mapLead(row as Record<string, unknown>)),
      tasks: (tasks.data ?? []).map((row) => mapTask(row as Record<string, unknown>)),
      comments: commentRows,
      stageHistory: (history.data ?? []).map((row) => mapHistory(row as Record<string, unknown>)),
      revenueProducts: (products.data ?? []).map((row) => mapRevenueProduct(row as Record<string, unknown>)),
      revenues: (revenues.data ?? []).map((row) => mapRevenue(row)),
    });
    loadedUserIdRef.current = authData.session.user.id;
    hasLoadedRef.current = true;
    loadErrorRef.current = "";
    setLoadError("");
    setLoaded(true);
  }, []);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      try {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const savedState = JSON.parse(saved) as CRMState;
          setCRM({ ...savedState, leads: savedState.leads.map((lead) => ({ ...lead, website: lead.website ?? "" })), revenueProducts: savedState.revenueProducts ?? cloneSeed().revenueProducts, revenues: savedState.revenues ?? [] });
        }
        const savedWorkspace = window.localStorage.getItem(WORKSPACE_STORAGE_KEY);
        if (savedWorkspace) {
          const parsedWs = { ...DEFAULT_WORKSPACE_SETTINGS, ...(JSON.parse(savedWorkspace) as Partial<WorkspaceSettings>) };
          setFormattingPreferences({ timezone: parsedWs.timezone, currency: parsedWs.currency });
          setWorkspace(parsedWs);
        }
      } catch {
        setCRM(cloneSeed());
      }
      setLoadError("");
      setLoadWarning("");
      setLoaded(true);
      setAuthReady(true);
      return;
    }

    let alive = true;
    const storedMode = readStoredPasswordSetupMode();
    if (storedMode) {
      passwordSetupModeRef.current = storedMode;
      setPasswordSetupModeState(storedMode);
    }

    const { data } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!alive) return;
      if (event === "PASSWORD_RECOVERY") {
        updatePasswordSetupMode("recovery");
      }
      if (nextSession) {
        setSession((prev) =>
          prev?.user.id === nextSession.user.id && prev?.access_token === nextSession.access_token
            ? prev
            : nextSession,
        );
        const sameLoadedUser =
          hasLoadedRef.current
          && loadedUserIdRef.current === nextSession.user.id
          && !loadErrorRef.current;
        if (sameLoadedUser) {
          return;
        }
        if (!bootstrappedRef.current && event === "INITIAL_SESSION") {
          return;
        }
        if (loadedUserIdRef.current !== nextSession.user.id) {
          setLoaded(false);
        }
        loadErrorRef.current = "";
        setLoadError("");
        void refresh().catch((error) => {
          if (!alive) return;
          const message = getOperationErrorMessage(error, "Could not load CRM data from Supabase.");
          loadErrorRef.current = message;
          setLoadError(message);
          setLoaded(true);
        });
      } else {
        loadedUserIdRef.current = null;
        hasLoadedRef.current = false;
        loadErrorRef.current = "";
        setSession(null);
        if (event === "SIGNED_OUT") {
          updatePasswordSetupMode(null);
        }
        setCRM(cloneSeed());
        setLoadError("");
        setLoadWarning("");
        setLoaded(true);
      }
    });

    async function bootstrapAuthFromUrl() {
      if (!supabase) return;
      const hashRaw = window.location.hash.replace(/^#/, "");
      const hashParams = new URLSearchParams(hashRaw);
      const searchParams = new URLSearchParams(window.location.search);
      const pathname = window.location.pathname;

      const accessToken = hashParams.get("access_token");
      const refreshToken = hashParams.get("refresh_token");
      const hashType = hashParams.get("type");
      const tokenHash = searchParams.get("token_hash");
      const otpType = searchParams.get("type");
      const authFlow = searchParams.get("auth_flow");
      const pkceCode = searchParams.get("code");
      const authError = hashParams.get("error") || (pathname !== "/settings" ? searchParams.get("error") : null);
      const authErrorCode = hashParams.get("error_code") || (pathname !== "/settings" ? searchParams.get("error_code") : null);
      const authErrorDescription = hashParams.get("error_description") || (pathname !== "/settings" ? searchParams.get("error_description") : null);

      const cleanUrl = () => {
        const nextUrl = new URL(window.location.href);
        nextUrl.hash = "";
        ["token_hash", "type", "code", "error", "error_code", "error_description", "auth_flow"].forEach((param) => {
          nextUrl.searchParams.delete(param);
        });
        window.history.replaceState({}, "", nextUrl.pathname + nextUrl.search);
      };

      const explicitSetupMode: PasswordSetupMode =
        authFlow === "recovery" || (pathname === "/reset-password" && otpType === "recovery")
          ? "recovery"
          : authFlow === "invite" || (pathname === "/reset-password" && otpType === "invite")
            ? "invite"
            : null;

      if (authError || authErrorCode || authErrorDescription) {
        updatePasswordSetupMode(null);
        setAuthNotice({
          tone: "error",
          text: formatAuthUrlError(authErrorCode || authError || "", authErrorDescription || ""),
        });
        cleanUrl();
      } else if (accessToken && refreshToken) {
        // Admin-triggered recovery and invite emails redirect with implicit URL fragments,
        // which @supabase/ssr's PKCE browser client skips; hydrate the session explicitly.
        const nextMode: PasswordSetupMode = hashType === "recovery" ? "recovery" : hashType === "invite" ? "invite" : explicitSetupMode;
        if (nextMode) updatePasswordSetupMode(nextMode);
        cleanUrl();
        const { error } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
        if (error) {
          updatePasswordSetupMode(null);
          if (alive) {
            setAuthNotice({
              tone: "error",
              text: formatAuthUrlError("", error.message),
            });
          }
        }
      } else if (tokenHash && otpType) {
        const nextMode: PasswordSetupMode = otpType === "recovery" ? "recovery" : otpType === "invite" ? "invite" : explicitSetupMode;
        if (nextMode) updatePasswordSetupMode(nextMode);
        cleanUrl();
        const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: otpType as EmailOtpType });
        if (error) {
          updatePasswordSetupMode(null);
          if (alive) {
            setAuthNotice({
              tone: "error",
              text: formatAuthUrlError("", error.message),
            });
          }
        }
      } else if (explicitSetupMode) {
        updatePasswordSetupMode(explicitSetupMode);
        if (!pkceCode) cleanUrl();
      }

      try {
        await refresh();
      } catch (error) {
        if (!alive) return;
        const message = getOperationErrorMessage(error, "Could not load CRM data from Supabase.");
        loadErrorRef.current = message;
        setLoadError(message);
        setLoaded(true);
      }

      if (pkceCode) {
        // GoTrueClient dispatches PASSWORD_RECOVERY via setTimeout(..., 0) after code exchange;
        // wait one macrotask so recovery mode is active before authReady flips true.
        await new Promise((resolve) => setTimeout(resolve, 0));
      }

      // If PKCE ?code= remained in the URL with no active session, explain why instead of silent login.
      if (pkceCode && alive) {
        const { data: sessionData } = await supabase.auth.getSession();
        if (!sessionData.session) {
          updatePasswordSetupMode(null);
          setAuthNotice({
            tone: "error",
            text: "This reset or sign-in link could not be verified (it may have expired or been opened in another browser). Request a new reset link below.",
          });
          cleanUrl();
        }
      }

      if (alive) {
        bootstrappedRef.current = true;
        setAuthReady(true);
      }
    }

    void bootstrapAuthFromUrl();
    return () => { alive = false; data.subscription.unsubscribe(); };
  }, [refresh, updatePasswordSetupMode]);

  useEffect(() => {
    setFormattingPreferences({ timezone: workspace.timezone, currency: workspace.currency });
    if (loaded && !isSupabaseConfigured) {
      window.localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(workspace));
    }
  }, [loaded, workspace]);

  useEffect(() => {
    if (loaded && !isSupabaseConfigured) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(crm));
    }
  }, [crm, loaded]);

  const signIn = useCallback(async (email: string, password: string) => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) throw new Error("Supabase is not configured.");
    updatePasswordSetupMode(null);
    setAuthNotice(null);
    loadErrorRef.current = "";
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    if (!hasLoadedRef.current || loadedUserIdRef.current !== data.session?.user.id) {
      await refresh();
    }
  }, [refresh, updatePasswordSetupMode]);

  const signOut = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    updatePasswordSetupMode(null);
    loadedUserIdRef.current = null;
    hasLoadedRef.current = false;
    loadErrorRef.current = "";
    if (supabase) {
      const { error } = await supabase.auth.signOut();
      if (error) {
        await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
      }
      setAuthNotice({ tone: "success", text: "You have been logged out." });
    } else if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(STORAGE_KEY);
      } catch {
        // Ignore storage restrictions.
      }
    }
    setSession(null);
    setLoadError("");
    setLoadWarning("");
    setCRM(cloneSeed());
  }, [updatePasswordSetupMode]);

  const requestPasswordReset = useCallback(async (email: string) => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) throw new Error("Supabase is not configured.");
    const trimmed = email.trim();
    if (!trimmed) throw new Error("Enter your account email address.");
    const redirectTo = typeof window !== "undefined" ? `${window.location.origin}/` : undefined;
    const { error } = await supabase.auth.resetPasswordForEmail(trimmed, redirectTo ? { redirectTo } : undefined);
    if (error) {
      if (/rate limit|too many/i.test(error.message)) {
        throw new Error(
          "Supabase's built-in email limit was reached (2 emails/hour without custom SMTP). Ask an administrator to generate a direct reset link in Settings -> Team members, configure custom SMTP in Supabase Auth, or try again later.",
        );
      }
      throw error;
    }
  }, []);

  const completePasswordSetup = useCallback(async (password: string) => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) throw new Error("Supabase is not configured.");
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw error;
    updatePasswordSetupMode(null);
    setAuthNotice(null);
    await refresh();
  }, [refresh, updatePasswordSetupMode]);

  const cancelPasswordSetup = useCallback(async () => {
    await signOut();
  }, [signOut]);

  const addLead = useCallback(async (input: LeadInput) => {
    const now = new Date().toISOString();
    const localLead: Lead = { ...input, id: id(), createdAt: now, updatedAt: now };
    const supabase = getSupabaseBrowserClient();
    if (supabase && session) {
      const { data, error } = await supabase.from("leads").insert({
        name: input.name, email: input.email, phone: input.phone, company: input.company, website: input.website,
        source: input.source, stage: input.stage, assigned_to: input.ownerId || null,
        description: input.description, created_by: session.user.id,
      }).select("id,created_at,updated_at").single();
      if (error) throw error;
      await refresh();
      return { ...localLead, id: data.id, createdAt: data.created_at, updatedAt: data.updated_at };
    }
    setCRM((state) => ({ ...state, leads: [localLead, ...state.leads] }));
    return localLead;
  }, [refresh, session]);

  const updateLead = useCallback(async (leadId: string, patch: Partial<LeadInput>) => {
    const supabase = getSupabaseBrowserClient();
    if (supabase && session) {
      const dbPatch: Record<string, unknown> = {};
      if (patch.name !== undefined) dbPatch.name = patch.name;
      if (patch.email !== undefined) dbPatch.email = patch.email;
      if (patch.phone !== undefined) dbPatch.phone = patch.phone;
      if (patch.company !== undefined) dbPatch.company = patch.company;
      if (patch.website !== undefined) dbPatch.website = patch.website;
      if (patch.source !== undefined) dbPatch.source = patch.source;
      if (patch.stage !== undefined) dbPatch.stage = patch.stage;
      if (patch.ownerId !== undefined) dbPatch.assigned_to = patch.ownerId || null;
      if (patch.description !== undefined) dbPatch.description = patch.description;
      const { error } = await supabase.from("leads").update(dbPatch).eq("id", leadId);
      if (error) throw error;
      await refresh();
      return;
    }
    setCRM((state) => {
      const oldLead = state.leads.find((lead) => lead.id === leadId);
      if (!oldLead) return state;
      const next = { ...state, leads: state.leads.map((lead) => lead.id === leadId ? { ...lead, ...patch, updatedAt: new Date().toISOString() } : lead) };
      if (patch.stage && patch.stage !== oldLead.stage) {
        next.stageHistory = [{ id: id(), leadId, from: oldLead.stage, to: patch.stage, changedBy: state.currentUserId, createdAt: new Date().toISOString() }, ...state.stageHistory];
      }
      return next;
    });
  }, [refresh, session]);

  const bulkUpdateLeads = useCallback(async (leadIds: string[], patch: Pick<Partial<LeadInput>, "stage" | "ownerId">) => {
    if (!leadIds.length || (patch.stage === undefined && patch.ownerId === undefined)) return 0;
    const supabase = getSupabaseBrowserClient();
    if (supabase && session) {
      const dbPatch: Record<string, unknown> = {};
      if (patch.stage !== undefined) dbPatch.stage = patch.stage;
      if (patch.ownerId !== undefined) dbPatch.assigned_to = patch.ownerId || null;
      const { data, error } = await supabase.from("leads").update(dbPatch).in("id", leadIds).select("id");
      if (error) throw error;
      await refresh();
      if ((data ?? []).length !== leadIds.length) throw new Error("Some selected leads could not be updated. Check your lead permissions and try again.");
      return data.length;
    }
    const now = new Date().toISOString();
    const targetIds = new Set(leadIds);
    const matching = crm.leads.filter((lead) => targetIds.has(lead.id));
    setCRM((state) => {
      const changes = matching.filter((lead) => patch.stage !== undefined && patch.stage !== lead.stage).map((lead) => ({
        id: id(), leadId: lead.id, from: lead.stage, to: patch.stage!, changedBy: state.currentUserId, createdAt: now,
      }));
      return {
        ...state,
        leads: state.leads.map((lead) => targetIds.has(lead.id) ? { ...lead, ...patch, updatedAt: now } : lead),
        stageHistory: [...changes, ...state.stageHistory],
      };
    });
    return matching.length;
  }, [crm.leads, refresh, session]);

  const deleteLeads = useCallback(async (leadIds: string[]) => {
    if (!leadIds.length) return 0;
    const supabase = getSupabaseBrowserClient();
    if (supabase && session) {
      const { data, error } = await supabase.from("leads").delete().in("id", leadIds).select("id");
      if (error) throw error;
      const deletedIds = new Set((data ?? []).map((row) => String(row.id)));
      if (!deletedIds.size) throw new Error("No leads were deleted. Confirm that your account has administrator permission and try again.");
      setCRM((state) => ({
        ...state,
        leads: state.leads.filter((lead) => !deletedIds.has(lead.id)),
        tasks: state.tasks.filter((task) => !deletedIds.has(task.leadId)),
        comments: state.comments.filter((comment) => !deletedIds.has(comment.leadId)),
        stageHistory: state.stageHistory.filter((change) => !deletedIds.has(change.leadId)),
        revenues: state.revenues.map((entry) => deletedIds.has(entry.leadId) ? { ...entry, leadId: "" } : entry),
      }));
      void refresh().catch((cause) => console.error("CRM refresh after lead deletion failed:", cause));
      return deletedIds.size;
    }
    const targetIds = new Set(leadIds);
    const matchingCount = crm.leads.filter((lead) => targetIds.has(lead.id)).length;
    setCRM((state) => ({
      ...state,
      leads: state.leads.filter((lead) => !targetIds.has(lead.id)),
      tasks: state.tasks.filter((task) => !targetIds.has(task.leadId)),
      comments: state.comments.filter((comment) => !targetIds.has(comment.leadId)),
      stageHistory: state.stageHistory.filter((change) => !targetIds.has(change.leadId)),
    }));
    return matchingCount;
  }, [crm.leads, refresh, session]);

  const addTask = useCallback(async (input: TaskInput) => {
    const localTask: LeadTask = { ...input, id: id(), completedAt: null, createdAt: new Date().toISOString() };
    const supabase = getSupabaseBrowserClient();
    if (supabase && session) {
      const { error } = await supabase.from("lead_tasks").insert({ lead_id: input.leadId, title: input.title, description: input.description, assigned_to: input.assignedTo, due_at: input.dueAt, status: input.status, created_by: session.user.id });
      if (error) throw error;
      await refresh();
      return;
    }
    setCRM((state) => ({ ...state, tasks: [localTask, ...state.tasks] }));
  }, [refresh, session]);

  const updateTask = useCallback(async (taskId: string, patch: Partial<LeadTask>) => {
    const supabase = getSupabaseBrowserClient();
    if (supabase && session) {
      const dbPatch: Record<string, unknown> = {};
      if (patch.leadId !== undefined) dbPatch.lead_id = patch.leadId;
      if (patch.title !== undefined) dbPatch.title = patch.title;
      if (patch.description !== undefined) dbPatch.description = patch.description;
      if (patch.assignedTo !== undefined) dbPatch.assigned_to = patch.assignedTo;
      if (patch.dueAt !== undefined) dbPatch.due_at = patch.dueAt;
      if (patch.status !== undefined) dbPatch.status = patch.status;
      if (patch.status === "Completed") dbPatch.completed_at = patch.completedAt ?? new Date().toISOString();
      else if (patch.status === "Pending" || patch.status === "Cancelled") dbPatch.completed_at = null;
      else if (patch.completedAt !== undefined) dbPatch.completed_at = patch.completedAt;
      const { error } = await supabase.from("lead_tasks").update(dbPatch).eq("id", taskId);
      if (error) throw error;
      await refresh();
      return;
    }
    setCRM((state) => ({ ...state, tasks: state.tasks.map((task) => task.id === taskId ? { ...task, ...patch, completedAt: patch.status === "Completed" ? new Date().toISOString() : patch.status ? null : task.completedAt } : task) }));
  }, [refresh, session]);

  const addComment = useCallback(async (leadId: string, content: string): Promise<NotificationDispatchSummary | null> => {
    const mentionedUsers = extractMentionedUsers(content, crm.users);
    const comment: LeadComment = { id: id(), leadId, userId: crm.currentUserId, content, mentions: mentionedUsers.map((user) => user.id), createdAt: new Date().toISOString() };
    const supabase = getSupabaseBrowserClient();
    if (supabase && session) {
      const { data, error } = await supabase.from("lead_comments").insert({ lead_id: leadId, user_id: session.user.id, content }).select("id").single();
      if (error) throw error;
      if (mentionedUsers.length) {
        const { error: mentionError } = await supabase.from("comment_mentions").insert(mentionedUsers.map((user) => ({ comment_id: data.id, profile_id: user.id })));
        if (mentionError) throw mentionError;
      }
      let dispatchSummary: NotificationDispatchSummary | null = null;
      if (mentionedUsers.length) {
        try {
          const response = await fetch("/api/notifications/dispatch", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ commentId: data.id }),
          });
          if (response.ok) {
            dispatchSummary = await response.json() as NotificationDispatchSummary;
          } else {
            const payload = await response.json().catch(() => ({})) as { error?: string };
            dispatchSummary = {
              processed: mentionedUsers.length,
              delivered: 0,
              skipped: 0,
              failed: mentionedUsers.length,
              outcomes: mentionedUsers.map((user) => ({
                recipientId: user.id,
                recipientName: user.name,
                status: "failed",
                reason: payload.error || "Slack notification could not be sent.",
              })),
            };
          }
        } catch {
          dispatchSummary = {
            processed: mentionedUsers.length,
            delivered: 0,
            skipped: 0,
            failed: mentionedUsers.length,
            outcomes: mentionedUsers.map((user) => ({
              recipientId: user.id,
              recipientName: user.name,
              status: "failed",
              reason: "Could not reach the notification service.",
            })),
          };
        }
      }
      await refresh();
      return dispatchSummary;
    }
    setCRM((state) => ({ ...state, comments: [comment, ...state.comments] }));
    return null;
  }, [crm.currentUserId, crm.users, refresh, session]);

  const importLeads = useCallback(async (rows: LeadImportInput[]) => {
    if (!rows.length) return 0;
    const supabase = getSupabaseBrowserClient();
    if (supabase && session) {
      const { data, error } = await supabase.from("leads").insert(rows.map((input) => {
        const row: Record<string, unknown> = { name: input.name.trim(), email: input.email, phone: input.phone, company: input.company, website: input.website, source: input.source, stage: input.stage, assigned_to: input.ownerId || null, description: input.description, created_by: session.user.id };
        if (input.createdAt) row.created_at = input.createdAt;
        if (input.updatedAt) row.updated_at = input.updatedAt;
        return row;
      })).select("*");
      if (error) throw error;
      const added = (data ?? []).map((row) => mapLead(row as Record<string, unknown>));
      if (!added.length) throw new Error("Supabase accepted the import but returned no created leads. Refresh the page before retrying to avoid importing duplicates.");
      setCRM((state) => ({ ...state, leads: [...added, ...state.leads] }));
      void refresh().catch((cause) => console.error("CRM refresh after lead import failed:", cause));
      return added.length;
    }
    const now = new Date().toISOString();
    const added = rows.map((input) => ({ ...input, id: id(), createdAt: input.createdAt ?? now, updatedAt: input.updatedAt ?? now }));
    setCRM((state) => ({ ...state, leads: [...added, ...state.leads] }));
    return added.length;
  }, [refresh, session]);

  const addRevenueProduct = useCallback(async (input: RevenueProductInput) => {
    if (crm.users.find((user) => user.id === crm.currentUserId)?.role !== "admin") throw new Error("Only administrators can create products.");
    const now = new Date().toISOString();
    const localProduct: RevenueProduct = { ...input, id: id(), createdAt: now, updatedAt: now };
    const supabase = getSupabaseBrowserClient();
    if (supabase && session) {
      const { data, error } = await supabase.from("revenue_products").insert({
        name: input.name, description: input.description, category: input.category,
        monthly_price: input.monthlyPrice, yearly_price: input.yearlyPrice, active: input.active, created_by: session.user.id,
      }).select("*").single();
      if (error) throw error;
      await refresh();
      return mapRevenueProduct(data as Record<string, unknown>);
    }
    setCRM((state) => ({ ...state, revenueProducts: [...state.revenueProducts, localProduct].sort((a, b) => a.name.localeCompare(b.name)) }));
    return localProduct;
  }, [crm.currentUserId, crm.users, refresh, session]);

  const updateRevenueProduct = useCallback(async (productId: string, patch: Partial<RevenueProductInput>) => {
    if (crm.users.find((user) => user.id === crm.currentUserId)?.role !== "admin") throw new Error("Only administrators can update products.");
    const supabase = getSupabaseBrowserClient();
    if (supabase && session) {
      const dbPatch: Record<string, unknown> = {};
      if (patch.name !== undefined) dbPatch.name = patch.name;
      if (patch.description !== undefined) dbPatch.description = patch.description;
      if (patch.category !== undefined) dbPatch.category = patch.category;
      if (patch.monthlyPrice !== undefined) dbPatch.monthly_price = patch.monthlyPrice;
      if (patch.yearlyPrice !== undefined) dbPatch.yearly_price = patch.yearlyPrice;
      if (patch.active !== undefined) dbPatch.active = patch.active;
      const { error } = await supabase.from("revenue_products").update(dbPatch).eq("id", productId);
      if (error) throw error;
      await refresh();
      return;
    }
    setCRM((state) => ({
      ...state,
      revenueProducts: state.revenueProducts.map((product) => product.id === productId ? { ...product, ...patch, updatedAt: new Date().toISOString() } : product).sort((a, b) => a.name.localeCompare(b.name)),
    }));
  }, [crm.currentUserId, crm.users, refresh, session]);

  const addRevenue = useCallback(async (input: RevenueInput) => {
    const actor = crm.users.find((user) => user.id === crm.currentUserId);
    const product = crm.revenueProducts.find((item) => item.id === input.productId);
    if (!product || (!product.active && actor?.role !== "admin")) throw new Error("Choose an active product before adding revenue.");
    const configuredPrice = input.billingCycle === "monthly" ? product.monthlyPrice : product.yearlyPrice;
    const unitPrice = configuredPrice ?? input.unitPrice;
    const localEntry: RevenueEntry = {
      ...input,
      id: id(),
      productName: product.name,
      salesRepId: actor?.role === "admin" ? input.salesRepId || crm.currentUserId : crm.currentUserId,
      unitPrice,
      amount: Math.round(unitPrice * (100 - input.discountPercent)) / 100,
      createdBy: crm.currentUserId,
      createdAt: new Date().toISOString(),
    };
    const supabase = getSupabaseBrowserClient();
    if (supabase && session) {
      const { data, error } = await supabase.from("revenue_entries").insert({
        product_id: input.productId, product_name: product.name, lead_id: input.leadId || null,
        sales_rep_id: localEntry.salesRepId, billing_cycle: input.billingCycle, unit_price: unitPrice,
        discount_percent: input.discountPercent, status: input.status, booked_at: input.bookedAt,
        notes: input.notes, created_by: session.user.id,
      }).select("*").single();
      if (error) throw error;
      await refresh();
      return mapRevenue(data as Record<string, unknown>);
    }
    setCRM((state) => ({ ...state, revenues: [localEntry, ...state.revenues] }));
    return localEntry;
  }, [crm.currentUserId, crm.revenueProducts, crm.users, refresh, session]);

  const updateRevenueStatus = useCallback(async (revenueId: string, status: RevenueEntry["status"]) => {
    const entry = crm.revenues.find((item) => item.id === revenueId);
    const actor = crm.users.find((user) => user.id === crm.currentUserId);
    if (!entry) throw new Error("Revenue record was not found.");
    if (actor?.role !== "admin" && entry.salesRepId !== crm.currentUserId) throw new Error("You can only update your own revenue records.");
    const supabase = getSupabaseBrowserClient();
    if (supabase && session) {
      const { error } = await supabase.from("revenue_entries").update({ status }).eq("id", revenueId);
      if (error) throw error;
      await refresh();
      return;
    }
    setCRM((state) => ({ ...state, revenues: state.revenues.map((item) => item.id === revenueId ? { ...item, status } : item) }));
  }, [crm.currentUserId, crm.revenues, crm.users, refresh, session]);

  const getAccessToken = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    const { data } = await supabase?.auth.getSession() ?? { data: { session: null } };
    return data.session?.access_token ?? session?.access_token ?? "";
  }, [session?.access_token]);

  const postAuthenticatedJson = useCallback(async <T,>(url: string, payload: unknown, fallbackError: string): Promise<T> => {
    const accessToken = await getAccessToken();
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
    const response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    const rawText = await response.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
    } catch {
      parsed = {};
    }
    if (!response.ok) {
      const apiError = typeof parsed.error === "string" ? parsed.error : "";
      const fallback = rawText && !rawText.trim().startsWith("<")
        ? rawText.trim().slice(0, 180)
        : `${fallbackError} (HTTP ${response.status}).`;
      throw new Error(apiError || fallback);
    }
    return parsed as T;
  }, [getAccessToken]);

  const updateMemberRole = useCallback(async (userId: string, role: UserRole) => {
    if (crm.users.find((user) => user.id === crm.currentUserId)?.role !== "admin") {
      throw new Error("Only administrators can change team roles.");
    }
    if (isSupabaseConfigured) {
      const result = await postAuthenticatedJson<{ profile: CRMUser }>(
        "/api/team/role",
        { userId, role },
        "Could not update that team role",
      );
      setCRM((state) => ({
        ...state,
        users: state.users.map((user) => (user.id === userId ? result.profile : user)),
      }));
      await refresh();
      return;
    }
    setCRM((state) => ({ ...state, users: state.users.map((user) => (user.id === userId ? { ...user, role } : user)) }));
  }, [crm.currentUserId, crm.users, postAuthenticatedJson, refresh]);

  const inviteMember = useCallback(async (name: string, email: string, role: UserRole = "member") => {
    if (isSupabaseConfigured) {
      const result = await postAuthenticatedJson<{ actionLink?: string; emailFallback?: boolean; role?: UserRole; roleWarning?: string }>(
        "/api/team/invite",
        { name, email, role },
        "Invitation could not be sent",
      );
      await refresh();
      return {
        actionLink: result.actionLink,
        emailFallback: result.emailFallback,
        role: result.role,
        roleWarning: result.roleWarning,
      };
    }
    const palette = ["#7B6EA8", "#3F8290", "#AF7351", "#5E8C62", "#A35F74"];
    setCRM((state) => ({ ...state, users: [...state.users, { id: id(), name, email, role, color: palette[state.users.length % palette.length], slackUserId: null }] }));
    return { role };
  }, [postAuthenticatedJson, refresh]);

  const updateWorkspace = useCallback(async (patch: Partial<WorkspaceSettings>): Promise<WorkspaceSettings> => {
    if (isSupabaseConfigured) {
      const result = await postAuthenticatedJson<WorkspaceSettings>(
        "/api/workspace",
        patch,
        "Could not save workspace settings",
      );
      setFormattingPreferences({ timezone: result.timezone, currency: result.currency });
      setWorkspace(result);
      return result;
    }
    const next = { ...workspace, ...patch };
    setFormattingPreferences({ timezone: next.timezone, currency: next.currency });
    setWorkspace(next);
    return next;
  }, [postAuthenticatedJson, workspace]);

  const currentUser = crm.users.find((user) => user.id === crm.currentUserId) ?? crm.users[0];
  const value = useMemo<CRMContextValue>(() => ({
    ...crm, currentUser, remoteMode: isSupabaseConfigured, authReady: authReady && loaded,
    loadError, loadWarning, session, passwordSetupMode, authNotice, clearAuthNotice, refresh, retryLoad: refresh, signIn, signOut, requestPasswordReset, completePasswordSetup, cancelPasswordSetup, addLead, updateLead, bulkUpdateLeads, deleteLeads, addTask, updateTask, addComment, importLeads, addRevenueProduct, updateRevenueProduct, addRevenue, updateRevenueStatus, updateMemberRole, inviteMember, workspace, updateWorkspace,
  }), [crm, currentUser, authReady, loaded, loadError, loadWarning, session, passwordSetupMode, authNotice, clearAuthNotice, refresh, signIn, signOut, requestPasswordReset, completePasswordSetup, cancelPasswordSetup, addLead, updateLead, bulkUpdateLeads, deleteLeads, addTask, updateTask, addComment, importLeads, addRevenueProduct, updateRevenueProduct, addRevenue, updateRevenueStatus, updateMemberRole, inviteMember, workspace, updateWorkspace]);

  return <CRMContext.Provider value={value}>{children}</CRMContext.Provider>;
}

export function useCRM() {
  const context = useContext(CRMContext);
  if (!context) throw new Error("useCRM must be used inside CRMProvider");
  return context;
}
