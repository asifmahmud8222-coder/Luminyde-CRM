type SupabaseErrorLike = {
  code?: unknown;
  message?: unknown;
  details?: unknown;
  hint?: unknown;
};

/** Supabase PostgREST errors are plain objects in some client versions, not Error instances. */
export function getOperationErrorMessage(cause: unknown, fallback: string) {
  if (cause instanceof Error && cause.message) return cause.message;
  if (typeof cause === "string" && cause.trim()) return cause;
  if (!cause || typeof cause !== "object") return fallback;

  const error = cause as SupabaseErrorLike;
  const message = typeof error.message === "string" ? error.message.trim() : "";
  const code = typeof error.code === "string" ? error.code.trim() : "";
  const details = typeof error.details === "string" ? error.details.trim() : "";
  const hint = typeof error.hint === "string" ? error.hint.trim() : "";
  const explanation = [message, details, hint].filter(Boolean).join(" ");

  if (!explanation) return fallback;
  return `${explanation}${code ? ` (code ${code})` : ""}`;
}
