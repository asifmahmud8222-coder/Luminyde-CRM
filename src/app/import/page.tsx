"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertCircle, ArrowRight, Check, FileSpreadsheet, FileUp, Globe2, Link2, LoaderCircle, UploadCloud } from "lucide-react";
import * as XLSX from "xlsx";
import { useCRM } from "@/components/crm-provider";
import { Avatar, Button, EmptyState, Input, PageHeader, Select } from "@/components/ui";
import { getOperationErrorMessage } from "@/lib/error-message";
import { LEAD_STAGES } from "@/lib/seed";
import { stageClass, userName, websiteHref } from "@/lib/format";
import type { LeadImportInput, LeadStage } from "@/lib/types";

const CRM_FIELDS = ["Name", "Company", "Website", "Email", "Phone", "Source", "Stage", "Assigned To", "Description", "Created Date", "Updated Date"] as const;
type CRMField = typeof CRM_FIELDS[number];
type ColumnMapping = Record<string, CRMField | "">;
const DEFAULT_MAP: Record<CRMField, string> = { Name: "", Company: "", Website: "", Email: "", Phone: "", Source: "", Stage: "", "Assigned To": "", Description: "", "Created Date": "", "Updated Date": "" };

function guessMap(headers: string[]) {
  const mapping = { ...DEFAULT_MAP };
  for (const header of headers) {
    const normalized = header.trim().toLowerCase().replace(/[_-]/g, " ");
    if (/^(name|customer name|full name|prospect)$/.test(normalized)) mapping.Name = header;
    else if (normalized.includes("email")) mapping.Email = header;
    else if (normalized.includes("phone") || normalized.includes("mobile")) mapping.Phone = header;
    else if (normalized.includes("website") || normalized.includes("web site") || normalized.includes("url") || normalized === "link" || normalized === "site") mapping.Website = header;
    else if (normalized.includes("company") || normalized.includes("organisation") || normalized.includes("organization")) mapping.Company = header;
    else if (normalized.includes("source")) mapping.Source = header;
    else if (normalized.includes("stage") || normalized.includes("status")) mapping.Stage = header;
    else if (normalized.includes("assigned") || normalized.includes("owner") || normalized === "user") mapping["Assigned To"] = header;
    else if (normalized.includes("description") || normalized.includes("notes")) mapping.Description = header;
    else if (normalized.includes("created") && normalized.includes("date")) mapping["Created Date"] = header;
    else if (normalized.includes("updated") && normalized.includes("date")) mapping["Updated Date"] = header;
  }
  return mapping;
}

function initialColumnMapping(headers: string[]): ColumnMapping {
  const fieldToColumn = guessMap(headers);
  return Object.fromEntries(headers.map((column) => [column, CRM_FIELDS.find((field) => fieldToColumn[field] === column) ?? ""]));
}

function parseImportedDate(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const excelDate = new Date(Date.UTC(1899, 11, 30) + Number(trimmed) * 86_400_000);
    if (!Number.isNaN(excelDate.getTime())) return excelDate.toISOString();
  }
  const indianDate = trimmed.match(/^(\d{1,2})[/. -](\d{1,2})[/. -](\d{4})$/);
  if (indianDate) {
    const [, day, month, year] = indianDate;
    const parsed = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
    if (parsed.getUTCFullYear() === Number(year) && parsed.getUTCMonth() === Number(month) - 1 && parsed.getUTCDate() === Number(day)) return parsed.toISOString();
    return undefined;
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

export default function ImportPage() {
  const { leads, users, currentUser, workspace, importLeads } = useCRM();
  const [headers, setHeaders] = useState<string[]>([]); const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [mapping, setMapping] = useState<ColumnMapping>({});
  const [ownerId, setOwnerId] = useState(currentUser.role === "admin" ? "" : currentUser.id); const [defaultStage, setDefaultStage] = useState<LeadStage>(workspace.defaultLeadStage);
  const [skipDuplicates, setSkipDuplicates] = useState(workspace.skipImportDuplicates); const [fileName, setFileName] = useState("");
  useEffect(() => {
    if (!headers.length) {
      setDefaultStage(workspace.defaultLeadStage);
      setSkipDuplicates(workspace.skipImportDuplicates);
    }
  }, [headers.length, workspace.defaultLeadStage, workspace.skipImportDuplicates]);
  const [sheetUrl, setSheetUrl] = useState(""); const [sheetRange, setSheetRange] = useState("");
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [success, setSuccess] = useState("");
  const mappedRows = useMemo(() => {
    const seenKeys = new Set<string>();
    const columnByField: Partial<Record<CRMField, string>> = {};
    for (const [column, field] of Object.entries(mapping)) if (field) columnByField[field] = column;
    return rows.map((row) => {
    const get = (field: CRMField) => { const column = columnByField[field]; return column ? row[column]?.trim() ?? "" : ""; };
    const rawStage = get("Stage");
    const stage = LEAD_STAGES.find((item) => item.toLowerCase() === rawStage.toLowerCase()) ?? defaultStage;
    const name = get("Name"); const email = get("Email"); const phone = get("Phone");
    const keys = [email ? `email:${email.toLowerCase()}` : "", phone ? `phone:${phone.replace(/\D/g, "")}` : ""].filter(Boolean);
    const duplicate = leads.find((lead) => (email && lead.email.toLowerCase() === email.toLowerCase()) || (phone && lead.phone.replace(/\D/g, "") === phone.replace(/\D/g, ""))) ?? (keys.some((key) => seenKeys.has(key)) ? true : undefined);
    keys.forEach((key) => seenKeys.add(key));
    const assigned = get("Assigned To");
    const rowOwner = users.find((user) => user.email.toLowerCase() === assigned.toLowerCase() || user.name.toLowerCase() === assigned.toLowerCase());
    return { raw: row, name, email, phone, company: get("Company"), website: get("Website"), source: get("Source") || fileName || "Spreadsheet", stage, description: get("Description"), createdAt: parseImportedDate(get("Created Date")), updatedAt: parseImportedDate(get("Updated Date")), ownerId: currentUser.role === "admin" ? rowOwner?.id ?? "" : currentUser.id, duplicate };
    }).filter((row) => Object.values(row.raw).some((value) => value.trim()));
  }, [rows, mapping, defaultStage, leads, fileName, users, currentUser]);
  const validRows = mappedRows.filter((row) => row.name.trim());
  const duplicates = mappedRows.filter((row) => row.duplicate).length;
  const eligibleCount = validRows.filter((row) => !skipDuplicates || !row.duplicate).length;

  function setData(matrix: unknown[][], name: string) {
    const headerRow = (matrix[0] ?? []).map((value, index) => String(value ?? "").trim() || `Column ${index + 1}`);
    const dataRows = matrix.slice(1).map((line) => Object.fromEntries(headerRow.map((header, index) => [header, String(line[index] ?? "").trim()]))).filter((row) => Object.values(row).some(Boolean));
    setHeaders(headerRow); setRows(dataRows); setMapping(initialColumnMapping(headerRow)); setFileName(name); setSuccess(""); setError("");
  }

  async function readFile(file?: File) {
    if (!file) return;
    setBusy(true); setError("");
    try {
      const data = await file.arrayBuffer(); const workbook = XLSX.read(data, { type: "array", cellDates: false });
      const first = workbook.SheetNames[0];
      if (!first) throw new Error("This file does not contain a worksheet.");
      setData(XLSX.utils.sheet_to_json(workbook.Sheets[first], { header: 1, raw: false, defval: "" }) as unknown[][], file.name);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not read the spreadsheet."); }
    finally { setBusy(false); }
  }

  async function loadGoogleSheet() {
    setBusy(true); setError(""); setSuccess("");
    try {
      const params = new URLSearchParams({ url: sheetUrl, range: sheetRange });
      const response = await fetch(`/api/integrations/google/sheets?${params}`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not read the Google Sheet.");
      setData(result.values as unknown[][], result.title || "Google Sheets");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not read the Google Sheet."); }
    finally { setBusy(false); }
  }

  async function runImport() {
    setBusy(true); setError(""); setSuccess("");
    const mapped: LeadImportInput[] = validRows.filter((row) => !skipDuplicates || !row.duplicate).map((row) => ({
      name: row.name, email: row.email, phone: row.phone, company: row.company, website: row.website, source: row.source || "Spreadsheet",
      stage: row.stage, ownerId: currentUser.role === "admin" ? row.ownerId || ownerId : currentUser.id, description: row.description, createdAt: row.createdAt, updatedAt: row.updatedAt,
    }));
    try { const count = await importLeads(mapped); setSuccess(`${count} lead${count === 1 ? "" : "s"} imported successfully.`); setRows([]); setHeaders([]); setFileName(""); }
    catch (cause) { setError(getOperationErrorMessage(cause, "Import failed.")); }
    finally { setBusy(false); }
  }

  return <>
    <PageHeader eyebrow="Bring your pipeline together" title="Import data" description="Import from a spreadsheet, map columns to CRM fields, preview duplicates and assign an owner before saving." />
    <section className="grid import-grid">
      <div>
        <div className="import-source-grid">
          <div className="source-card"><div className="source-icon"><UploadCloud size={17} /></div><h3>Upload a spreadsheet</h3><p>Choose a CSV or XLSX file and map its columns before importing.</p><label className="file-drop"><FileUp size={17} /><span>Choose a file to preview</span><input type="file" accept=".csv,.xlsx,.xls" onChange={(e) => void readFile(e.target.files?.[0])} /></label></div>
          <div className="source-card"><div className="source-icon google"><Globe2 size={17} /></div><h3>Import from Google Sheets</h3><p>Connect your account and paste a sheet link to read its rows once.</p><div className="inline-form"><Input value={sheetUrl} onChange={(e) => setSheetUrl(e.target.value)} placeholder="Paste Google Sheets URL" aria-label="Google Sheets URL" /><Button size="sm" disabled={!sheetUrl || busy} onClick={() => void loadGoogleSheet()}>{busy ? <LoaderCircle size={13} className="spin" /> : <Link2 size={13} />}Load</Button></div><Input className="sheet-range-input" value={sheetRange} onChange={(e) => setSheetRange(e.target.value)} placeholder="Optional range, e.g. Leads!A:Z" aria-label="Sheet range" /><a className="source-connect" href="/api/integrations/google/start">Connect Google account <ArrowRight size={12} /></a></div>
        </div>
        {error && <div className="import-alert error"><AlertCircle size={14} />{error}</div>}{success && <div className="import-alert success"><Check size={14} />{success}</div>}
        {headers.length > 0 && <div className="panel mapping-panel"><div className="panel-head"><div><h2>Map your columns</h2><p>{rows.length} rows found in {fileName}</p></div><span className="result-count">{duplicates} possible duplicates</span></div><div className="panel-body"><div className="mapping-row mapping-header"><span>Spreadsheet column</span><span></span><span>CRM field</span></div>{headers.map((column) => <div className="mapping-row" key={column}><span>{column}</span><span className="mapping-arrow"><ArrowRight size={13} /></span><Select aria-label={`Map spreadsheet column ${column}`} value={mapping[column] ?? ""} onChange={(e) => setMapping((state) => ({ ...state, [column]: e.target.value as CRMField | "" }))}><option value="">Do not import</option>{CRM_FIELDS.map((field) => <option key={field} value={field} disabled={Object.entries(mapping).some(([otherColumn, selectedField]) => otherColumn !== column && selectedField === field)}>{field}</option>)}</Select></div>)}<div className="import-options">{currentUser.role === "admin" ? <label className="form-field"><span>Assign imported leads to</span><Select value={ownerId} onChange={(e) => setOwnerId(e.target.value)}><option value="">Unassigned</option>{users.map((user) => <option value={user.id} key={user.id}>{user.name}</option>)}</Select></label> : <div className="form-field"><span>Assign imported leads to</span><div className="readonly-field">{currentUser.name}</div></div>}<label className="form-field"><span>Default lead stage</span><Select value={defaultStage} onChange={(e) => setDefaultStage(e.target.value as LeadStage)}>{LEAD_STAGES.map((item) => <option key={item}>{item}</option>)}</Select></label><label className="checkbox-row"><input type="checkbox" checked={skipDuplicates} onChange={(e) => setSkipDuplicates(e.target.checked)} />Skip rows matching an existing email or phone number</label></div></div><div className="panel-head import-panel-footer"><span>{eligibleCount} valid rows ready to import{duplicates ? ` · ${duplicates} potential duplicates` : ""}</span><Button variant="primary" disabled={!eligibleCount || busy} onClick={() => void runImport()}>{busy ? "Importing…" : `Import ${eligibleCount} leads`}</Button></div></div>}
        {headers.length > 0 && <div className="panel preview-panel"><div className="panel-head"><div><h2>Preview records</h2><p>Review the first rows before they are added to your workspace.</p></div></div><div className="table-wrap preview-table"><table className="data-table"><thead><tr><th>Name</th><th>Company</th><th>Website</th><th>Email</th><th>Stage</th><th>Assigned to</th><th>Match</th></tr></thead><tbody>{mappedRows.slice(0, 10).map((row, index) => <tr key={`${row.email}-${index}`}><td>{row.name || <span className="duplicate-flag">Name required</span>}</td><td>{row.company || "—"}</td><td>{row.website ? (websiteHref(row.website) ? <a href={websiteHref(row.website)} target="_blank" rel="noopener noreferrer">{row.website}</a> : row.website) : "—"}</td><td>{row.email || "—"}</td><td><span className={`stage-pill ${stageClass[row.stage]}`}>{row.stage}</span></td><td>{userName(users, row.ownerId || ownerId)}</td><td>{row.duplicate ? <span className="duplicate-flag">Possible duplicate</span> : <span className="clean-flag">New</span>}</td></tr>)}</tbody></table></div></div>}
      </div>
      <aside className="panel import-aside"><div className="panel-head"><h2>Before you import</h2></div><div className="panel-body"><div className="import-step"><span>1</span><div><b>Choose a source</b><p>CSV and XLSX files can be uploaded. Google Sheets are read when you request an import.</p></div></div><div className="import-step"><span>2</span><div><b>Match the columns</b><p>Connect your spreadsheet headers to CRM fields. Unmapped columns are ignored.</p></div></div><div className="import-step"><span>3</span><div><b>Review duplicates</b><p>Email and phone matches are flagged so you can skip likely duplicates.</p></div></div><div className="import-step"><span>4</span><div><b>Confirm ownership</b><p>Choose who owns the imported leads and a default stage for missing stages.</p></div></div></div><div className="aside-note"><FileSpreadsheet size={14} /><span>Supabase remains the primary source of truth. Sheets are not continuously synchronised.</span></div></aside>
    </section>
  </>;
}
