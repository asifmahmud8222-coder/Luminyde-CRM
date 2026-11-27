import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

type RequestLike = {
  headers?: { get(name: string): string | null };
  nextUrl?: { origin?: string };
};

function encryptionKey() {
  const value = process.env.CRM_TOKEN_ENCRYPTION_KEY;
  if (!value || !/^[a-f0-9]{64}$/i.test(value)) throw new Error("CRM_TOKEN_ENCRYPTION_KEY must be a 64-character hex value.");
  return Buffer.from(value, "hex");
}

function optionalEncryptionKey(): Buffer | null {
  const value = process.env.CRM_TOKEN_ENCRYPTION_KEY;
  return value && /^[a-f0-9]{64}$/i.test(value) ? Buffer.from(value, "hex") : null;
}

export function encryptToken(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptToken(value: string) {
  const [version, ivPart, tagPart, dataPart] = value.split(".");
  if (version !== "v1" || !ivPart || !tagPart || !dataPart) throw new Error("Unsupported encrypted token format.");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivPart, "base64url"));
  decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(dataPart, "base64url")), decipher.final()]).toString("utf8");
}

export function appBaseUrl(request?: RequestLike) {
  const configured = (process.env.APP_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || "").trim().replace(/\/$/, "");
  const isLocalConfigured = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(configured);
  if (configured && !isLocalConfigured) {
    return configured;
  }
  if (request) {
    const forwardedHost = request.headers?.get("x-forwarded-host")?.split(",")[0]?.trim();
    const host = forwardedHost || request.headers?.get("host")?.split(",")[0]?.trim();
    if (host) {
      const forwardedProto = request.headers?.get("x-forwarded-proto")?.split(",")[0]?.trim();
      const proto = forwardedProto || (/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host) ? "http" : "https");
      return `${proto}://${host}`.replace(/\/$/, "");
    }
    if (request.nextUrl?.origin) {
      return request.nextUrl.origin.replace(/\/$/, "");
    }
  }
  return (configured || "http://localhost:3000").replace(/\/$/, "");
}

export function oauthCookieOptions(request?: RequestLike) {
  const base = appBaseUrl(request);
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production" || base.startsWith("https://"),
    sameSite: "lax" as const,
    path: "/",
    maxAge: 10 * 60,
  };
}

type OAuthStateRecord = { userId: string; createdAt: number };
const OAUTH_STATE_TTL_MS = 15 * 60 * 1000;
const oauthStateStore = (globalThis as unknown as { __crm_oauth_states?: Map<string, OAuthStateRecord> }).__crm_oauth_states ??= new Map<string, OAuthStateRecord>();

export function createOAuthState(userId: string): string {
  const key = optionalEncryptionKey();
  if (key) {
    const payload = Buffer.from(JSON.stringify({ u: userId, t: Date.now(), n: randomBytes(12).toString("base64url") }), "utf8").toString("base64url");
    const sig = createHmac("sha256", key).update(payload).digest("base64url");
    const signed = `s1.${payload}.${sig}`;
    storeOAuthState(signed, userId);
    return signed;
  }
  const state = randomBytes(24).toString("base64url");
  storeOAuthState(state, userId);
  return state;
}

export function storeOAuthState(state: string, userId: string) {
  oauthStateStore.set(state, { userId, createdAt: Date.now() });
  const expire = Date.now() - OAUTH_STATE_TTL_MS;
  for (const [key, value] of oauthStateStore.entries()) {
    if (value.createdAt < expire) oauthStateStore.delete(key);
  }
}

export function verifyAndConsumeOAuthState(state: string): { valid: boolean; userId?: string } {
  const record = oauthStateStore.get(state);
  if (record) {
    oauthStateStore.delete(state);
    if (Date.now() - record.createdAt < OAUTH_STATE_TTL_MS) {
      return { valid: true, userId: record.userId };
    }
  }

  if (state.startsWith("s1.")) {
    const parts = state.split(".");
    const key = optionalEncryptionKey();
    if (parts.length === 3 && key) {
      const [, payload, sig] = parts;
      const expected = createHmac("sha256", key).update(payload).digest("base64url");
      const sigBuf = Buffer.from(sig, "utf8");
      const expectedBuf = Buffer.from(expected, "utf8");
      if (sigBuf.length === expectedBuf.length && timingSafeEqual(sigBuf, expectedBuf)) {
        try {
          const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { u?: string; t?: number };
          if (typeof parsed.u === "string" && typeof parsed.t === "number" && Date.now() - parsed.t < OAUTH_STATE_TTL_MS) {
            return { valid: true, userId: parsed.u };
          }
        } catch {
          return { valid: false };
        }
      }
    }
  }

  return { valid: false };
}
