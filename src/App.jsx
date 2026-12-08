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
  const saveTimersRef = useRef({});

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

  // Load projects from the Express backend on mount and merge them with this browser's copy.
  // The newer copy of each project wins; projects that exist only here are uploaded.
  useEffect(() => {
    let cancelled = false;
    async function syncFromBackend() {
      try {
        const [health, remote] = await Promise.all([fetchHealth(), fetchProjects()]);
        if (cancelled) return;
        setSyncMode(health.storage || "file");
        const localList = readProjects();
        const remoteById = new Map(remote.map((p) => [p.id, p]));
        const localById = new Map(localList.map((p) => [p.id, p]));
        const time = (p) => new Date(p?.updatedAt || 0).getTime();
        const merged = [...new Set([...remoteById.keys(), ...localById.keys()])]
          .map((id) => (time(localById.get(id)) > time(remoteById.get(id)) ? localById.get(id) : remoteById.get(id) || localById.get(id)))
          .sort((a, b) => time(b) - time(a));
        persistLocal(merged);
        const failures = await Promise.all(localList.map((p) => {
          const server = remoteById.get(p.id);
          if (!server) return createProjectApi(p).then(() => false, () => true);
          if (time(p) > time(server)) return updateProjectApi(p).then(() => false, () => true);
          return false;
        }));
        if (!cancelled && failures.some(Boolean)) {
          setStorageError("Some projects could not be synced to the server. They are still saved in this browser.");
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

  function reportSyncError(error) {
    setStorageError(`Not synced to the server: ${error.message}. Changes are saved in this browser.`);
  }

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
      if (!exists) {
        createProjectApi(project).catch(reportSyncError);
      } else {
        clearTimeout(saveTimersRef.current[project.id]);
        saveTimersRef.current[project.id] = setTimeout(() => {
          delete saveTimersRef.current[project.id];
          updateProjectApi(project).catch(reportSyncError);
        }, 250);
      }
    }
    return true;
  }

  function handleDeleteProject(id) {
    persistLocal(projects.filter((p) => p.id !== id));
    if (syncMode !== "local") {
      clearTimeout(saveTimersRef.current[id]);
      deleteProjectApi(id).catch(reportSyncError);
    }
  }

  function handleDuplicateProject(id) {
    const source = projects.find((p) => p.id === id);
    if (!source) return;
    const copy = {
      ...source,
      id: crypto.randomUUID(),
      recording: null,
      title: `${source.title} (Copy)`,
      updatedAt: new Date().toISOString(),
      scenes: source.scenes.map((s) => ({
        ...s,
        id: crypto.randomUUID(),
        ...(source.recording?.id ? { audioUrl: "", audioStart: null, audioDuration: null } : {}),
        character: { ...s.character },
      })),
    };
    persistLocal([copy, ...projects]);
    if (syncMode !== "local") {
      // The server copies the original's media into the new project; keep its returned URLs.
      createProjectApi(copy)
        .then((saved) => setProjects((current) => writeProjects(current.map((p) => (p.id === saved.id ? saved : p)))))
        .catch(reportSyncError);
    }
  }

  function handleLoadDemo() {
    const demo = createDemoProject();
    persistLocal([demo, ...projects]);
    if (syncMode !== "local") {
      createProjectApi(demo).catch(reportSyncError);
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
        recentOpenings={projects.filter((p) => !p.sourceScript).slice(0, 5).map((p) => p.scenes[0]?.narration).filter(Boolean)}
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
    <div className={`app-shell ${activeProject ? "is-editor" : ""}`}>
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
      {!activeProject && <Footer />}
    </div>
  );
}
