"use client";

import { useState } from "react";
import { AtSign, ExternalLink, FileText, Image as ImageIcon, Link2, Paperclip, Trash2, Upload, Video } from "lucide-react";
import { Avatar, Button, Input, Select } from "@/components/ui";
import { formatDate, formatTime } from "@/lib/format";
import type {
  CustomFieldValue,
  ManagementActivityItem,
  ManagementAttachment,
  ManagementComment,
  ManagementCustomField,
  ManagementUser,
} from "@/lib/management-types";
import { detectAttachmentKind, fileToAttachment } from "@/lib/management-utils";

export function MgmtAvatar({ user, size = "sm" }: { user?: ManagementUser | null; size?: "sm" | "md" | "lg" }) {
  if (!user) return <Avatar name="Unassigned" color="#CBD5E1" size={size} />;
  if (user.avatarUrl) {
    return (
      <img
        src={user.avatarUrl}
        alt={user.name}
        className={`mgmt-avatar-img mgmt-avatar-${size}`}
      />
    );
  }
  return <Avatar name={user.name} color={user.color} size={size} />;
}

export function BadgePill({ label, color }: { label: string; color?: string }) {
  return (
    <span
      className="mgmt-pill"
      style={
        color
          ? { backgroundColor: `${color}18`, color, borderColor: `${color}38` }
          : undefined
      }
    >
      {label}
    </span>
  );
}

export function CustomFieldsEditor({
  fields,
  values,
  readOnly,
  onChange,
}: {
  fields: ManagementCustomField[];
  values: Record<string, CustomFieldValue>;
  readOnly?: boolean;
  onChange: (next: Record<string, CustomFieldValue>) => void;
}) {
  if (!fields.length) return null;

  return (
    <div className="mgmt-custom-fields">
      {fields.map((field) => {
        const value = values[field.id];
        if (field.type === "checkbox") {
          return (
            <label className="checkbox-row" key={field.id}>
              <input
                type="checkbox"
                disabled={readOnly}
                checked={Boolean(value)}
                onChange={(e) => onChange({ ...values, [field.id]: e.target.checked })}
              />
              <span>{field.label}{field.required ? " *" : ""}</span>
            </label>
          );
        }
        return (
          <label className="form-field" key={field.id}>
            <span>{field.label}{field.required ? " *" : ""}</span>
            {field.type === "dropdown" ? (
              <Select
                disabled={readOnly}
                value={typeof value === "string" ? value : ""}
                onChange={(e) => onChange({ ...values, [field.id]: e.target.value })}
              >
                <option value="">Select…</option>
                {field.options.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </Select>
            ) : (
              <Input
                disabled={readOnly}
                type={field.type === "date" ? "date" : field.type === "number" ? "number" : "text"}
                value={value === undefined ? "" : String(value)}
                onChange={(e) =>
                  onChange({
                    ...values,
                    [field.id]: field.type === "number" ? (e.target.value === "" ? "" : Number(e.target.value)) : e.target.value,
                  })
                }
              />
            )}
          </label>
        );
      })}
    </div>
  );
}

export function AttachmentsEditor({
  attachments,
  actorId,
  readOnly,
  onChange,
}: {
  attachments: ManagementAttachment[];
  actorId: string;
  readOnly?: boolean;
  onChange: (next: ManagementAttachment[]) => void;
}) {
  const [linkName, setLinkName] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [error, setError] = useState("");

  function addLink() {
    setError("");
    const url = linkUrl.trim();
    if (!url) return;
    const safeUrl = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    const name = linkName.trim() || safeUrl.replace(/^https?:\/\//i, "").slice(0, 48);
    const nextItem: ManagementAttachment = {
      id: globalThis.crypto?.randomUUID?.() ?? `att-${Date.now()}`,
      name,
      url: safeUrl,
      kind: detectAttachmentKind(name, safeUrl),
      sizeLabel: "Link",
      uploadedBy: actorId,
      createdAt: new Date().toISOString(),
    };
    onChange([...attachments, nextItem]);
    setLinkName("");
    setLinkUrl("");
  }

  async function handleFile(event: React.ChangeEvent<HTMLInputElement>) {
    setError("");
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const item = await fileToAttachment(file, actorId);
      onChange([...attachments, item]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not attach file.");
    }
  }

  function renderIcon(kind: ManagementAttachment["kind"]) {
    if (kind === "image") return <ImageIcon size={14} />;
    if (kind === "video") return <Video size={14} />;
    if (kind === "link") return <Link2 size={14} />;
    return <FileText size={14} />;
  }

  return (
    <div className="mgmt-attachments">
      {attachments.length > 0 && (
        <div className="mgmt-attachment-list">
          {attachments.map((att) => (
            <div className="mgmt-attachment-row" key={att.id}>
              <span className="mgmt-attachment-icon">{renderIcon(att.kind)}</span>
              <a
                href={att.url}
                target="_blank"
                rel="noopener noreferrer"
                download={att.url.startsWith("data:") ? att.name : undefined}
                className="mgmt-attachment-link"
              >
                <b>{att.name}</b>
                <small>{att.sizeLabel}</small>
                <ExternalLink size={12} />
              </a>
              {!readOnly && (
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Remove ${att.name}`}
                  onClick={() => onChange(attachments.filter((item) => item.id !== att.id))}
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {!readOnly && (
        <div className="mgmt-attachment-controls">
          <div className="mgmt-attachment-link-row">
            <Input
              placeholder="Label (e.g. Figma mock, Bug screenshot)"
              value={linkName}
              onChange={(e) => setLinkName(e.target.value)}
            />
            <Input
              placeholder="https://… screenshot, video, or doc URL"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
            />
            <Button type="button" size="sm" icon={<Paperclip size={13} />} onClick={addLink}>
              Attach URL
            </Button>
            <label className="button button-secondary button-sm mgmt-upload-label">
              <Upload size={13} />
              <span>Upload file</span>
              <input type="file" onChange={(e) => void handleFile(e)} hidden />
            </label>
          </div>
          {error && <div className="form-error">{error}</div>}
        </div>
      )}
    </div>
  );
}

export function CommentsThread({
  comments,
  users,
  readOnly,
  onSubmit,
  placeholder = "Share an update, note, or question… Use @Name to mention a teammate.",
}: {
  comments: ManagementComment[];
  users: ManagementUser[];
  readOnly?: boolean;
  onSubmit: (body: string) => Promise<void>;
  placeholder?: string;
}) {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);

  async function post(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = body.trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      await onSubmit(trimmed);
      setBody("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mgmt-comments">
      {comments.length === 0 ? (
        <div className="mgmt-muted-empty">No discussions yet. Start a thread below.</div>
      ) : (
        <div className="mgmt-comment-list">
          {comments.map((comment) => {
            const author = users.find((u) => u.id === comment.authorId);
            return (
              <div className="mgmt-comment-item" key={comment.id}>
                <MgmtAvatar user={author} size="sm" />
                <div className="mgmt-comment-body">
                  <div className="mgmt-comment-head">
                    <b>{author?.name ?? "Team member"}</b>
                    <small>{formatDate(comment.createdAt)} · {formatTime(comment.createdAt)}</small>
                  </div>
                  <p>{comment.body}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!readOnly && (
        <form className="mgmt-comment-form" onSubmit={(e) => void post(e)}>
          <div className="mgmt-mention-bar">
            <span><AtSign size={12} /> Mention:</span>
            {users.slice(0, 8).map((u) => (
              <button
                key={u.id}
                type="button"
                className="mgmt-mention-chip"
                onClick={() => setBody((prev) => `${prev}${prev && !prev.endsWith(" ") ? " " : ""}@${u.name} `)}
              >
                @{u.name}
              </button>
            ))}
          </div>
          <div className="mgmt-comment-compose">
            <Input
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={placeholder}
            />
            <Button type="submit" variant="primary" size="sm" disabled={busy || !body.trim()}>
              {busy ? "Posting…" : "Post"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

export function ActivityHistoryList({
  items,
  users,
}: {
  items: ManagementActivityItem[];
  users: ManagementUser[];
}) {
  if (!items.length) {
    return <div className="mgmt-muted-empty">No activity recorded yet.</div>;
  }
  return (
    <div className="mgmt-history-list">
      {items.map((item) => {
        const actor = users.find((u) => u.id === item.actorId);
        return (
          <div className="mgmt-history-row" key={item.id}>
            <MgmtAvatar user={actor} size="sm" />
            <div>
              <b>{actor?.name ?? "System"}</b> <span>{item.action}</span>
              {item.detail && <small>{item.detail}</small>}
            </div>
            <time>{formatDate(item.createdAt)} · {formatTime(item.createdAt)}</time>
          </div>
        );
      })}
    </div>
  );
}
