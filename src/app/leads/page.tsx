"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Plus, Search, SlidersHorizontal, Trash2 } from "lucide-react";
import * as XLSX from "xlsx";
import { useCRM } from "@/components/crm-provider";
import { Avatar, Button, Input, Modal, PageHeader, Select } from "@/components/ui";
import { LeadFormDialog } from "@/components/lead-form-dialog";
import { getOperationErrorMessage } from "@/lib/error-message";
import { formatDate, initials, stageClass, userName } from "@/lib/format";
import { LEAD_STAGES } from "@/lib/seed";
import type { Lead, LeadStage } from "@/lib/types";

const VALID_PAGE_SIZES = [10, 20, 50, 100, 200] as const;
const LEADS_RETURN_STORAGE_KEY = "luminyde-crm:leads-return";

type PageItem = number | "start-ellipsis" | "end-ellipsis";

function getPageItems(current: number, total: number): PageItem[] {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);
  if (current <= 4) return [1, 2, 3, 4, 5, "end-ellipsis", total];
  if (current >= total - 3) return [1, "start-ellipsis", total - 4, total - 3, total - 2, total - 1, total];
  return [1, "start-ellipsis", current - 1, current, current + 1, "end-ellipsis", total];
}

export default function LeadsPage() {
  const { users, leads, currentUser, bulkUpdateLeads, deleteLeads } = useCRM();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState("All stages");
  const [owner, setOwner] = useState("All owners");
  const [source, setSource] = useState("All sources");
  const [showForm, setShowForm] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [urlHydrated, setUrlHydrated] = useState(false);
  const [selectedLeadIds, setSelectedLeadIds] = useState<Set<string>>(new Set());
  const [bulkStage, setBulkStage] = useState("");
  const [bulkOwner, setBulkOwner] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState("");
  const [bulkNotice, setBulkNotice] = useState("");
  const [showBulkDelete, setShowBulkDelete] = useState(false);
  const [bulkDeleteBusy, setBulkDeleteBusy] = useState(false);
  const [bulkDeleteError, setBulkDeleteError] = useState("");
  const pageSelectRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const q = params.get("q");
    const st = params.get("stage");
    const ow = params.get("owner");
    const src = params.get("source");
    const sz = Number(params.get("size"));
    const pg = Number(params.get("page"));
    if (q) setQuery(q);
    if (st && LEAD_STAGES.includes(st as LeadStage)) setStage(st);
    if (ow) setOwner(ow);
    if (src) setSource(src);
    if (VALID_PAGE_SIZES.includes(sz as typeof VALID_PAGE_SIZES[number])) setPageSize(sz);
    if (Number.isInteger(pg) && pg >= 1) setPage(pg);
    setUrlHydrated(true);
  }, []);

  useEffect(() => {
    if (!urlHydrated) return;
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (stage !== "All stages") params.set("stage", stage);
    if (owner !== "All owners") params.set("owner", owner);
    if (source !== "All sources") params.set("source", source);
    if (pageSize !== 10) params.set("size", String(pageSize));
    if (page > 1) params.set("page", String(page));
    const qs = params.toString();
    const nextUrl = qs ? `/leads?${qs}` : "/leads";
    if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
      window.history.replaceState(window.history.state, "", nextUrl);
    }
    try {
      window.sessionStorage.setItem(LEADS_RETURN_STORAGE_KEY, nextUrl);
    } catch {
      // Ignore storage restrictions.
    }
  }, [urlHydrated, query, stage, owner, source, pageSize, page]);

  function resetToFirstPage() {
    setPage(1);
    setSelectedLeadIds(new Set());
  }

  const sources = useMemo(() => [...new Set(leads.map((lead) => lead.source).filter(Boolean))].sort(), [leads]);
  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return [...leads].filter((lead) => {
      const matchesQuery = !normalized || [lead.name, lead.email, lead.phone, lead.company, lead.website, lead.source].some((value) => value.toLowerCase().includes(normalized));
      const matchesOwner = owner === "All owners" || (owner === "unassigned" ? !lead.ownerId : lead.ownerId === owner);
      return matchesQuery && (stage === "All stages" || lead.stage === stage) && matchesOwner && (source === "All sources" || lead.source === source);
    }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [leads, owner, query, source, stage]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageRows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const pageItems = getPageItems(currentPage, pageCount);
  const canEditLead = (lead: Lead) => currentUser.role === "admin" || lead.ownerId === currentUser.id;
  const selectableLeads = filtered.filter(canEditLead);
  const pageSelectableIds = pageRows.filter(canEditLead).map((lead) => lead.id);
  const pageSelectedCount = pageSelectableIds.filter((id) => selectedLeadIds.has(id)).length;
  const allPageSelected = pageSelectableIds.length > 0 && pageSelectedCount === pageSelectableIds.length;
  useEffect(() => { if (pageSelectRef.current) pageSelectRef.current.indeterminate = pageSelectedCount > 0 && !allPageSelected; }, [pageSelectedCount, allPageSelected]);

  function selectPage(checked: boolean) {
    setSelectedLeadIds((current) => {
      const next = new Set(current);
      pageSelectableIds.forEach((id) => checked ? next.add(id) : next.delete(id));
      return next;
    });
  }

  async function applyBulkChanges() {
    const ids = [...selectedLeadIds].filter((id) => selectableLeads.some((lead) => lead.id === id));
    const patch: { stage?: LeadStage; ownerId?: string } = {};
    if (bulkStage) patch.stage = bulkStage as LeadStage;
    if (currentUser.role === "admin" && bulkOwner) patch.ownerId = bulkOwner === "__unassigned__" ? "" : bulkOwner;
    if (!ids.length || (!patch.stage && !patch.ownerId)) return;
    setBulkBusy(true); setBulkError(""); setBulkNotice("");
    try {
      const count = await bulkUpdateLeads(ids, patch);
      setSelectedLeadIds(new Set()); setBulkStage(""); setBulkOwner("");
      setBulkNotice(`${count} lead${count === 1 ? "" : "s"} updated.`);
    } catch (cause) {
      setBulkError(getOperationErrorMessage(cause, "Could not update the selected leads."));
    } finally { setBulkBusy(false); }
  }

  async function confirmBulkDelete() {
    if (currentUser.role !== "admin") return;
    const ids = [...selectedLeadIds].filter((id) => selectableLeads.some((lead) => lead.id === id));
    if (!ids.length) return;
    setBulkDeleteBusy(true); setBulkDeleteError("");
    try {
      const count = await deleteLeads(ids);
      setSelectedLeadIds(new Set()); setPage(1);
      setBulkNotice(count === ids.length
        ? `${count} lead${count === 1 ? "" : "s"} deleted.`
        : `${count} of ${ids.length} selected leads were deleted. Some may have already been removed or could not be deleted.`);
      setShowBulkDelete(false);
    } catch (cause) {
      setBulkDeleteError(getOperationErrorMessage(cause, "Could not delete the selected leads."));
    } finally { setBulkDeleteBusy(false); }
  }

  function exportLeads() {
    const rows = filtered.map((lead) => ({ Name: lead.name, Company: lead.company, Website: lead.website, Email: lead.email, Phone: lead.phone, Source: lead.source, Stage: lead.stage, "Assigned To": userName(users, lead.ownerId), Description: lead.description, "Created Date": lead.createdAt, "Updated Date": lead.updatedAt }));
    const sheet = XLSX.utils.json_to_sheet(rows);
    const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, sheet, "Leads");
    XLSX.writeFile(book, "luminyde-crm-leads.xlsx");
  }

  return <>
    <PageHeader eyebrow="Customer database" title="All leads" description={currentUser.role === "admin" ? "View every customer, including unassigned leads." : "View assigned customer records. Unassigned leads are restricted to administrators."} actions={<><Button icon={<Download size={15} />} onClick={exportLeads}>Export</Button><Button variant="primary" icon={<Plus size={15} />} onClick={() => setShowForm(true)}>Add lead</Button></>} />
    <div className="toolbar"><div className="filter-row"><label className="filter-search"><Search size={15} /><Input value={query} onChange={(e) => { setQuery(e.target.value); resetToFirstPage(); }} placeholder="Search name, company, email…" aria-label="Search leads" /></label><Select className="filter-select" value={stage} onChange={(e) => { setStage(e.target.value); resetToFirstPage(); }}><option>All stages</option>{LEAD_STAGES.map((item) => <option key={item}>{item}</option>)}</Select><Select className="filter-select" value={owner} onChange={(e) => { setOwner(e.target.value); resetToFirstPage(); }}><option>All owners</option>{currentUser.role === "admin" && <option value="unassigned">Unassigned</option>}{users.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}</Select>{sources.length > 1 && <Select className="filter-select" value={source} onChange={(e) => { setSource(e.target.value); resetToFirstPage(); }}><option>All sources</option>{sources.map((item) => <option key={item}>{item}</option>)}</Select>}</div><span className="result-count"><SlidersHorizontal size={12} style={{ verticalAlign: "-2px", marginRight: 5 }} />{filtered.length} {filtered.length === 1 ? "record" : "records"}</span></div>
    {selectedLeadIds.size > 0 && <div className="bulk-toolbar" role="region" aria-label="Bulk lead actions"><div className="bulk-summary"><b>{selectedLeadIds.size} selected</b><span>of {filtered.length} matching leads</span><div className="bulk-links">{selectedLeadIds.size < selectableLeads.length && <button type="button" onClick={() => setSelectedLeadIds(new Set(selectableLeads.map((lead) => lead.id)))}>Select all {selectableLeads.length} editable</button>}<button type="button" onClick={() => { setSelectedLeadIds(new Set()); setBulkError(""); setBulkNotice(""); }}>Clear</button></div></div><div className="bulk-controls"><Select aria-label="Change lead stage" value={bulkStage} onChange={(event) => setBulkStage(event.target.value)}><option value="">Change stage…</option>{LEAD_STAGES.map((item) => <option key={item} value={item}>{item}</option>)}</Select>{currentUser.role === "admin" && <Select aria-label="Assign selected leads" value={bulkOwner} onChange={(event) => setBulkOwner(event.target.value)}><option value="">Assign owner…</option><option value="__unassigned__">Unassigned</option>{users.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}</Select>}<Button variant="primary" size="sm" disabled={bulkBusy || (!bulkStage && !bulkOwner)} onClick={() => void applyBulkChanges()}>{bulkBusy ? "Updating…" : "Apply changes"}</Button>{currentUser.role === "admin" && <Button variant="danger" size="sm" icon={<Trash2 size={13} />} onClick={() => { setBulkDeleteError(""); setShowBulkDelete(true); }}>Delete selected</Button>}</div></div>}
    {bulkError && <div className="bulk-feedback bulk-error" role="alert">{bulkError}</div>}{bulkNotice && <div className="bulk-feedback bulk-success" role="status">{bulkNotice}</div>}
    <div className="panel lead-table-card"><div className="table-wrap"><table className="data-table"><thead><tr><th className="lead-select-cell"><input ref={pageSelectRef} className="lead-select" type="checkbox" checked={allPageSelected} disabled={pageSelectableIds.length === 0} onChange={(event) => selectPage(event.currentTarget.checked)} aria-label="Select editable leads on this page" /></th><th>Customer</th><th>Stage</th><th>Assigned to</th><th>Lead source</th><th>Last updated</th></tr></thead><tbody>{pageRows.map((lead) => <LeadRow key={lead.id} lead={lead} ownerName={userName(users, lead.ownerId)} ownerColor={users.find((user) => user.id === lead.ownerId)?.color} selected={selectedLeadIds.has(lead.id)} selectable={canEditLead(lead)} onToggleSelect={() => setSelectedLeadIds((current) => { const next = new Set(current); next.has(lead.id) ? next.delete(lead.id) : next.add(lead.id); return next; })} onOpen={() => router.push(`/leads/${lead.id}`)} />)}</tbody></table>{filtered.length === 0 && <div className="empty-state"><span className="empty-mark"><Search size={16} /></span><h3>No matching leads</h3><p>Try a different search or clear one of the filters.</p><Button onClick={() => { setQuery(""); setStage("All stages"); setOwner("All owners"); setSource("All sources"); resetToFirstPage(); }}>Clear filters</Button></div>}</div><div className="pagination"><div className="pagination-meta"><span>Showing {filtered.length ? (currentPage - 1) * pageSize + 1 : 0}–{Math.min(currentPage * pageSize, filtered.length)} of {filtered.length} customer records</span><label className="page-size-control"><span>Rows per page</span><Select className="page-size-select" aria-label="Rows per page" value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); resetToFirstPage(); }}><option value={10}>10</option><option value={20}>20</option><option value={50}>50</option><option value={100}>100</option><option value={200}>200</option></Select></label></div><nav className="pagination-actions" aria-label="Lead list pages"><button type="button" className="small-page page-arrow" aria-label="Previous page" disabled={currentPage <= 1} onClick={() => setPage((current) => Math.max(1, Math.min(current, pageCount) - 1))}>‹</button>{pageItems.map((item, index) => typeof item === "number" ? <button type="button" key={item} className={`small-page ${currentPage === item ? "active" : ""}`} aria-label={`Page ${item}`} aria-current={currentPage === item ? "page" : undefined} onClick={() => setPage(item)}>{item}</button> : <span className="page-ellipsis" key={`${item}-${index}`} aria-hidden="true">…</span>)}<button type="button" className="small-page page-arrow" aria-label="Next page" disabled={currentPage >= pageCount} onClick={() => setPage((current) => Math.min(pageCount, Math.min(current, pageCount) + 1))}>›</button></nav></div></div>
    <div className="inline-note"><span className="note-dot" />Team visibility is on. Lead updates are recorded in the customer activity history.</div>
    {showBulkDelete && <Modal title={`Delete ${selectedLeadIds.size} selected leads?`} description="This permanently removes the selected leads and their related tasks, comments, and stage history." onClose={() => { if (!bulkDeleteBusy) setShowBulkDelete(false); }}><div className="form-grid one-column"><p className="delete-warning">This action cannot be undone.</p>{bulkDeleteError && <div className="form-error">{bulkDeleteError}</div>}<div className="modal-actions"><Button type="button" disabled={bulkDeleteBusy} onClick={() => setShowBulkDelete(false)}>Cancel</Button><Button type="button" variant="danger" disabled={bulkDeleteBusy} icon={<Trash2 size={14} />} onClick={() => void confirmBulkDelete()}>{bulkDeleteBusy ? "Deleting…" : `Delete ${selectedLeadIds.size} leads`}</Button></div></div></Modal>}
    {showForm && <LeadFormDialog onClose={() => setShowForm(false)} />}
  </>;
}

function LeadRow({ lead, ownerName, ownerColor, selected, selectable, onToggleSelect, onOpen }: { lead: Lead; ownerName: string; ownerColor?: string; selected: boolean; selectable: boolean; onToggleSelect: () => void; onOpen: () => void }) {
  const leadHref = `/leads/${lead.id}`;
  return (
    <tr
      className={selected ? "row-selected" : ""}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest("a,input,button,select")) return;
        if (window.getSelection()?.toString()) return;
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
          window.open(leadHref, "_blank", "noopener,noreferrer");
          return;
        }
        onOpen();
      }}
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !(event.target instanceof HTMLAnchorElement || event.target instanceof HTMLInputElement)) {
          onOpen();
        }
      }}
    >
      <td className="lead-select-cell">
        <input className="lead-select" type="checkbox" checked={selected} disabled={!selectable} onClick={(event) => event.stopPropagation()} onChange={onToggleSelect} aria-label={`${selected ? "Deselect" : "Select"} ${lead.name}`} title={selectable ? undefined : "You can only bulk edit leads assigned to you"} />
      </td>
      <td>
        <Link
          href={leadHref}
          className="lead-name-cell lead-name-link"
          onClick={(event) => event.stopPropagation()}
          onContextMenu={(event) => event.stopPropagation()}
        >
          <span className="customer-avatar">{initials(lead.name)}</span>
          <span className="lead-name-copy">
            <b>{lead.name}</b>
            <small>{lead.company || lead.email || "No company added"}</small>
          </span>
        </Link>
      </td>
      <td><span className={`stage-pill ${stageClass[lead.stage]}`}><i className="stage-dot" />{lead.stage}</span></td>
      <td><span className="owner-cell"><Avatar name={ownerName} color={ownerColor} size="sm" />{ownerName}</span></td>
      <td>{lead.source || "—"}</td>
      <td>{formatDate(lead.updatedAt, { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })}</td>
    </tr>
  );
}
