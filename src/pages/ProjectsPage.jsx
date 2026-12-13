import React, { useMemo, useState } from "react";
import { getTotalDuration } from "../data/schema";
import { getStyleLabel } from "../data/styles";
import { formatClock } from "../data/format";
import { IconArrowRight, IconCopy, IconPlus, IconSearch, IconSparkles, IconTrash } from "../components/Icons";
import { StagePreview } from "../components/StagePreview";

// Draft → Media ready → Rendered
export function projectStatus(project) {
  if (project.status === "completed" || project.renderedAt) return { id: "rendered", label: "Rendered" };
  const scenes = project.scenes || [];
  const voiced = scene => Boolean(scene.audioUrl);
  if (scenes.length && scenes.every(scene => scene.imageUrl && voiced(scene))) return { id: "ready", label: "Media ready" };
  return { id: "draft", label: "Draft" };
}

function relativeTime(value) {
  const then = new Date(value || 0).getTime();
  if (!then) return "";
  const minutes = Math.round((Date.now() - then) / 60000);
  if (minutes < 1) return "Edited just now";
  if (minutes < 60) return `Edited ${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Edited ${hours} h ago`;
  return "Edited " + new Date(then).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function Thumbnail({ project }) {
  const [failed, setFailed] = useState(false);
  const portrait = project.aspectRatio !== "16:9";
  const cover = project.scenes?.find(scene => scene.imageUrl);
  const first = project.scenes?.[0];
  return (
    <div className={`project-thumb ${portrait ? "is-portrait" : "is-landscape"}`}>
      {cover && !failed ? (
        <img src={cover.imageUrl} alt="" loading="lazy" onError={() => setFailed(true)} />
      ) : first ? (
        <StagePreview scene={first} playing={false} compact aspectRatio={project.aspectRatio || "9:16"} showMoment={false} />
      ) : (
        <span className="project-thumb-empty">No scenes</span>
      )}
    </div>
  );
}

export function ProjectsPage({ projects, loaded = true, syncMode = "local", onDelete, onDuplicate, onLoadDemo }) {
  const [query, setQuery] = useState("");
  const [confirmId, setConfirmId] = useState("");
  const filtered = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return projects;
    return projects.filter(project => {
      const text = `${project.title} ${project.topic} ${getStyleLabel(project.style)}`.toLowerCase();
      return words.every(word => text.includes(word));
    });
  }, [projects, query]);

  const counts = projects.reduce((acc, project) => {
    acc[projectStatus(project).id] += 1;
    return acc;
  }, { draft: 0, ready: 0, rendered: 0 });
  const syncLabel = syncMode === "mongodb" ? "Saved to MongoDB" : syncMode === "file" ? "Saved on the server" : syncMode === "checking" ? "Syncing…" : "Offline copy in this browser";

  return (
    <main className="container page-wrap">
      <div className="page-header">
        <div>
          <span className="eyebrow">Projects</span>
          <h1 className="page-title">Your videos</h1>
          <p className="page-subtitle">
            {projects.length} {projects.length === 1 ? "project" : "projects"} · {counts.rendered} rendered · {counts.ready} ready to export · {syncLabel}
          </p>
        </div>
        <div className="header-btn-group">
          <a href="#/create" className="btn-primary">
            <IconPlus size={15} />
            <span>New video</span>
          </a>
        </div>
      </div>

      {projects.length > 0 && (
        <div className="projects-toolbar">
          <label className="search-field">
            <IconSearch size={15} />
            <span className="visually-hidden">Search projects</span>
            <input type="search" value={query} placeholder="Search by title or topic" onChange={event => setQuery(event.target.value)} />
          </label>
          <span className="field-hint">{filtered.length === projects.length ? "" : `${filtered.length} of ${projects.length} shown`}</span>
        </div>
      )}

      {!loaded && projects.length === 0 ? (
        <div className="projects-grid" aria-busy="true">
          {[0, 1, 2].map(index => <div key={index} className="project-card is-skeleton" />)}
        </div>
      ) : projects.length === 0 ? (
        <div className="empty-state">
          <h2>No videos yet</h2>
          <p>Write a script from a topic, or open the sample Mars story to explore the editor.</p>
          <div className="header-btn-group">
            <button type="button" className="btn-secondary" onClick={onLoadDemo}>
              <IconSparkles size={15} />
              <span>Open sample story</span>
            </button>
            <a href="#/create" className="btn-primary">Create your first video</a>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty-state">
          <h2>No matches</h2>
          <p>Nothing matches “{query.trim()}”.</p>
          <button type="button" className="btn-secondary" onClick={() => setQuery("")}>Clear search</button>
        </div>
      ) : (
        <div className="projects-grid">
          {filtered.map((project) => {
            const status = projectStatus(project);
            const confirming = confirmId === project.id;
            return (
              <article key={project.id} className={`project-card ${confirming ? "is-confirming" : ""}`}>
                <a href={`#/editor/${project.id}`} className="project-thumb-link" aria-label={`Open ${project.title}`}>
                  <Thumbnail project={project} />
                  <span className="project-duration-pill">{formatClock(getTotalDuration(project.scenes))}</span>
                </a>

                <div className="project-card-body">
                  <div className="project-meta-row">
                    <span className={`status-chip is-${status.id}`}>{status.label}</span>
                    <span className="project-scene-count">
                      {project.aspectRatio || "9:16"} · {project.scenes.length} {project.scenes.length === 1 ? "scene" : "scenes"}
                    </span>
                  </div>

                  <a href={`#/editor/${project.id}`} className="project-title-link">
                    <h2>{project.title}</h2>
                  </a>
                  <p className="project-topic">{project.topic}</p>

                  {confirming ? (
                    <div className="delete-confirm" role="alert">
                      <span>Delete this video and its media?</span>
                      <div className="delete-confirm-actions">
                        <button type="button" className="btn-secondary btn-xs" onClick={() => setConfirmId("")}>Cancel</button>
                        <button type="button" className="btn-danger btn-xs" onClick={() => { setConfirmId(""); onDelete(project.id); }}>Delete</button>
                      </div>
                    </div>
                  ) : (
                    <div className="project-card-actions">
                      <span className="project-updated">{getStyleLabel(project.style)} · {relativeTime(project.updatedAt)}</span>
                      <div className="project-icon-actions">
                        <button type="button" className="icon-action-btn" onClick={() => onDuplicate(project.id)}
                          title="Duplicate" aria-label={`Duplicate ${project.title}`}>
                          <IconCopy />
                        </button>
                        <button type="button" className="icon-action-btn is-danger" onClick={() => setConfirmId(project.id)}
                          title="Delete" aria-label={`Delete ${project.title}`}>
                          <IconTrash />
                        </button>
                        <a href={`#/editor/${project.id}`} className="icon-action-btn" title="Open editor" aria-label={`Open ${project.title} in the editor`}>
                          <IconArrowRight size={14} />
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
