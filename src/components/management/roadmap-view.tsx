"use client";

import { useMemo, useState } from "react";
import { ArrowRightLeft, FolderPlus, Lightbulb, Map, Plus, Search, ThumbsUp, Trash2 } from "lucide-react";
import { useManagement } from "@/components/management/management-provider";
import { AttachmentsEditor, BadgePill, CommentsThread, MgmtAvatar } from "@/components/management/shared";
import { Button, EmptyState, Input, Modal, Select, Textarea } from "@/components/ui";
import type { ManagementAttachment, ManagementIdea, RoadmapBucket } from "@/lib/management-types";

const BUCKETS: RoadmapBucket[] = ["Now", "Next", "Later", "Unscheduled"];
const IMPACT_COLORS: Record<ManagementIdea["expectedImpact"], string> = {
  High: "#0F8E54",
  Medium: "#2563EB",
  Low: "#64748B",
};

export function RoadmapView({
  onJumpTask,
  onJumpProject,
}: {
  onJumpTask: (taskId: string) => void;
  onJumpProject: (projectId: string) => void;
}) {
  const { state, currentMember, runAction, can } = useManagement();
  const cfg = state.config;
  const [subView, setSubView] = useState<"pipeline" | "roadmap">("pipeline");
  const [roadmapGroup, setRoadmapGroup] = useState<"bucket" | "period">("bucket");
  const [query, setQuery] = useState("");
  const [stageFilter, setStageFilter] = useState("");
  const [selectedIdeaId, setSelectedIdeaId] = useState<string | null>(null);
  const [showNewIdea, setShowNewIdea] = useState(false);

  const selectedIdea = selectedIdeaId ? state.ideas.find((i) => i.id === selectedIdeaId) ?? null : null;

  const filteredIdeas = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.ideas
      .filter((i) => {
        if (q && !`${i.title} ${i.problemDescription} ${i.proposedSolution} ${i.intendedFor}`.toLowerCase().includes(q)) return false;
        if (stageFilter && i.status !== stageFilter) return false;
        return true;
      })
      .sort((a, b) => b.votes.length - a.votes.length || b.updatedAt.localeCompare(a.updatedAt));
  }, [query, stageFilter, state.ideas]);

  return (
    <div className="mgmt-roadmap-wrap">
      <div className="mgmt-tasks-top">
        <div className="task-tabs">
          <button type="button" className={`task-tab ${subView === "pipeline" ? "active" : ""}`} onClick={() => setSubView("pipeline")}>
            <Lightbulb size={14} /> Idea Pipeline ({state.ideas.length})
          </button>
          <button type="button" className={`task-tab ${subView === "roadmap" ? "active" : ""}`} onClick={() => setSubView("roadmap")}>
            <Map size={14} /> Product Roadmap
          </button>
        </div>
        <div className="mgmt-tasks-top-actions">
          {subView === "roadmap" && (
            <Select style={{ width: 170 }} value={roadmapGroup} onChange={(e) => setRoadmapGroup(e.target.value as "bucket" | "period")}>
              <option value="bucket">Group: Now / Next / Later</option>
              <option value="period">Group: Timeline Periods</option>
            </Select>
          )}
          {can("submitIdeasAndFeedback") && (
            <Button size="sm" variant="primary" icon={<Plus size={14} />} onClick={() => setShowNewIdea(true)}>Submit idea</Button>
          )}
        </div>
      </div>

      <div className="toolbar">
        <div className="filter-row" style={{ flex: 1 }}>
          <div className="filter-search">
            <Search size={15} />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search ideas, problems, customer audiences…" />
          </div>
          <Select className="filter-select" value={stageFilter} onChange={(e) => setStageFilter(e.target.value)}>
            <option value="">All pipeline stages</option>
            {cfg.ideaStages.map((st) => <option key={st} value={st}>{st}</option>)}
          </Select>
        </div>
      </div>

      {subView === "pipeline" ? (
        filteredIdeas.length === 0 ? (
          <EmptyState
            title="No ideas submitted yet"
            description="Capture product improvements, customer requests, and growth ideas in one structured pipeline."
            action={can("submitIdeasAndFeedback") ? <Button variant="primary" onClick={() => setShowNewIdea(true)}>Submit idea</Button> : undefined}
          />
        ) : (
          <div className="mgmt-ideas-grid">
            {filteredIdeas.map((idea) => {
              const voted = idea.votes.includes(currentMember.id);
              const author = state.users.find((u) => u.id === idea.createdBy);
              return (
                <div className="panel mgmt-idea-card" key={idea.id}>
                  <div className="mgmt-idea-head">
                    <button
                      type="button"
                      className={`mgmt-vote-btn ${voted ? "voted" : ""}`}
                      disabled={!can("commentAndDiscuss")}
                      onClick={() => void runAction("toggleIdeaVote", { ideaId: idea.id })}
                    >
                      <ThumbsUp size={13} />
                      <b>{idea.votes.length}</b>
                    </button>
                    <button type="button" className="mgmt-idea-title" onClick={() => setSelectedIdeaId(idea.id)}>
                      <b>{idea.title}</b>
                      <small>{idea.intendedFor || "FitKhata users"} · Source: {idea.source}</small>
                    </button>
                  </div>
                  <p className="mgmt-proj-desc">{idea.problemDescription || idea.proposedSolution || "Open to view full proposal."}</p>
                  <div className="mgmt-idea-meta">
                    <BadgePill label={idea.status} color="#2563EB" />
                    <BadgePill label={`Impact: ${idea.expectedImpact}`} color={IMPACT_COLORS[idea.expectedImpact]} />
                    <BadgePill label={`Effort: ${idea.estimatedEffort}`} color="#7C3AED" />
                    <BadgePill label={idea.roadmapBucket} color="#0F8E54" />
                  </div>
                  <div className="mgmt-proj-card-foot">
                    <div className="mgmt-assignee-cell">
                      <MgmtAvatar user={author} size="sm" />
                      <span>{author?.name ?? "Team"} · {idea.comments.length} comments</span>
                    </div>
                    <Button size="sm" onClick={() => setSelectedIdeaId(idea.id)}>Review</Button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        <div className="mgmt-kanban-board">
          {(roadmapGroup === "bucket" ? BUCKETS : [...cfg.roadmapPeriods, "Unscheduled"]).map((col) => {
            const colIdeas = filteredIdeas.filter((i) =>
              roadmapGroup === "bucket" ? i.roadmapBucket === col : (i.roadmapBucket === "Unscheduled" ? col === "Unscheduled" : i.roadmapPeriod === col),
            );
            return (
              <div className="mgmt-kanban-col" key={col}>
                <div className="mgmt-kanban-head" style={{ borderTopColor: col === "Now" ? "#0F8E54" : col === "Next" ? "#2563EB" : "#64748B" }}>
                  <b>{col}</b>
                  <span>{colIdeas.length}</span>
                </div>
                <div className="mgmt-kanban-cards">
                  {colIdeas.map((idea) => (
                    <div className="mgmt-kanban-card" key={idea.id}>
                      <div className="mgmt-kanban-card-top">
                        <BadgePill label={idea.status} color="#2563EB" />
                        <span className="mgmt-cat-mini">▲ {idea.votes.length}</span>
                      </div>
                      <button type="button" className="mgmt-kanban-title" onClick={() => setSelectedIdeaId(idea.id)}>{idea.title}</button>
                      <small className="mgmt-kanban-proj">{idea.roadmapPeriod} · Effort {idea.estimatedEffort}</small>
                      <div className="mgmt-kanban-foot">
                        <span>{idea.linkedProjectId ? "Linked to Project" : idea.linkedTaskId ? "Linked to Task" : idea.source}</span>
                      </div>
                    </div>
                  ))}
                  {colIdeas.length === 0 && <div className="mgmt-muted-empty">Nothing planned in {col}.</div>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {(showNewIdea || selectedIdea) && (
        <IdeaDetailModal
          idea={selectedIdea}
          onClose={() => {
            setShowNewIdea(false);
            setSelectedIdeaId(null);
          }}
          onJumpTask={onJumpTask}
          onJumpProject={onJumpProject}
        />
      )}
    </div>
  );
}

function IdeaDetailModal({
  idea,
  onClose,
  onJumpTask,
  onJumpProject,
}: {
  idea: ManagementIdea | null;
  onClose: () => void;
  onJumpTask: (taskId: string) => void;
  onJumpProject: (projectId: string) => void;
}) {
  const { state, currentMember, runAction, can } = useManagement();
  const cfg = state.config;
  const isNew = !idea;
  const canEdit = isNew ? can("submitIdeasAndFeedback") : can("manageRoadmap");

  const [title, setTitle] = useState(idea?.title ?? "");
  const [problemDescription, setProblemDescription] = useState(idea?.problemDescription ?? "");
  const [proposedSolution, setProposedSolution] = useState(idea?.proposedSolution ?? "");
  const [intendedFor, setIntendedFor] = useState(idea?.intendedFor ?? "");
  const [expectedImpact, setExpectedImpact] = useState<ManagementIdea["expectedImpact"]>(idea?.expectedImpact ?? "Medium");
  const [impactNotes, setImpactNotes] = useState(idea?.impactNotes ?? "");
  const [estimatedEffort, setEstimatedEffort] = useState<ManagementIdea["estimatedEffort"]>(idea?.estimatedEffort ?? "M");
  const [source, setSource] = useState(idea?.source ?? "Team Brainstorm");
  const [status, setStatus] = useState(idea?.status ?? cfg.ideaStages[0] ?? "Submitted");
  const [roadmapBucket, setRoadmapBucket] = useState<RoadmapBucket>(idea?.roadmapBucket ?? "Unscheduled");
  const [roadmapPeriod, setRoadmapPeriod] = useState(idea?.roadmapPeriod ?? cfg.roadmapPeriods[0] ?? "Q1 2027");
  const [attachments, setAttachments] = useState<ManagementAttachment[]>(idea?.attachments ?? []);
  const [subTab, setSubTab] = useState<"details" | "comments">("details");
  const [busy, setBusy] = useState(false);

  const liveIdea = idea ? (state.ideas.find((i) => i.id === idea.id) ?? idea) : null;

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!canEdit) return;
    setBusy(true);
    try {
      await runAction(isNew ? "createIdea" : "updateIdea", {
        id: liveIdea?.id,
        title,
        problemDescription,
        proposedSolution,
        intendedFor,
        expectedImpact,
        impactNotes,
        estimatedEffort,
        source,
        status,
        roadmapBucket,
        roadmapPeriod,
        attachments,
      });
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal wide title={isNew ? "Submit product idea" : liveIdea?.title ?? "Idea"} description="Capture the problem, solution, expected impact, and convert validated ideas directly into roadmap tasks or projects." onClose={onClose}>
      {!isNew && liveIdea && (
        <div className="mgmt-modal-tabs">
          <button type="button" className={subTab === "details" ? "active" : ""} onClick={() => setSubTab("details")}>Proposal & Evaluation</button>
          <button type="button" className={subTab === "comments" ? "active" : ""} onClick={() => setSubTab("comments")}>Comments ({liveIdea.comments.length})</button>
          <span style={{ flex: 1 }} />
          {liveIdea.linkedTaskId && (
            <Button size="sm" onClick={() => { onClose(); onJumpTask(liveIdea.linkedTaskId!); }}>Open linked task</Button>
          )}
          {liveIdea.linkedProjectId && (
            <Button size="sm" onClick={() => { onClose(); onJumpProject(liveIdea.linkedProjectId!); }}>Open linked project</Button>
          )}
          {can("manageRoadmap") && (
            <>
              <Button size="sm" icon={<ArrowRightLeft size={13} />} onClick={() => void runAction("convertIdea", { ideaId: liveIdea.id, target: "task" }).then(onClose)}>
                Convert to task
              </Button>
              <Button size="sm" icon={<FolderPlus size={13} />} onClick={() => void runAction("convertIdea", { ideaId: liveIdea.id, target: "project" }).then(onClose)}>
                Convert to project
              </Button>
            </>
          )}
        </div>
      )}

      {subTab === "comments" && liveIdea ? (
        <CommentsThread
          comments={liveIdea.comments}
          users={state.users}
          readOnly={!can("commentAndDiscuss")}
          onSubmit={async (body) => {
            await runAction("addIdeaComment", { ideaId: liveIdea.id, body });
          }}
        />
      ) : (
        <form className="form-grid" onSubmit={(e) => void save(e)}>
          <label className="form-field form-field-full">
            <span>Idea title <b>*</b></span>
            <Input required disabled={!canEdit} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Automated membership freeze workflow" />
          </label>
          <label className="form-field form-field-full">
            <span>Problem description</span>
            <Textarea disabled={!canEdit} rows={2} value={problemDescription} onChange={(e) => setProblemDescription(e.target.value)} />
          </label>
          <label className="form-field form-field-full">
            <span>Proposed solution</span>
            <Textarea disabled={!canEdit} rows={2} value={proposedSolution} onChange={(e) => setProposedSolution(e.target.value)} />
          </label>
          <label className="form-field">
            <span>Who this is intended for</span>
            <Input disabled={!canEdit} value={intendedFor} onChange={(e) => setIntendedFor(e.target.value)} placeholder="Gym owners, trainers, front-desk, internal team" />
          </label>
          <label className="form-field">
            <span>Source of idea</span>
            <Input disabled={!canEdit} value={source} onChange={(e) => setSource(e.target.value)} placeholder="Customer request, Sales call, Support…" />
          </label>
          <label className="form-field">
            <span>Expected impact</span>
            <Select disabled={!canEdit} value={expectedImpact} onChange={(e) => setExpectedImpact(e.target.value as ManagementIdea["expectedImpact"])}>
              <option value="High">High impact</option>
              <option value="Medium">Medium impact</option>
              <option value="Low">Low impact</option>
            </Select>
          </label>
          <label className="form-field">
            <span>Estimated effort</span>
            <Select disabled={!canEdit} value={estimatedEffort} onChange={(e) => setEstimatedEffort(e.target.value as ManagementIdea["estimatedEffort"])}>
              <option value="XS">XS (Hours)</option>
              <option value="S">S (1-2 days)</option>
              <option value="M">M (3-5 days)</option>
              <option value="L">L (1-2 weeks)</option>
              <option value="XL">XL (Multi-sprint)</option>
            </Select>
          </label>
          <label className="form-field form-field-full">
            <span>Impact notes</span>
            <Input disabled={!canEdit} value={impactNotes} onChange={(e) => setImpactNotes(e.target.value)} placeholder="Expected revenue, retention, or operational payoff" />
          </label>
          <label className="form-field">
            <span>Pipeline status</span>
            <Select disabled={!can("manageRoadmap") && !isNew} value={status} onChange={(e) => setStatus(e.target.value)}>
              {cfg.ideaStages.map((st) => <option key={st} value={st}>{st}</option>)}
            </Select>
          </label>
          <label className="form-field">
            <span>Roadmap bucket</span>
            <Select disabled={!can("manageRoadmap") && !isNew} value={roadmapBucket} onChange={(e) => setRoadmapBucket(e.target.value as RoadmapBucket)}>
              {BUCKETS.map((b) => <option key={b} value={b}>{b}</option>)}
            </Select>
          </label>
          <label className="form-field">
            <span>Target period</span>
            <Select disabled={!can("manageRoadmap") && !isNew} value={roadmapPeriod} onChange={(e) => setRoadmapPeriod(e.target.value)}>
              {cfg.roadmapPeriods.map((p) => <option key={p} value={p}>{p}</option>)}
            </Select>
          </label>
          <div className="form-field form-field-full">
            <span>Supporting files or screenshots</span>
            <AttachmentsEditor attachments={attachments} actorId={currentMember.id} readOnly={!canEdit} onChange={setAttachments} />
          </div>
          <div className="modal-actions form-field-full">
            {!isNew && liveIdea && can("manageRoadmap") && (
              <Button type="button" variant="danger" disabled={busy} icon={<Trash2 size={13} />} onClick={() => void runAction("deleteIdea", { id: liveIdea.id }).then(onClose)}>
                Delete idea
              </Button>
            )}
            <span style={{ flex: 1 }} />
            <Button type="button" onClick={onClose}>Close</Button>
            {canEdit && (
              <Button type="submit" variant="primary" disabled={busy || !title.trim()}>
                {busy ? "Saving…" : isNew ? "Submit idea" : "Save idea"}
              </Button>
            )}
          </div>
        </form>
      )}
    </Modal>
  );
}
