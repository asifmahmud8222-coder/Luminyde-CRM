"use client";

import { useMemo, useState } from "react";
import { Flag, FolderKanban, Plus, Search } from "lucide-react";
import { useManagement } from "@/components/management/management-provider";
import { BadgePill, MgmtAvatar } from "@/components/management/shared";
import { Button, EmptyState, Input, Select } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { getProjectProgress, statusColor } from "@/lib/management-utils";

export function ProjectsView({
  statusFilter,
  setStatusFilter,
  onOpenProject,
  onNewProject,
}: {
  statusFilter: string;
  setStatusFilter: (value: string) => void;
  onOpenProject: (projectId: string) => void;
  onNewProject: () => void;
}) {
  const { state, can } = useManagement();
  const [query, setQuery] = useState("");
  const [ownerFilter, setOwnerFilter] = useState("");
  const cfg = state.config;

  const projects = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.projects.filter((p) => {
      if (q && !`${p.name} ${p.description}`.toLowerCase().includes(q)) return false;
      if (statusFilter && p.status !== statusFilter) return false;
      if (ownerFilter && p.ownerId !== ownerFilter) return false;
      return true;
    });
  }, [ownerFilter, query, state.projects, statusFilter]);

  return (
    <div className="mgmt-projects-wrap">
      <div className="toolbar">
        <div className="filter-row" style={{ flex: 1 }}>
          <div className="filter-search">
            <Search size={15} />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search projects…" />
          </div>
          <Select className="filter-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All statuses</option>
            {cfg.projectStatuses.map((s) => <option key={s.id} value={s.label}>{s.label}</option>)}
          </Select>
          <Select className="filter-select" value={ownerFilter} onChange={(e) => setOwnerFilter(e.target.value)}>
            <option value="">All owners</option>
            {state.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </Select>
        </div>
        {can("manageProjects") && (
          <Button variant="primary" size="sm" icon={<Plus size={14} />} onClick={onNewProject}>New project</Button>
        )}
      </div>

      {projects.length === 0 ? (
        <EmptyState
          title="No projects found"
          description="Create a project or initiative to group tasks, milestones, files, and discussions."
          action={can("manageProjects") ? <Button variant="primary" onClick={onNewProject}>Create project</Button> : undefined}
        />
      ) : (
        <div className="mgmt-projects-grid">
          {projects.map((project) => {
            const prog = getProjectProgress(project, state.tasks, cfg);
            const owner = state.users.find((u) => u.id === project.ownerId);
            return (
              <div className="panel mgmt-proj-card" key={project.id}>
                <div className="mgmt-proj-card-head">
                  <button type="button" className="mgmt-proj-title-btn" onClick={() => onOpenProject(project.id)}>
                    <FolderKanban size={16} />
                    <b>{project.name}</b>
                  </button>
                  <BadgePill label={project.status} color={statusColor(project.status, cfg.projectStatuses)} />
                </div>
                <p className="mgmt-proj-desc">{project.description || "No description added."}</p>

                <div className="mgmt-progress-block">
                  <div className="mgmt-progress-label">
                    <span>Execution progress</span>
                    <b>{prog.percent}%</b>
                  </div>
                  <div className="mgmt-progress-track">
                    <div className="mgmt-progress-fill" style={{ width: `${prog.percent}%` }} />
                  </div>
                  <div className="mgmt-proj-counts">
                    <span>{prog.completed} completed</span>
                    <span>{prog.pending} pending</span>
                    {prog.overdue > 0 && <span className="mgmt-danger-text">{prog.overdue} overdue</span>}
                    {prog.blocked > 0 && <span className="mgmt-warn-text">{prog.blocked} blocked</span>}
                  </div>
                </div>

                <div className="mgmt-proj-card-foot">
                  <div className="mgmt-assignee-cell">
                    <MgmtAvatar user={owner} size="sm" />
                    <span>{owner?.name ?? "Unassigned"} · {project.memberIds.length} members</span>
                  </div>
                  <span>
                    <Flag size={12} /> {project.milestones.length} milestones
                    {project.targetDate ? ` · Due ${formatDate(project.targetDate)}` : ""}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
