"use client";

import { useMemo, useRef, useState } from "react";
import { Check, Info, MessageCircle } from "lucide-react";
import { Avatar, Button, Textarea } from "@/components/ui";
import type { CRMUser, NotificationDispatchSummary } from "@/lib/types";

interface MentionMatch {
  query: string;
  start: number;
  end: number;
  matches: CRMUser[];
}

function detectMentionMatch(text: string, caret: number, users: CRMUser[]): MentionMatch | null {
  const before = text.slice(0, caret);
  const match = before.match(/(?:^|[\s(])@([^\n@]*)$/);
  if (!match) return null;

  const query = match[1];
  const start = before.lastIndexOf("@");
  const normalized = query.trim().toLowerCase();

  const matches = normalized
    ? users.filter((user) => user.name.toLowerCase().includes(normalized) || user.email.toLowerCase().includes(normalized))
    : users;

  // Close once the user types past a space and no teammate matches the multi-word query.
  if (matches.length === 0 && query.includes(" ")) {
    return null;
  }

  return { query, start, end: caret, matches };
}

function formatDispatchNotice(summary: NotificationDispatchSummary | null): { tone: "success" | "warning"; text: string } | null {
  if (!summary || !summary.outcomes.length) return null;
  const deliveredNames = summary.outcomes.filter((o) => o.status === "delivered").map((o) => `@${o.recipientName}`);
  const issueReasons = summary.outcomes.filter((o) => o.status !== "delivered" && o.reason).map((o) => o.reason!);

  if (deliveredNames.length && !issueReasons.length) {
    return { tone: "success", text: `Slack notification sent to ${deliveredNames.join(", ")}.` };
  }
  if (deliveredNames.length && issueReasons.length) {
    return { tone: "warning", text: `Slack sent to ${deliveredNames.join(", ")}. ${issueReasons.join(" ")}` };
  }
  if (issueReasons.length) {
    return { tone: "warning", text: issueReasons.join(" ") };
  }
  return null;
}

export function CommentComposer({
  users,
  currentUser,
  leadAssigned,
  onSubmit,
}: {
  users: CRMUser[];
  currentUser: CRMUser;
  leadAssigned: boolean;
  onSubmit: (content: string) => Promise<NotificationDispatchSummary | null>;
}) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [text, setText] = useState("");
  const [caretPos, setCaretPos] = useState(0);
  const [dismissedAtStart, setDismissedAtStart] = useState<number | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{ tone: "success" | "warning"; text: string } | null>(null);

  const mentionMatch = useMemo(() => detectMentionMatch(text, caretPos, users), [text, caretPos, users]);
  const isMenuOpen = Boolean(mentionMatch && dismissedAtStart !== mentionMatch.start);
  const safeIndex = mentionMatch && mentionMatch.matches.length > 0 ? Math.min(activeIndex, mentionMatch.matches.length - 1) : 0;

  function placeCursor(nextText: string, nextCaret: number, nextDismissed: number | null) {
    setText(nextText);
    setCaretPos(nextCaret);
    setDismissedAtStart(nextDismissed);
    setActiveIndex(0);
    setNotice(null);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(nextCaret, nextCaret);
    });
  }

  function insertMention(member: CRMUser) {
    if (!mentionMatch) return;
    const inserted = `@${member.name} `;
    const nextText = text.slice(0, mentionMatch.start) + inserted + text.slice(mentionMatch.end);
    const nextCaret = mentionMatch.start + inserted.length;
    placeCursor(nextText, nextCaret, mentionMatch.start);
  }

  function insertQuickTag(member: CRMUser) {
    const el = textareaRef.current;
    const pos = el ? el.selectionStart ?? text.length : text.length;
    const end = el ? el.selectionEnd ?? pos : pos;
    const needsSpaceBefore = pos > 0 && !/[\s(]/.test(text[pos - 1]);
    const token = `${needsSpaceBefore ? " " : ""}@${member.name} `;
    const atOffset = needsSpaceBefore ? pos + 1 : pos;
    const nextText = text.slice(0, pos) + token + text.slice(end);
    placeCursor(nextText, pos + token.length, atOffset);
  }

  function handleChange(event: React.ChangeEvent<HTMLTextAreaElement>) {
    const nextText = event.target.value;
    const nextCaret = event.target.selectionStart ?? nextText.length;
    setText(nextText);
    setCaretPos(nextCaret);
    setActiveIndex(0);
    setNotice(null);
    if (dismissedAtStart !== null && (nextText[dismissedAtStart] !== "@" || nextCaret <= dismissedAtStart + 1)) {
      setDismissedAtStart(null);
    }
  }

  function syncCaret() {
    const el = textareaRef.current;
    if (!el) return;
    setCaretPos(el.selectionStart ?? text.length);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (!isMenuOpen || !mentionMatch) return;
    if (event.key === "ArrowDown" && mentionMatch.matches.length > 0) {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % mentionMatch.matches.length);
    } else if (event.key === "ArrowUp" && mentionMatch.matches.length > 0) {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + mentionMatch.matches.length) % mentionMatch.matches.length);
    } else if ((event.key === "Enter" || event.key === "Tab") && mentionMatch.matches.length > 0) {
      event.preventDefault();
      insertMention(mentionMatch.matches[safeIndex]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      setDismissedAtStart(mentionMatch.start);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!text.trim() || saving) return;
    setSaving(true);
    setError("");
    setNotice(null);
    try {
      const summary = await onSubmit(text.trim());
      setText("");
      setCaretPos(0);
      setDismissedAtStart(null);
      setActiveIndex(0);
      setNotice(formatDispatchNotice(summary));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not post comment.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="comment-form" onSubmit={handleSubmit}>
      <div className="mention-composer">
        <Textarea
          ref={textareaRef}
          rows={3}
          value={text}
          onChange={handleChange}
          onClick={syncCaret}
          onKeyUp={syncCaret}
          onKeyDown={handleKeyDown}
          placeholder="Write an update… type @ to mention a teammate"
          aria-autocomplete="list"
          aria-expanded={isMenuOpen}
        />
        {isMenuOpen && mentionMatch && (
          <div className="mention-menu" role="listbox" aria-label="Mention a team member">
            <div className="mention-menu-head">
              <span>Team members</span>
              <span>↑↓ navigate · Enter to tag</span>
            </div>
            {mentionMatch.matches.length > 0 ? (
              mentionMatch.matches.map((user, index) => (
                <button
                  key={user.id}
                  type="button"
                  role="option"
                  aria-selected={index === safeIndex}
                  className={`mention-option ${index === safeIndex ? "active" : ""}`}
                  onMouseEnter={() => setActiveIndex(index)}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    insertMention(user);
                  }}
                >
                  <Avatar name={user.name} color={user.color} size="sm" />
                  <span className="mention-option-copy">
                    <b>
                      {user.name}
                      {user.id === currentUser.id ? " (you)" : ""}
                    </b>
                    <small>{user.email || (user.role === "admin" ? "Administrator" : "Team member")}</small>
                  </span>
                  <span className={`mention-badge ${user.slackUserId ? "linked" : ""}`}>
                    {user.slackUserId
                      ? "Slack linked"
                      : !leadAssigned && user.role !== "admin"
                        ? "Lead unassigned"
                        : user.role === "admin"
                          ? "Admin"
                          : "Member"}
                  </span>
                </button>
              ))
            ) : (
              <div className="mention-empty">No matching teammates for “@{mentionMatch.query}”</div>
            )}
          </div>
        )}
      </div>

      <div className="comment-form-foot">
        <span className="comment-hint">
          Tag:
          {users.map((user) => (
            <button
              key={user.id}
              type="button"
              className="comment-mention-chip"
              onClick={() => insertQuickTag(user)}
            >
              @{user.name}
            </button>
          ))}
        </span>
        <Button type="submit" variant="primary" size="sm" disabled={!text.trim() || saving}>
          <MessageCircle size={13} />
          {saving ? "Posting…" : "Post comment"}
        </Button>
      </div>
      {error && <div className="form-error">{error}</div>}
      {notice && (
        <div className={`comment-notice ${notice.tone}`}>
          {notice.tone === "success" ? <Check size={13} /> : <Info size={13} />}
          <span>{notice.text}</span>
        </div>
      )}
    </form>
  );
}
