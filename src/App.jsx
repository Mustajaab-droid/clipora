import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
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
import { clearProjects, readProjects, writeProjects } from "./storage/projects";
import { ChatWidget } from "./components/ChatWidget";
import { AssistantWidget } from "./components/AssistantWidget";
import { Footer } from "./components/Footer";
import { Navbar } from "./components/Navbar";
import { LoginPage } from "./pages/LoginPage";
import { SignupPage } from "./pages/SignupPage";
import { VerifyEmailPage } from "./components/AuthForm";
import { LandingPage } from "./pages/LandingPage";
import { handleLinkClick, listenToLocation, navigate, readLocation, upgradeHashUrl } from "./router";
import { DEFAULT_SITE_URL, pageMeta } from "./seo";
import { setThemeChoice, useTheme } from "./theme";

// Pages other than the home page load their code when first opened, so the home page loads faster.
const named = (load, name) => lazy(() => load().then(module => ({ default: module[name] })));
const AccountPage = named(() => import("./pages/AccountPage"), "AccountPage");
const ContactPage = named(() => import("./pages/ContactPage"), "ContactPage");
const CreateProjectPage = named(() => import("./pages/CreateProjectPage"), "CreateProjectPage");
const EditorPage = named(() => import("./pages/EditorPage"), "EditorPage");
const PrivacyPage = named(() => import("./pages/LegalPages"), "PrivacyPage");
const TermsPage = named(() => import("./pages/LegalPages"), "TermsPage");
const ForgotPasswordPage = named(() => import("./pages/PasswordResetPages"), "ForgotPasswordPage");
const ResetPasswordPage = named(() => import("./pages/PasswordResetPages"), "ResetPasswordPage");
const ProjectsPage = named(() => import("./pages/ProjectsPage"), "ProjectsPage");
const StylesPage = named(() => import("./pages/StylesPage"), "StylesPage");

// Old "#/..." links (bookmarks, emails sent before paths were used) open the matching path.
upgradeHashUrl();

// Only same-site paths are followed after login ("//other.site" would leave Clipora).
const safeNext = next => (next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "");

const SITE_URL = (import.meta.env.VITE_SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, "");

// Structured data for search engines, added on the home page only.
const HOME_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Clipora",
  url: SITE_URL + "/",
  image: SITE_URL + "/og-image.jpg",
  applicationCategory: "MultimediaApplication",
  operatingSystem: "Web browser",
  description: pageMeta("/").description,
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  inLanguage: "en",
  creator: [
    { "@type": "Person", name: "Muhammad Mustajaab Ul Haq" },
    { "@type": "Person", name: "Muhammad Zain Saeed" },
  ],
  sourceOrganization: { "@type": "CollegeOrUniversity", name: "COMSATS University Islamabad" },
};

function setHeadTag(selector, create, attributes) {
  let element = document.head.querySelector(selector);
  if (!attributes) return element?.remove();
  if (!element) {
    element = document.createElement(create);
    document.head.appendChild(element);
  }
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}

// Title, description, canonical address and indexing rule for the page that is open.
function applyPageMeta(path) {
  const meta = pageMeta(path);
  const url = SITE_URL + (path === "/" ? "/" : path);
  document.title = meta.title;
  setHeadTag('meta[name="description"]', "meta", { name: "description", content: meta.description });
  setHeadTag('meta[name="robots"]', "meta", { name: "robots", content: meta.index ? "index, follow" : "noindex" });
  setHeadTag('link[rel="canonical"]', "link", meta.index ? { rel: "canonical", href: url } : null);
  setHeadTag('meta[property="og:url"]', "meta", { property: "og:url", content: meta.index ? url : SITE_URL + "/" });
  setHeadTag('meta[property="og:title"]', "meta", { property: "og:title", content: meta.title });
  setHeadTag('meta[name="twitter:title"]', "meta", { name: "twitter:title", content: meta.title });
  const jsonLd = setHeadTag("script#home-structured-data", "script", path === "/" ? { id: "home-structured-data", type: "application/ld+json" } : null);
  if (jsonLd) jsonLd.textContent = JSON.stringify(HOME_JSON_LD);
}

// "Skip to content": moves keyboard focus past the navigation to the page's main area
// (every page's <main> has id="main-content").
function skipToContent(event) {
  const main = document.getElementById("main-content");
  if (!main) return;
  event.preventDefault();
  main.setAttribute("tabindex", "-1");
  main.focus();
  main.scrollIntoView();
}

const isProtected = path => path === "/projects" || path === "/account" || path === "/create" || path.startsWith("/create/") || path.startsWith("/editor/");
// Login, sign-up, password and email verification pages: no chat bubble there.
const CHAT_FREE_PATHS = ["/login", "/signup", "/forgot-password", "/reset-password", "/verify-email"];
const time = project => new Date(project?.updatedAt || 0).getTime();

export function App() {
  const [{ path, params }, setLocation] = useState(readLocation);
  const { choice: themeChoice, theme } = useTheme();
  const [session, setSession] = useState(readSession);
  const user = session?.user || null;
  const userId = user?.id || "";
  const [projects, setProjects] = useState(() => readProjects(userId));
  const [loaded, setLoaded] = useState(false);
  const [syncMode, setSyncMode] = useState("checking"); // "checking" | "mongodb" | "file" | "local"
  const [storageError, setStorageError] = useState("");
  const [notice, setNotice] = useState(""); // a short success message, e.g. after deleting the account
  const [saveStates, setSaveStates] = useState({}); // projectId -> { state: "saving" | "saved" | "error", error }
  const saversRef = useRef({});
  const projectsRef = useRef(projects);
  projectsRef.current = projects;

  useEffect(() => {
    applyPageMeta(path);
  }, [path]);

  // Page changes: internal links, back/forward and navigate().
  useEffect(() => {
    const stop = listenToLocation(() => {
      setLocation(readLocation());
      setNotice("");
      window.scrollTo({ top: 0, behavior: "instant" });
    });
    document.addEventListener("click", handleLinkClick);
    return () => {
      stop();
      document.removeEventListener("click", handleLinkClick);
    };
  }, []);

  // Any 401 from the API (expired or invalid token) logs out and returns to the login page.
  useEffect(() => {
    setUnauthorizedHandler(message => {
      setSession(null);
      const current = readLocation().path;
      if (current !== "/login" && current !== "/signup") {
        const next = isProtected(current) ? `?next=${encodeURIComponent(current)}` : "";
        navigate(`/login${next}`);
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
      navigate(`/login?next=${encodeURIComponent(query ? path + "?" + query : path)}`, { replace: true });
    } else if ((path === "/login" || path === "/signup") && user) {
      const next = params.get("next");
      navigate(safeNext(next) || "/projects", { replace: true });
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

  function handleLogout(message = "") {
    Object.values(saversRef.current).forEach(saver => clearTimeout(saver.timer));
    saversRef.current = {};
    clearSession();
    // Move to the landing page in the same render, so the protected-route redirect
    // does not send a deliberate logout to the login page.
    setLocation({ path: "/", params: new URLSearchParams() });
    setSession(null);
    setSaveStates({});
    navigate("/");
    setNotice(message);
  }

  // Account settings: a new name keeps the token; a password change returns a fresh token.
  function handleUserChange(fresh) {
    const next = { token: session.token, user: fresh };
    writeSession(next);
    setSession(next);
  }

  function handleAccountDeleted() {
    clearProjects(userId);
    handleLogout("Your account was deleted.");
  }

  const editorId = path.match(/^\/editor\/([^/]+)$/)?.[1];
  const activeProject = editorId && projects.find(p => p.id === editorId);
  const recutId = path.match(/^\/create\/([^/]+)$/)?.[1];
  const recutProject = recutId && projects.find(item => item.id === recutId);
  const isEditor = Boolean(editorId);
  const isAuthPage = path === "/login" || path === "/signup";
  const isChatFree = CHAT_FREE_PATHS.includes(path);

  let content;
  if (isProtected(path) && !user) {
    content = <main id="main-content" className="page-loading" aria-busy="true" />;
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
  } else if (path === "/account") {
    content = <AccountPage key={userId} user={user} onUserChange={handleUserChange} onSessionChange={handleAuthenticated}
      onDeleted={handleAccountDeleted} />;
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
          if (handleSaveProject(project)) navigate(`/editor/${project.id}`);
        }}
      />
    );
  } else if (activeProject) {
    content = (
      <EditorPage
        key={activeProject.id}
        project={activeProject}
        theme={theme}
        onToggleTheme={() => setThemeChoice(theme === "dark" ? "light" : "dark")}
        saveState={saveStates[activeProject.id]?.state || "saved"}
        saveError={saveStates[activeProject.id]?.error || ""}
        onRetrySave={() => retrySave(activeProject.id)}
        onSave={handleSaveProject}
        onSaveNow={saveNow}
      />
    );
  } else if ((editorId || recutId) && !loaded) {
    content = (
      <main id="main-content" className="page-loading" aria-busy="true">
        <p>Loading project…</p>
      </main>
    );
  } else {
    content = (
      <main id="main-content" className="container page-wrap empty-state">
        <h1>{editorId || recutId ? "Project not found" : "Page not found"}</h1>
        <p>{editorId || recutId ? "This project does not exist in your account." : "The page you asked for does not exist."}</p>
        <a href="/projects" className="btn-primary">Back to projects</a>
      </main>
    );
  }

  return (
    <div className={`app-shell ${isEditor && activeProject ? "is-editor" : ""}`}>
      <a href="#main-content" className="skip-link" onClick={skipToContent}>Skip to content</a>
      {!isEditor && (
        <Navbar
          route={path}
          themeChoice={themeChoice}
          onThemeChange={setThemeChoice}
          user={user}
          onLogout={() => handleLogout()}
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
      {notice && !isEditor && (
        <div className="container">
          <div className="notice-banner" role="status">
            <span>{notice}</span>
            <button type="button" aria-label="Dismiss" onClick={() => setNotice("")}>×</button>
          </div>
        </div>
      )}
      <Suspense fallback={<main id="main-content" className="page-loading" aria-busy="true" />}>{content}</Suspense>
      {!isEditor && !isAuthPage && <Footer />}
      <ChatWidget hidden={isEditor || isChatFree} user={user} />
      <AssistantWidget hidden={isEditor || isChatFree} closed={isChatFree} />
    </div>
  );
}
