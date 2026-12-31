import { useEffect, useState } from 'react';
import { RefreshCw, Sliders } from 'lucide-react';
import { fetchJobs } from '../lib/jobsApi.js';
import { getSocket } from '../lib/socket.js';

// Format bytes into a readable size string
function formatBytes(bytes = 0) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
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

    // Listen for real-time job progress and completion events over Socket.IO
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
      if (updated.status === 'completed' && onJobsCompleted) {
        onJobsCompleted();
      }
    }

    socket.on('job:update', handleJobUpdate);
    return () => {
      socket.off('job:update', handleJobUpdate);
    };
  }, []);

  // Poll every 2 seconds while any job is still queued or processing
  useEffect(() => {
    const hasActive = jobs.some(
      (j) => j.status === 'queued' || j.status === 'processing'
    );
    if (!hasActive) return undefined;

    const timer = setInterval(async () => {
      await loadJobs();
      if (onJobsCompleted) onJobsCompleted();
    }, 2000);
    return () => clearInterval(timer);
  }, [jobs]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-white">Media Compression</h1>
          <p className="text-sm text-slate-400 mt-1">
            Background Sharp &amp; FFmpeg jobs with original vs. compressed size savings.
          </p>
        </div>
        <button
          onClick={loadJobs}
          className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 transition"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/60 overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-400">
            Loading compression jobs...
          </div>
        ) : jobs.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            No compression jobs yet. Click the Compress icon on any image in Files &amp;
            Uploads to start.
          </div>
        ) : (
          <div className="divide-y divide-slate-800">
            {jobs.map((job) => (
              <div key={job.id} className="px-4 py-3.5 space-y-2">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Sliders className="h-4 w-4 text-indigo-400 shrink-0" />
                    <span className="text-sm font-medium text-white truncate">
                      {job.filename}
                    </span>
                    <span
                      className={`text-[10px] rounded-full px-2 py-0.5 capitalize ${
                        job.status === 'completed'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : job.status === 'failed'
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-indigo-500/20 text-indigo-300'
                      }`}
                    >
                      {job.status}
                    </span>
                  </div>

                  {job.status === 'completed' && job.result?.compressedSizeBytes ? (
                    <div className="text-xs text-emerald-300 shrink-0">
                      {formatBytes(job.result.originalSizeBytes)} →{' '}
                      {formatBytes(job.result.compressedSizeBytes)} (
                      {job.result.savedPercent}% saved)
                    </div>
                  ) : (
                    <div className="text-xs text-slate-400 shrink-0">
                      {job.progress}%
                    </div>
                  )}
                </div>

                {job.status === 'failed' && job.errorMessage && (
                  <p className="text-xs text-rose-400">{job.errorMessage}</p>
                )}

                {(job.status === 'queued' || job.status === 'processing') && (
                  <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-indigo-500 transition-all"
                      style={{ width: `${job.progress}%` }}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
