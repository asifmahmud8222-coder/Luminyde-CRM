"use client";

import { useRef, useState } from "react";
import { ImagePlus, LockKeyhole, RotateCcw } from "lucide-react";
import { useCRM } from "@/components/crm-provider";
import { Button, Input, Modal, Select } from "@/components/ui";
import { LEAD_SOURCES, LEAD_STAGES, WORKSPACE_CURRENCIES, WORKSPACE_TIMEZONES } from "@/lib/seed";
import type { LeadStage, WorkspaceCurrency } from "@/lib/types";

const MAX_RAW_FILE_BYTES = 5 * 1024 * 1024;
const MAX_ENCODED_LENGTH = 340_000;
const MAX_LOGO_WIDTH = 560;
const MAX_LOGO_HEIGHT = 160;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(new Error("Could not read selected image file."));
    reader.readAsDataURL(file);
  });
}

async function processLogoFile(file: File): Promise<string> {
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error("Logo file must be smaller than 5 MB.");
  }

  const isSvg = file.type === "image/svg+xml" || /\.svg$/i.test(file.name);
  if (isSvg) {
    const svgText = await file.text();
    if (/(<script\b|javascript:|on[a-z]+\s*=|<foreignObject\b)/i.test(svgText)) {
      throw new Error("SVG logo contains unsupported active script content.");
    }
    const bytes = new TextEncoder().encode(svgText);
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    const encoded = `data:image/svg+xml;base64,${btoa(binary)}`;
    if (encoded.length > MAX_ENCODED_LENGTH) {
      throw new Error("SVG logo is too large after encoding. Simplify paths or use an image URL.");
    }
    return encoded;
  }

  if (!file.type.startsWith("image/") && !/\.(png|jpe?g|webp|gif)$/i.test(file.name)) {
    throw new Error("Please select a PNG, JPG, WebP, GIF, or SVG logo file.");
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode the selected image file."));
      el.src = objectUrl;
    });

    const scale = Math.min(1, MAX_LOGO_WIDTH / Math.max(1, img.naturalWidth), MAX_LOGO_HEIGHT / Math.max(1, img.naturalHeight));
    if (scale === 1 && file.size <= 140_000) {
      const raw = await readFileAsDataUrl(file);
      if (raw.length <= MAX_ENCODED_LENGTH) return raw;
    }

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas context is unavailable in this browser.");
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    let encoded = canvas.toDataURL("image/png");
    if (encoded.length > MAX_ENCODED_LENGTH) {
      encoded = canvas.toDataURL("image/webp", 0.9);
    }
    if (encoded.length > MAX_ENCODED_LENGTH) {
      throw new Error("Logo image is still too large after compression. Try a simpler PNG or an external image URL.");
    }
    return encoded;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function WorkspaceSettingsDialog({ onClose }: { onClose: () => void }) {
  const { workspace, currentUser, updateWorkspace } = useCRM();
  const isAdmin = currentUser.role === "admin";
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState(workspace.name);
  const [subtitle, setSubtitle] = useState(workspace.subtitle);
  const [logoUrl, setLogoUrl] = useState(workspace.logoUrl);
  const [timezone, setTimezone] = useState(workspace.timezone);
  const [currency, setCurrency] = useState<WorkspaceCurrency>(workspace.currency);
  const [defaultLeadStage, setDefaultLeadStage] = useState<LeadStage>(workspace.defaultLeadStage);
  const [defaultLeadSource, setDefaultLeadSource] = useState(workspace.defaultLeadSource);
  const [skipImportDuplicates, setSkipImportDuplicates] = useState(workspace.skipImportDuplicates);
  const [logoLoadError, setLogoLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const previewLetter = (name.trim()[0] || "L").toUpperCase();
  const effectiveLogoUrl = logoUrl.trim() || "/luminyde-logo.png";
  const isUploadedDataUrl = logoUrl.startsWith("data:");
  const hasCustomLogo = logoUrl.trim() !== "" && logoUrl.trim() !== "/luminyde-logo.png";

  async function onLogoFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !isAdmin) return;
    setError("");
    setLogoLoadError(false);
    try {
      const encoded = await processLogoFile(file);
      setLogoUrl(encoded);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not process selected logo.");
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isAdmin) return;
    setSaving(true);
    setError("");
    try {
      await updateWorkspace({
        name: name.trim(),
        subtitle: subtitle.trim() || "Sales workspace",
        logoUrl: logoUrl.trim(),
        timezone,
        currency,
        defaultLeadStage,
        defaultLeadSource,
        skipImportDuplicates,
      });
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save workspace settings.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title="Sales workspace settings"
      description="Customize your brand logo, workspace identity, and team defaults across leads, revenue, and imports."
      onClose={onClose}
      wide
    >
      <form className="form-grid" onSubmit={submit}>
        <div className="workspace-preview-card form-field-full">
          <div className="workspace-preview-brand">
            <img
              src={logoLoadError ? "/luminyde-logo.png" : effectiveLogoUrl}
              alt={name.trim() || "Workspace logo"}
              className="workspace-preview-logo"
              onLoad={() => setLogoLoadError(false)}
              onError={() => {
                if (effectiveLogoUrl !== "/luminyde-logo.png") setLogoLoadError(true);
              }}
            />
            <span className="brand-badge">CRM</span>
          </div>
          <div className="workspace-preview-divider" aria-hidden="true" />
          <div className="workspace-avatar">{previewLetter}</div>
          <div className="workspace-preview-copy">
            <b>{name.trim() || "Luminyde CRM"}</b>
            <small>{subtitle.trim() || "Sales workspace"}</small>
          </div>
          <span className="workspace-preview-badge">{currency} · {timezone}</span>
        </div>

        <div className="form-field form-field-full">
          <span>Brand logo</span>
          <div className="workspace-logo-editor">
            <div className="workspace-logo-thumb">
              <img
                src={logoLoadError ? "/luminyde-logo.png" : effectiveLogoUrl}
                alt="Selected workspace logo"
                onLoad={() => setLogoLoadError(false)}
                onError={() => {
                  if (effectiveLogoUrl !== "/luminyde-logo.png") setLogoLoadError(true);
                }}
              />
            </div>
            <div className="workspace-logo-controls">
              <div className="workspace-logo-actions">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                  hidden
                  disabled={!isAdmin || saving}
                  onChange={onLogoFileChange}
                />
                <Button
                  type="button"
                  size="sm"
                  icon={<ImagePlus size={14} />}
                  disabled={!isAdmin || saving}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {hasCustomLogo ? "Change logo" : "Upload logo"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  icon={<RotateCcw size={14} />}
                  disabled={!isAdmin || saving || !hasCustomLogo}
                  onClick={() => {
                    setLogoUrl("");
                    setLogoLoadError(false);
                    setError("");
                  }}
                >
                  Reset default
                </Button>
                {isUploadedDataUrl && <span className="workspace-logo-pill">Custom image ready</span>}
              </div>
              <Input
                disabled={!isAdmin || saving}
                value={isUploadedDataUrl ? "" : logoUrl}
                onChange={(e) => {
                  setLogoLoadError(false);
                  setLogoUrl(e.target.value);
                }}
                placeholder={isUploadedDataUrl ? "Custom image uploaded (or paste https:// URL to replace)" : "Or paste logo image URL (https://...)"}
                aria-label="Brand logo URL"
              />
              <p className="workspace-logo-hint">
                {logoLoadError
                  ? "Preview failed to load that URL — check the image link or upload a file instead."
                  : "Upload PNG, JPG, WebP, or SVG (transparent horizontal logos work best in the sidebar header)."}
              </p>
            </div>
          </div>
        </div>

        <label className="form-field">
          <span>Workspace name <b>*</b></span>
          <Input
            required
            minLength={2}
            maxLength={80}
            disabled={!isAdmin || saving}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. FitUnified CRM"
          />
        </label>

        <label className="form-field">
          <span>Workspace label</span>
          <Input
            maxLength={60}
            disabled={!isAdmin || saving}
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
            placeholder="Sales workspace"
          />
        </label>

        <label className="form-field">
          <span>Display timezone</span>
          <Select
            disabled={!isAdmin || saving}
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
          >
            {WORKSPACE_TIMEZONES.map((tz) => (
              <option key={tz.value} value={tz.value}>{tz.label}</option>
            ))}
          </Select>
        </label>

        <label className="form-field">
          <span>Workspace currency</span>
          <Select
            disabled={!isAdmin || saving}
            value={currency}
            onChange={(e) => setCurrency(e.target.value as WorkspaceCurrency)}
          >
            {WORKSPACE_CURRENCIES.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </Select>
        </label>

        <label className="form-field">
          <span>Default stage for new leads</span>
          <Select
            disabled={!isAdmin || saving}
            value={defaultLeadStage}
            onChange={(e) => setDefaultLeadStage(e.target.value as LeadStage)}
          >
            {LEAD_STAGES.map((stage) => (
              <option key={stage} value={stage}>{stage}</option>
            ))}
          </Select>
        </label>

        <label className="form-field">
          <span>Default lead source</span>
          <Select
            disabled={!isAdmin || saving}
            value={defaultLeadSource}
            onChange={(e) => setDefaultLeadSource(e.target.value)}
          >
            {LEAD_SOURCES.map((source) => (
              <option key={source} value={source}>{source}</option>
            ))}
          </Select>
        </label>

        <label className="checkbox-row form-field-full">
          <input
            type="checkbox"
            disabled={!isAdmin || saving}
            checked={skipImportDuplicates}
            onChange={(e) => setSkipImportDuplicates(e.target.checked)}
          />
          Skip duplicate email/phone rows by default during spreadsheet imports
        </label>

        {!isAdmin && (
          <div className="invite-role-note form-field-full">
            <LockKeyhole size={14} />
            Only workspace administrators can modify shared workspace settings.
          </div>
        )}

        {error && <div className="form-error form-field-full">{error}</div>}

        <div className="modal-actions form-field-full">
          <Button type="button" disabled={saving} onClick={onClose}>
            {isAdmin ? "Cancel" : "Close"}
          </Button>
          {isAdmin && (
            <Button type="submit" variant="primary" disabled={saving || name.trim().length < 2}>
              {saving ? "Saving…" : "Save workspace"}
            </Button>
          )}
        </div>
      </form>
    </Modal>
  );
}
