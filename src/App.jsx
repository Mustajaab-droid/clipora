import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  createProjectApi,
  deleteProjectApi,
  fetchHealth,
  fetchProjects,
  updateProjectApi,
} from "./api/projectsApi";
import { fetchMe } from "./api/authApi";
import { clearSession, OFFLINE_MESSAGE, readSession, setUnauthorizedHandler, writeSession } from "./api/http";
import { createDemoProject } from "./data/showcase";
import { readProjects, readTheme, writeProjects, writeTheme } from "./storage/projects";
import { ChatWidget } from "./components/ChatWidget";
import { Footer } from "./components/Footer";
import { Navbar } from "./components/Navbar";
import { LoginPage } from "./pages/LoginPage";
import { SignupPage } from "./pages/SignupPage";
import { VerifyEmailPage } from "./components/AuthForm";
import { ContactPage } from "./pages/ContactPage";
import { CreateProjectPage } from "./pages/CreateProjectPage";
import { EditorPage } from "./pages/EditorPage";
import { LandingPage } from "./pages/LandingPage";
import { PrivacyPage, TermsPage } from "./pages/LegalPages";
import { ForgotPasswordPage, ResetPasswordPage } from "./pages/PasswordResetPages";
import { ProjectsPage } from "./pages/ProjectsPage";
import { StylesPage } from "./pages/StylesPage";

// Pages that also have a real address without "#" (Google's consent screen links to them).
const PATH_PAGES = new Set(["/privacy", "/terms"]);

// "#/login?next=%2Fprojects" -> { path: "/login", params }. Without a hash, /privacy and /terms are read from the path.
function readHash() {
  const pathname = window.location.pathname.replace(/\/+$/, "");
  const raw = window.location.hash.slice(1) || (PATH_PAGES.has(pathname) ? pathname : "/");
  const [path, query = ""] = raw.split("?");
  return { path: path || "/", params: new URLSearchParams(query) };
}

const isProtected = path => path === "/projects" || path === "/create" || path.startsWith("/create/") || path.startsWith("/editor/");
const time = project => new Date(project?.updatedAt || 0).getTime();

export function App() {
  const [{ path, params }, setLocation] = useState(readHash);
  const [theme, setTheme] = useState(readTheme);
  const [session, setSession] = useState(readSession);
  const user = session?.user || null;
  const userId = user?.id || "";
  const [projects, setProjects] = useState(() => readProjects(userId));
  const [loaded, setLoaded] = useState(false);
  const [syncMode, setSyncMode] = useState("checking"); // "checking" | "mongodb" | "file" | "local"
  const [storageError, setStorageError] = useState("");
  const [saveStates, setSaveStates] = useState({}); // projectId -> { state: "saving" | "saved" | "error", error }
  const saversRef = useRef({});
  const projectsRef = useRef(projects);
  projectsRef.current = projects;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#131416" : "#faf9f6");
    writeTheme(theme);
  }, [theme]);

  useEffect(() => {
    function onHashChange() {
      // Leaving /privacy or /terms through a "#/..." link: drop the old path from the address bar.
      if (window.location.pathname !== "/" && window.location.hash) {
        window.history.replaceState(window.history.state, "", "/" + window.location.hash);
      }
      setLocation(readHash());
      window.scrollTo({ top: 0, behavior: "instant" });
    }
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  // Any 401 from the API (expired or invalid token) logs out and returns to the login page.
  useEffect(() => {
    setUnauthorizedHandler(message => {
      setSession(null);
      const current = readHash().path;
      if (current !== "/login" && current !== "/signup") {
        const next = isProtected(current) ? `?next=${encodeURIComponent(current)}` : "";
        window.location.hash = `/login${next}`;
      }
      if (message) setStorageError(message);
    });
    return () => setUnauthorizedHandler(() => {});
  }, []);

  // Confirm the saved session with the server and refresh the user's name and email.
  useEffect(() => {
    if (!session?.token) return;
    fetchMe()
      .then(({ user: fresh }) => {
        const next = { token: session.token, user: fresh };
        writeSession(next);
        setSession(current => (current?.token === session.token ? next : current));
      })
      .catch(() => {}); // 401 is handled globally; offline keeps the cached session.
  }, [session?.token]);

  // Redirects: protected pages need a login; login and signup are skipped when already logged in.
  useEffect(() => {
    if (isProtected(path) && !user) {
      const query = params.toString();
      window.location.replace(`#/login?next=${encodeURIComponent(query ? path + "?" + query : path)}`);
    } else if ((path === "/login" || path === "/signup") && user) {
      const next = params.get("next");
      window.location.replace("#" + (next && next.startsWith("/") ? next : "/projects"));
    }
  }, [path, params, user]);

  const persistLocal = useCallback((nextList) => {
    setProjects(nextList);
    try {
      writeProjects(userId, nextList);
    } catch {
      setStorageError("Browser storage is full, so offline copies of your projects may be out of date.");
    }
  }, [userId]);

  const updateProjects = useCallback((change) => {
    const next = change(projectsRef.current);
    projectsRef.current = next;
    persistLocal(next);
  }, [persistLocal]);

  // Load this user's projects from the server and merge them with the browser copy.
  // The newer copy of each project wins. Local-only projects are uploaded only when they were
  // created while the server was unreachable (syncPending); others were deleted elsewhere.
  useEffect(() => {
    if (!userId) {
      setProjects([]);
      setLoaded(true);
      return undefined;
    }
    let cancelled = false;
    const localList = readProjects(userId);
    setProjects(localList);
    projectsRef.current = localList;
    setLoaded(false);
    setSyncMode("checking");
    (async () => {
      try {
        const [health, remote] = await Promise.all([fetchHealth(), fetchProjects()]);
        if (cancelled) return;
        setSyncMode(health.storage || "file");
        const remoteById = new Map(remote.map(p => [p.id, p]));
        const merged = [];
        const uploads = [];
        for (const local of localList) {
          const server = remoteById.get(local.id);
          if (!server) {
            if (local.syncPending) {
              merged.push(local);
              uploads.push(createProjectApi(local));
            }
          } else if (time(local) > time(server)) {
            merged.push(local);
            uploads.push(updateProjectApi(local));
          }
        }
        const localIds = new Set(merged.map(p => p.id));
        for (const server of remote) if (!localIds.has(server.id)) merged.push(server);
        merged.sort((a, b) => time(b) - time(a));
        persistLocal(merged);
        projectsRef.current = merged;
        const results = await Promise.allSettled(uploads);
        if (cancelled) return;
        if (results.some(result => result.status === "rejected")) {
          setStorageError("Some projects could not be synced to the server. They are still saved in this browser.");
        } else if (uploads.length) {
          updateProjects(list => list.map(({ syncPending: _pending, ...project }) => project));
        }
      } catch (error) {
        if (cancelled || error.status === 401) return;
        setSyncMode("local");
        setStorageError(error.offline ? OFFLINE_MESSAGE : `Could not load projects: ${error.message}`);
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, persistLocal, updateProjects]);

  // ---- Saving: one debounced, ordered PUT queue per project, with a visible state ----
  const setSaveState = useCallback((id, state, error = "") => {
    setSaveStates(current => ({ ...current, [id]: { state, error } }));
  }, []);

  const saverFor = useCallback(id => {
    saversRef.current[id] ||= { timer: null, chain: Promise.resolve(), latest: null, version: 0, savedVersion: 0 };
    return saversRef.current[id];
  }, []);

  const pushLatest = useCallback(id => {
    const saver = saverFor(id);
    saver.chain = saver.chain.catch(() => {}).then(async () => {
      if (!saver.latest || saver.savedVersion >= saver.version) return;
      const { version, latest } = saver;
      setSaveState(id, "saving");
      try {
        const { syncPending: _pending, ...project } = latest;
        await updateProjectApi(project);
        saver.savedVersion = Math.max(saver.savedVersion, version);
        if (saver.savedVersion >= saver.version) setSaveState(id, "saved");
        if (latest.syncPending) updateProjects(list => list.map(p => (p.id === id ? { ...p, syncPending: false } : p)));
      } catch (error) {
        setSaveState(id, "error", error.message);
        throw error;
      }
    });
    return saver.chain;
  }, [saverFor, setSaveState, updateProjects]);

  const queueSave = useCallback((project, delay = 450) => {
    const saver = saverFor(project.id);
    saver.latest = project;
    saver.version += 1;
    setSaveState(project.id, "saving");
    clearTimeout(saver.timer);
    saver.timer = setTimeout(() => {
      saver.timer = null;
      pushLatest(project.id).catch(() => {});
    }, delay);
  }, [pushLatest, saverFor, setSaveState]);

  // Saves immediately and waits, so server jobs (media, render) see the latest edits.
  const saveNow = useCallback(async project => {
    const saver = saverFor(project.id);
    saver.latest = project;
    saver.version += 1;
    clearTimeout(saver.timer);
    saver.timer = null;
    await pushLatest(project.id);
  }, [pushLatest, saverFor]);

  const retrySave = useCallback(id => {
    pushLatest(id).catch(() => {});
  }, [pushLatest]);

  function handleSaveProject(project) {
    const exists = projectsRef.current.some(p => p.id === project.id);
    const saved = exists ? project : { ...project, syncPending: true };
    updateProjects(list => (exists ? list.map(p => (p.id === project.id ? saved : p)) : [saved, ...list]));
    queueSave(saved, exists ? 450 : 0);
    return true;
  }

  async function handleDeleteProject(id) {
    const removed = projectsRef.current.find(p => p.id === id);
    clearTimeout(saversRef.current[id]?.timer);
    delete saversRef.current[id];
    updateProjects(list => list.filter(p => p.id !== id));
    try {
      await deleteProjectApi(id);
    } catch (error) {
      if (error.status === 404 || !removed) return;
      updateProjects(list => [removed, ...list].sort((a, b) => time(b) - time(a)));
      setStorageError(`Could not delete “${removed.title}”: ${error.message}`);
    }
  }

  async function handleDuplicateProject(id) {
    const source = projectsRef.current.find(p => p.id === id);
    if (!source) return;
    const copy = {
      ...source,
      id: crypto.randomUUID(),
      recording: null,
      status: "draft",
      renderedAt: "",
      title: `${source.title} (copy)`.slice(0, 80),
      updatedAt: new Date().toISOString(),
      scenes: source.scenes.map(s => ({
        ...s,
        id: crypto.randomUUID(),
        ...(source.recording?.id ? { audioUrl: "", audioStart: null, audioDuration: null } : {}),
        character: { ...s.character },
      })),
    };
    updateProjects(list => [{ ...copy, syncPending: true }, ...list]);
    try {
      // The server copies the original's media into the new project; keep its returned URLs.
      const saved = await createProjectApi(copy);
      updateProjects(list => list.map(p => (p.id === saved.id ? saved : p)));
    } catch (error) {
      setStorageError(`The copy is saved in this browser only: ${error.message}`);
    }
  }

  function handleLoadDemo() {
    handleSaveProject(createDemoProject());
  }

  function handleAuthenticated(next) {
    writeSession(next);
    setStorageError("");
    setSession(next);
  }

  function handleLogout() {
    Object.values(saversRef.current).forEach(saver => clearTimeout(saver.timer));
    saversRef.current = {};
    clearSession();
    // Move to the landing page in the same render, so the protected-route redirect
    // does not send a deliberate logout to the login page.
    setLocation({ path: "/", params: new URLSearchParams() });
    setSession(null);
    setSaveStates({});
    window.location.hash = "/";
  }

  const editorId = path.match(/^\/editor\/([^/]+)$/)?.[1];
  const activeProject = editorId && projects.find(p => p.id === editorId);
  const recutId = path.match(/^\/create\/([^/]+)$/)?.[1];
  const recutProject = recutId && projects.find(item => item.id === recutId);
  const isEditor = Boolean(editorId);
  const isAuthPage = path === "/login" || path === "/signup";

  let content;
  if (isProtected(path) && !user) {
    content = <main className="page-loading" aria-busy="true" />;
  } else if (path === "/") {
    content = <LandingPage loggedIn={Boolean(user)} />;
  } else if (path === "/styles") {
    content = <StylesPage />;
  } else if (path === "/verify-email") {
    content = <VerifyEmailPage key={params.get("token")} token={params.get("token")} />;
  } else if (path === "/privacy") {
    content = <PrivacyPage />;
  } else if (path === "/terms") {
    content = <TermsPage />;
  } else if (path === "/contact") {
    content = <ContactPage key={userId} user={user} />;
  } else if (path === "/forgot-password") {
    content = <ForgotPasswordPage />;
  } else if (path === "/reset-password") {
    content = <ResetPasswordPage key={params.get("token")} token={params.get("token")} />;
  } else if (isAuthPage) {
    const Page = path === "/signup" ? SignupPage : LoginPage;
    content = <Page next={params.get("next") || ""} onAuthenticated={handleAuthenticated} />;
  } else if (path === "/projects") {
    content = (
      <ProjectsPage
        projects={projects}
        loaded={loaded}
        syncMode={syncMode}
        onDelete={handleDeleteProject}
        onDuplicate={handleDuplicateProject}
        onLoadDemo={handleLoadDemo}
      />
    );
  } else if (path === "/create" || recutProject) {
    content = (
      <CreateProjectPage
        key={`${path}:${params.get("style") || ""}`}
        seed={recutProject || undefined}
        initialStyle={params.get("style")}
        recentOpenings={projects.slice(0, 5).map(p => p.scenes[0]?.narration).filter(Boolean)}
        onCreate={project => {
          if (handleSaveProject(project)) window.location.hash = `/editor/${project.id}`;
        }}
      />
    );
  } else if (activeProject) {
    content = (
      <EditorPage
        key={activeProject.id}
        project={activeProject}
        theme={theme}
        onToggleTheme={() => setTheme(t => (t === "dark" ? "light" : "dark"))}
        saveState={saveStates[activeProject.id]?.state || "saved"}
        saveError={saveStates[activeProject.id]?.error || ""}
        onRetrySave={() => retrySave(activeProject.id)}
        onSave={handleSaveProject}
        onSaveNow={saveNow}
      />
    );
  } else if ((editorId || recutId) && !loaded) {
    content = (
      <main className="page-loading" aria-busy="true">
        <p>Loading project…</p>
      </main>
    );
  } else {
    content = (
      <main className="container page-wrap empty-state">
        <h1>{editorId || recutId ? "Project not found" : "Page not found"}</h1>
        <p>{editorId || recutId ? "This project does not exist in your account." : "The page you asked for does not exist."}</p>
        <a href="#/projects" className="btn-primary">Back to projects</a>
      </main>
    );
  }

  return (
    <div className={`app-shell ${isEditor && activeProject ? "is-editor" : ""}`}>
      {!isEditor && (
        <Navbar
          route={path}
          theme={theme}
          user={user}
          onLogout={handleLogout}
          onToggleTheme={() => setTheme(t => (t === "dark" ? "light" : "dark"))}
        />
      )}
      {storageError && !isEditor && (
        <div className="container">
          <div className="storage-alert" role="alert">
            <span>{storageError}</span>
            <button type="button" aria-label="Dismiss" onClick={() => setStorageError("")}>×</button>
          </div>
        </div>
      )}
      {content}
      {!isEditor && !isAuthPage && <Footer />}
      <ChatWidget hidden={isEditor} user={user} />
    </div>
  );
}
