// Small in-process job runner for long FFmpeg, Whisper and AI work.
// A request starts the job and returns immediately; the client polls the status route.
const jobs = new Map();
const KEEP_FINISHED_MS = 60 * 60 * 1000;

function pruneFinished() {
  const now = Date.now();
  for (const [key, job] of jobs) {
    if (job.status !== "running" && now - job.finishedAt > KEEP_FINISHED_MS) jobs.delete(key);
  }
}

export function getJob(key) {
  return jobs.get(key) || null;
}

export function isRunning(key) {
  return jobs.get(key)?.status === "running";
}

// Public view of a job for status routes.
export function jobState(job) {
  if (!job) return { status: "idle" };
  return { status: job.status, progress: job.progress, error: job.error, ...(job.result || {}) };
}

// Starts `work(setProgress)` unless a job with the same key is already running.
// Returns false when a job is already running.
export function startJob(key, work) {
  pruneFinished();
  if (isRunning(key)) return false;
  const job = { status: "running", startedAt: Date.now(), finishedAt: 0, progress: null, result: null, error: "" };
  jobs.set(key, job);
  const setProgress = progress => { job.progress = progress; };
  Promise.resolve()
    .then(() => work(setProgress))
    .then(result => Object.assign(job, { status: "completed", result, finishedAt: Date.now() }))
    .catch(error => {
      console.error(`[job ${key}]`, error);
      Object.assign(job, { status: "failed", error: error.message || "Job failed", finishedAt: Date.now() });
    });
  return true;
}
