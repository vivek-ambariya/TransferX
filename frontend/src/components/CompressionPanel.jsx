import { useEffect, useState } from "react";
import { RefreshCw, Sliders } from "lucide-react";
import { fetchJobs } from "../lib/jobsApi.js";
import { getSocket } from "../lib/socket.js";

// Format bytes into a readable size string
function formatBytes(bytes = 0) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

// Display background compression jobs with progress and original vs compressed size comparison
export function CompressionPanel({ onJobsCompleted }) {
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);

  // Fetch recent compression jobs from the backend
  async function loadJobs() {
    try {
      const data = await fetchJobs();
      setJobs(data.jobs || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadJobs();

    const socket = getSocket();
    if (!socket) return undefined;

    function handleJobUpdate(updated) {
      setJobs((prev) =>
        prev.map((j) =>
          j.id === updated.id
            ? {
                ...j,
                status: updated.status,
                progress: updated.progress,
                result: updated.result,
                errorMessage: updated.errorMessage,
              }
            : j
        )
      );
      if (updated.status === "completed" && onJobsCompleted) {
        onJobsCompleted();
      }
    }

    socket.on("job:update", handleJobUpdate);
    return () => {
      socket.off("job:update", handleJobUpdate);
    };
  }, []);

  // Poll every 2 seconds while any job is still queued or processing
  useEffect(() => {
    const hasActive = jobs.some(
      (j) => j.status === "queued" || j.status === "processing"
    );
    if (!hasActive) return undefined;

    const timer = setInterval(async () => {
      await loadJobs();
      if (onJobsCompleted) onJobsCompleted();
    }, 2000);
    return () => clearInterval(timer);
  }, [jobs]);

  return (
    <div className="cb-pane overflow-hidden p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold">Background Compression Queue</h2>
          <p className="cb-faint text-xs">
            Sharp (Images &amp; HEIC), FFmpeg (Videos), and PDF Optimizer jobs.
          </p>
        </div>
        <button type="button" onClick={loadJobs} className="cb-btn cb-btn-sm">
          <RefreshCw size={14} />
          Refresh
        </button>
      </div>

      {loading ? (
        <div className="py-10 text-center text-sm cb-faint">Loading compression jobs…</div>
      ) : jobs.length === 0 ? (
        <div className="cb-well rounded-2xl py-10 text-center text-sm cb-muted">
          No compression jobs yet. Click <strong>Compress</strong> on any image, video, or PDF in Files.
        </div>
      ) : (
        <div className="divide-y divide-[var(--cb-line)]">
          {jobs.map((job) => {
            const origSize =
              job.result?.originalSizeBytes ?? job.originalSize ?? 0;
            const compSize =
              job.result?.compressedSizeBytes ?? job.compressedSize ?? 0;
            const savedPct =
              job.result?.savedPercent ??
              (origSize > 0 && compSize > 0
                ? Math.max(0, Math.round(((origSize - compSize) / origSize) * 100))
                : null);

            const isCompleted = job.status === "completed";
            const isActive =
              (job.status === "queued" || job.status === "processing") &&
              (job.progress ?? 0) < 100;
            const progressPct = Math.min(100, Math.max(0, job.progress ?? 0));

            const badgeClass = isCompleted
              ? "cb-badge-up"
              : job.status === "failed"
              ? "cb-badge-down"
              : "cb-badge-warn";

            return (
              <div key={job.id || job._id} className="py-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="cb-well grid h-9 w-9 shrink-0 place-items-center rounded-xl">
                      <Sliders size={15} />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">
                        {job.sourceFile?.originalName || job.type || "Compression job"}
                      </p>
                      <p className="cb-faint text-xs capitalize">
                        {job.type} · {job.settings?.preset || "balanced"}
                        {origSize > 0 && ` · ${formatBytes(origSize)}`}
                        {compSize > 0 && ` → ${formatBytes(compSize)}`}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isCompleted && savedPct !== null && (
                      <span className="cb-badge cb-badge-up">
                        {savedPct}% reduced
                      </span>
                    )}
                    <span className={`cb-badge capitalize ${badgeClass}`}>
                      {isCompleted
                        ? "Completed"
                        : job.status === "processing"
                        ? `Compressing ${progressPct}%`
                        : job.status}
                    </span>
                  </div>
                </div>

                {isActive && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-semibold cb-faint">
                      <span>
                        {job.status === "queued" ? "Queued…" : "Compressing…"}
                      </span>
                      <span>{progressPct}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--cb-well)]">
                      <div
                        className="h-full rounded-full bg-[var(--cb-primary)] transition-all duration-300"
                        style={{ width: `${Math.max(4, progressPct)}%` }}
                      />
                    </div>
                  </div>
                )}

                {job.errorMessage && (
                  <p className="text-xs font-semibold text-[var(--cb-down)]">
                    {job.errorMessage}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
export default CompressionPanel;
