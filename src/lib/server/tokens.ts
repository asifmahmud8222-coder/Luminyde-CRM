import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

function encryptionKey() {
  const value = process.env.CRM_TOKEN_ENCRYPTION_KEY;
  if (!value || !/^[a-f0-9]{64}$/i.test(value)) throw new Error("CRM_TOKEN_ENCRYPTION_KEY must be a 64-character hex value.");
  return Buffer.from(value, "hex");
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

export function appBaseUrl() {
  return (process.env.APP_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");
}

export function oauthCookieOptions() {
  return { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge: 10 * 60 };
}

type OAuthStateRecord = { userId: string; createdAt: number };
const oauthStateStore = (globalThis as unknown as { __crm_oauth_states?: Map<string, OAuthStateRecord> }).__crm_oauth_states ??= new Map<string, OAuthStateRecord>();

export function storeOAuthState(state: string, userId: string) {
  oauthStateStore.set(state, { userId, createdAt: Date.now() });
  const expire = Date.now() - 15 * 60 * 1000;
  for (const [key, value] of oauthStateStore.entries()) {
    if (value.createdAt < expire) oauthStateStore.delete(key);
  }
}

export function verifyAndConsumeOAuthState(state: string): { valid: boolean; userId?: string } {
  const record = oauthStateStore.get(state);
  if (record) {
    oauthStateStore.delete(state);
    if (Date.now() - record.createdAt < 15 * 60 * 1000) {
      return { valid: true, userId: record.userId };
    }
  }
  return { valid: false };
}
