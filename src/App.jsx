import React, { useEffect, useRef, useState } from "react";
import {
  createProjectApi,
  deleteProjectApi,
  fetchHealth,
  fetchProjects,
  updateProjectApi,
} from "./api/projectsApi";
import { createDemoProject } from "./data/showcase";
import { readProjects, readTheme, writeProjects, writeTheme } from "./storage/projects";
import { Footer } from "./components/Footer";
import { Navbar } from "./components/Navbar";
import { CreateProjectPage } from "./pages/CreateProjectPage";
import { EditorPage } from "./pages/EditorPage";
import { LandingPage } from "./pages/LandingPage";
import { ProjectsPage } from "./pages/ProjectsPage";
import { StylesPage } from "./pages/StylesPage";

function getHashRoute() {
  return window.location.hash.slice(1) || "/";
}

export function App() {
  const [route, setRoute] = useState(getHashRoute);
  const [theme, setTheme] = useState(readTheme);
  const [projects, setProjects] = useState(readProjects);
  const [syncMode, setSyncMode] = useState("local"); // "mongodb" | "file" | "local"
  const [storageError, setStorageError] = useState("");
  const saveTimerRef = useRef(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", theme === "dark" ? "#111317" : "#ffffff");
    }
    writeTheme(theme);
  }, [theme]);

  useEffect(() => {
    function onHashChange() {
      setRoute(getHashRoute());
      window.scrollTo({ top: 0, behavior: "instant" });
    }
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  // Load projects from Express backend on mount (fallback to localStorage if offline)
  useEffect(() => {
    let cancelled = false;
    async function syncFromBackend() {
      try {
        const [health, remote] = await Promise.all([fetchHealth(), fetchProjects()]);
        if (cancelled) return;
        setSyncMode(health.storage || "file");
        if (remote.length > 0) {
          setProjects(writeProjects(remote));
        } else {
          const localList = readProjects();
          if (localList.length > 0) {
            await Promise.all(localList.map((p) => createProjectApi(p).catch(() => null)));
          }
        }
      } catch {
        if (!cancelled) setSyncMode("local");
      }
    }
    syncFromBackend();
    return () => {
      cancelled = true;
    };
  }, []);

  function persistLocal(nextList) {
    try {
      setProjects(writeProjects(nextList));
      setStorageError("");
      return true;
    } catch {
      setStorageError("Browser storage is full or unavailable. Changes may not persist.");
      return false;
    }
  }

  function handleSaveProject(project) {
    const exists = projects.some((p) => p.id === project.id);
    const next = exists
      ? projects.map((p) => (p.id === project.id ? project : p))
      : [project, ...projects];

    const ok = persistLocal(next);
    if (!ok) return false;

    if (syncMode !== "local") {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        const fn = exists ? updateProjectApi : createProjectApi;
        fn(project).catch(() => {});
      }, 250);
    }
    return true;
  }

  function handleDeleteProject(id) {
    persistLocal(projects.filter((p) => p.id !== id));
    if (syncMode !== "local") {
      deleteProjectApi(id).catch(() => {});
    }
  }

  function handleDuplicateProject(id) {
    const source = projects.find((p) => p.id === id);
    if (!source) return;
    const copy = {
      ...source,
      id: crypto.randomUUID(),
      title: `${source.title} (Copy)`,
      updatedAt: new Date().toISOString(),
      scenes: source.scenes.map((s) => ({
        ...s,
        id: crypto.randomUUID(),
        character: { ...s.character },
      })),
    };
    persistLocal([copy, ...projects]);
    if (syncMode !== "local") {
      createProjectApi(copy).catch(() => {});
    }
  }

  function handleLoadDemo() {
    const demo = createDemoProject();
    persistLocal([demo, ...projects]);
    if (syncMode !== "local") {
      createProjectApi(demo).catch(() => {});
    }
  }

  const editorMatch = route.match(/^\/editor\/([^/]+)$/);
  const activeProject = editorMatch && projects.find((p) => p.id === editorMatch[1]);

  let content;
  if (route === "/") {
    content = <LandingPage />;
  } else if (route === "/styles") {
    content = <StylesPage />;
  } else if (route === "/projects") {
    content = (
      <ProjectsPage
        projects={projects}
        syncMode={syncMode}
        onDelete={handleDeleteProject}
        onDuplicate={handleDuplicateProject}
        onLoadDemo={handleLoadDemo}
      />
    );
  } else if (route === "/create") {
    content = (
      <CreateProjectPage
        onCreate={(project) => {
          if (handleSaveProject(project)) {
            window.location.hash = `/editor/${project.id}`;
          }
        }}
      />
    );
  } else if (activeProject) {
    content = (
      <EditorPage
        key={activeProject.id}
        project={activeProject}
        onSave={handleSaveProject}
      />
    );
  } else {
    content = (
      <main className="container page-wrap empty-state">
        <h1>{editorMatch ? "Project not found" : "Page not found"}</h1>
        <p>The requested project or page does not exist in this browser.</p>
        <a href="#/projects" className="btn-primary">
          Back to projects
        </a>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <Navbar
        route={route}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
      />
      {storageError && (
        <div className="container">
          <div className="storage-alert" role="alert">
            {storageError}
          </div>
        </div>
      )}
      {content}
      <Footer />
    </div>
  );
}
