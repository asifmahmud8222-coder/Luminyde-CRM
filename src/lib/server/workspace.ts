import fs from "node:fs";
import path from "node:path";
import { createServiceClient, isServerSupabaseConfigured } from "@/lib/server/supabase";
import { DEFAULT_WORKSPACE_SETTINGS, LEAD_STAGES } from "@/lib/seed";
import type { LeadStage, WorkspaceCurrency, WorkspaceSettings } from "@/lib/types";

function getLocalSettingsPath() {
  return path.join(process.cwd(), ".workspace-settings.json");
}
const VALID_CURRENCIES: WorkspaceCurrency[] = ["INR", "USD", "EUR", "GBP"];

function isValidTimeZone(zone: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

const MAX_LOGO_URL_LENGTH = 350_000;
const SAFE_DATA_IMAGE_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const SAFE_SVG_DATA_RE = /^data:image\/svg\+xml;base64,[A-Za-z0-9+/=]+$/i;

function isSafeSvgDataUrl(value: string) {
  if (!SAFE_SVG_DATA_RE.test(value)) return false;
  try {
    const base64 = value.slice(value.indexOf(",") + 1);
    const decoded = Buffer.from(base64, "base64").toString("utf8");
    return !/(<script\b|javascript:|on[a-z]+\s*=|<foreignObject\b)/i.test(decoded);
  } catch {
    return false;
  }
}

export function isValidLogoUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed === "/luminyde-logo.png") return true;
  if (trimmed.length > MAX_LOGO_URL_LENGTH) return false;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return /^\/[^\s?#]+(\?[^\s#]*)?$/.test(trimmed);
  }
  if (SAFE_DATA_IMAGE_RE.test(trimmed) || isSafeSvgDataUrl(trimmed)) {
    return true;
  }
  try {
    const url = new URL(trimmed);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

function sanitizeLogoUrl(raw: unknown, fallback: string): string {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "/luminyde-logo.png") return "";
  return isValidLogoUrl(trimmed) ? trimmed : fallback;
}

export function sanitizeWorkspaceSettings(input: Partial<WorkspaceSettings>, fallback: WorkspaceSettings = DEFAULT_WORKSPACE_SETTINGS): WorkspaceSettings {
  const rawName = typeof input.name === "string" ? input.name.trim() : fallback.name;
  const rawSubtitle = typeof input.subtitle === "string" ? input.subtitle.trim() : fallback.subtitle;
  const rawTimezone = typeof input.timezone === "string" ? input.timezone.trim() : fallback.timezone;
  const rawCurrency = input.currency;
  const rawStage = input.defaultLeadStage;
  const rawSource = typeof input.defaultLeadSource === "string" ? input.defaultLeadSource.trim() : fallback.defaultLeadSource;

  return {
    name: rawName.length >= 2 && rawName.length <= 80 ? rawName : fallback.name,
    subtitle: rawSubtitle.length > 0 && rawSubtitle.length <= 60 ? rawSubtitle : rawSubtitle === "" ? "Sales workspace" : fallback.subtitle,
    logoUrl: sanitizeLogoUrl(input.logoUrl, fallback.logoUrl),
    timezone: rawTimezone && isValidTimeZone(rawTimezone) ? rawTimezone : fallback.timezone,
    currency: rawCurrency && VALID_CURRENCIES.includes(rawCurrency) ? rawCurrency : fallback.currency,
    defaultLeadStage: rawStage && LEAD_STAGES.includes(rawStage as LeadStage) ? (rawStage as LeadStage) : fallback.defaultLeadStage,
    defaultLeadSource: rawSource.length >= 1 && rawSource.length <= 60 ? rawSource : fallback.defaultLeadSource,
    skipImportDuplicates: typeof input.skipImportDuplicates === "boolean" ? input.skipImportDuplicates : fallback.skipImportDuplicates,
  };
}

function isMissingSchemaError(error: { code?: string; message?: string } | null | undefined) {
  if (!error) return false;
  return (
    error.code === "PGRST205"
    || error.code === "PGRST204"
    || error.code === "42P01"
    || error.code === "42703"
    || (/(workspace_settings|logo_url)/i.test(error.message ?? "") && /does not exist|schema cache|Could not find/i.test(error.message ?? ""))
  );
}

function isMissingColumnError(error: { code?: string; message?: string } | null | undefined) {
  if (!error) return false;
  return (
    error.code === "PGRST204"
    || error.code === "42703"
    || (/logo_url/i.test(error.message ?? "") && /does not exist|schema cache|Could not find/i.test(error.message ?? ""))
  );
}

function readLocalWorkspaceSettings(): WorkspaceSettings {
  try {
    const localPath = getLocalSettingsPath();
    if (!fs.existsSync(localPath)) return { ...DEFAULT_WORKSPACE_SETTINGS };
    const parsed = JSON.parse(fs.readFileSync(localPath, "utf8")) as Partial<WorkspaceSettings>;
    return sanitizeWorkspaceSettings(parsed, DEFAULT_WORKSPACE_SETTINGS);
  } catch {
    return { ...DEFAULT_WORKSPACE_SETTINGS };
  }
}

function writeLocalWorkspaceSettings(settings: WorkspaceSettings): boolean {
  try {
    fs.writeFileSync(getLocalSettingsPath(), JSON.stringify(settings, null, 2) + "\n", "utf8");
    return true;
  } catch {
    return false;
  }
}

function mapRow(row: Record<string, unknown>, localFallback?: WorkspaceSettings): WorkspaceSettings {
  const hasLogoColumn = Object.prototype.hasOwnProperty.call(row, "logo_url");
  return sanitizeWorkspaceSettings({
    name: typeof row.name === "string" ? row.name : undefined,
    subtitle: typeof row.subtitle === "string" ? row.subtitle : undefined,
    logoUrl: hasLogoColumn ? (typeof row.logo_url === "string" ? row.logo_url : "") : localFallback?.logoUrl,
    timezone: typeof row.timezone === "string" ? row.timezone : undefined,
    currency: row.currency as WorkspaceCurrency | undefined,
    defaultLeadStage: row.default_lead_stage as LeadStage | undefined,
    defaultLeadSource: typeof row.default_lead_source === "string" ? row.default_lead_source : undefined,
    skipImportDuplicates: typeof row.skip_import_duplicates === "boolean" ? row.skip_import_duplicates : undefined,
  });
}

export async function getWorkspaceSettings(): Promise<WorkspaceSettings> {
  if (isServerSupabaseConfigured() && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const service = createServiceClient();
      const { data, error } = await service.from("workspace_settings").select("*").eq("id", "default").maybeSingle();
      if (!error && data) {
        const row = data as Record<string, unknown>;
        const needsLocalLogo = !Object.prototype.hasOwnProperty.call(row, "logo_url");
        return mapRow(row, needsLocalLogo ? readLocalWorkspaceSettings() : undefined);
      }
      if (error && !isMissingSchemaError(error)) {
        throw error;
      }
    } catch (cause) {
      if (!isMissingSchemaError(cause as { code?: string; message?: string })) {
        // Fall through to local fallback cleanly if transient error occurs.
      }
    }
  }
  return readLocalWorkspaceSettings();
}

export async function saveWorkspaceSettings(patch: Partial<WorkspaceSettings>): Promise<WorkspaceSettings> {
  if (typeof patch.name === "string") {
    const trimmed = patch.name.trim();
    if (trimmed.length < 2 || trimmed.length > 80) {
      throw new Error("Workspace name must be between 2 and 80 characters.");
    }
  }
  if (typeof patch.timezone === "string" && !isValidTimeZone(patch.timezone.trim())) {
    throw new Error("Choose a valid IANA timezone.");
  }
  if (typeof patch.logoUrl === "string") {
    const trimmedLogo = patch.logoUrl.trim();
    if (trimmedLogo.length > MAX_LOGO_URL_LENGTH) {
      throw new Error("Logo image is too large. Please choose a smaller image or use an image URL.");
    }
    if (!isValidLogoUrl(trimmedLogo)) {
      throw new Error("Logo must be an uploaded PNG, JPG, WebP, SVG image, or a valid http(s) URL.");
    }
  }

  const current = await getWorkspaceSettings();
  const next = sanitizeWorkspaceSettings(patch, current);

  if (isServerSupabaseConfigured() && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const service = createServiceClient();
    const baseRow = {
      id: "default",
      name: next.name,
      subtitle: next.subtitle,
      timezone: next.timezone,
      currency: next.currency,
      default_lead_stage: next.defaultLeadStage,
      default_lead_source: next.defaultLeadSource,
      skip_import_duplicates: next.skipImportDuplicates,
    };

    const { data, error } = await service
      .from("workspace_settings")
      .upsert({ ...baseRow, logo_url: next.logoUrl })
      .select("*")
      .single();

    if (!error && data) {
      return mapRow(data as Record<string, unknown>);
    }

    if (error && isMissingColumnError(error)) {
      const retry = await service.from("workspace_settings").upsert(baseRow).select("*").single();
      const savedLocally = writeLocalWorkspaceSettings(next);
      if (!savedLocally && next.logoUrl) {
        throw new Error("Run supabase/migrations/0006_workspace_settings.sql in Supabase so custom logos can be saved in production.");
      }
      if (!retry.error && retry.data) {
        return mapRow(retry.data as Record<string, unknown>, next);
      }
    }

    if (error && !isMissingSchemaError(error)) {
      throw new Error(error.message);
    }

    if (error && isMissingSchemaError(error)) {
      const savedLocally = writeLocalWorkspaceSettings(next);
      if (!savedLocally) {
        throw new Error("Supabase table public.workspace_settings is missing. Run supabase/migrations/0006_workspace_settings.sql in your Supabase SQL editor.");
      }
      return next;
    }
  }

  writeLocalWorkspaceSettings(next);
  return next;
}
