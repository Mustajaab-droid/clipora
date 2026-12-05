import React from "react";
import { getTotalDuration } from "../data/schema";
import { getStyleLabel } from "../data/styles";
import { IconArrowRight, IconCopy, IconPlus, IconSparkles, IconTrash } from "../components/Icons";
import { StagePreview } from "../components/StagePreview";

export function ProjectsPage({ projects, syncMode = "local", onDelete, onDuplicate, onLoadDemo }) {
  const totalScenes = projects.reduce((sum, p) => sum + (p.scenes?.length || 0), 0);
  const syncLabel =
    syncMode === "mongodb"
      ? "Synced with MongoDB"
      : syncMode === "file"
      ? "Synced with Express API"
      : "Saved in this browser";

  return (
    <main className="container page-wrap">
      <div className="page-header">
        <div>
          <span className="eyebrow">PROJECTS DASHBOARD</span>
          <h1 className="page-title">Your story projects</h1>
          <p className="page-subtitle">
            {projects.length} {projects.length === 1 ? "project" : "projects"} · {totalScenes} total{" "}
            {totalScenes === 1 ? "scene" : "scenes"} · {syncLabel}.
          </p>
        </div>

        <div className="header-btn-group">
          <button type="button" className="btn-secondary" onClick={onLoadDemo}>
            <IconSparkles size={15} />
            <span>Load demo story</span>
          </button>
          <a href="#/create" className="btn-primary">
            <IconPlus size={15} />
            <span>New project</span>
          </a>
        </div>
      </div>

      {projects.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">▶</div>
          <h2>No projects yet</h2>
          <p>Create a new Stickman Story from a topic, or load our sample Mars story to explore the editor.</p>
          <div className="header-btn-group">
            <button type="button" className="btn-secondary" onClick={onLoadDemo}>
              Load demo story
            </button>
            <a href="#/create" className="btn-primary">
              Create your first project
            </a>
          </div>
        </div>
      ) : (
        <div className="projects-grid">
          {projects.map((project) => {
            const firstScene = project.scenes?.[0];
            const duration = getTotalDuration(project.scenes);
            return (
              <article key={project.id} className="project-card">
                <a href={`#/editor/${project.id}`} className="project-thumb-link">
                  {firstScene ? (
                    <StagePreview scene={firstScene} playing={false} compact />
                  ) : (
                    <div className="project-thumb-empty">No scenes</div>
                  )}
                  <span className="project-duration-pill">{duration}s</span>
                </a>

                <div className="project-card-body">
                  <div className="project-meta-row">
                    <span className="pill-badge pill-primary">{getStyleLabel(project.style)}</span>
                    <span className="project-scene-count">
                      {project.scenes.length} {project.scenes.length === 1 ? "scene" : "scenes"}
                    </span>
                  </div>

                  <a href={`#/editor/${project.id}`} className="project-title-link">
                    <h2>{project.title}</h2>
                  </a>
                  <p className="project-topic">{project.topic}</p>

                  <div className="project-card-actions">
                    <a href={`#/editor/${project.id}`} className="btn-secondary btn-sm">
                      <span>Open editor</span>
                      <IconArrowRight size={13} />
                    </a>

                    <div className="project-icon-actions">
                      <button
                        type="button"
                        className="icon-action-btn"
                        onClick={() => onDuplicate(project.id)}
                        title="Duplicate project"
                        aria-label={`Duplicate ${project.title}`}
                      >
                        <IconCopy />
                      </button>
                      <button
                        type="button"
                        className="icon-action-btn is-danger"
                        onClick={() => onDelete(project.id)}
                        title="Delete project"
                        aria-label={`Delete ${project.title}`}
                      >
                        <IconTrash />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
