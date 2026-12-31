import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { Download, Eye, File as FileIcon, Lock, Moon, Sun } from "lucide-react";
import {
  fetchPublicShare,
  getPublicFileDownloadUrl,
  unlockPublicShare,
} from "../lib/sharesApi.js";
import { useTheme } from "../context/ThemeContext.jsx";
import { isPreviewable, PreviewModal } from "../components/PreviewModal.jsx";
import { Land, Logo } from "../components/CorbelUI.jsx";

// Format byte size into a human-readable string
function formatBytes(bytes = 0) {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

// Public page (/s/:token) where anyone with a share link can unlock and download files
export function PublicSharePage() {
  const { token } = useParams();
  const { theme, toggleTheme } = useTheme();
  const themeBtnRef = useRef(null);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [password, setPassword] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [previewState, setPreviewState] = useState(null);

  // Load public share metadata or password prompt
  async function loadShare() {
    setLoading(true);
    setError("");
    try {
      const res = await fetchPublicShare(token);
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadShare();
  }, [token]);

  // Verify the password and reload the unlocked file list
  async function handleUnlock(e) {
    e.preventDefault();
    setError("");
    setUnlocking(true);
    try {
      await unlockPublicShare(token, password);
      await loadShare();
    } catch (err) {
      setError(err.message);
    } finally {
      setUnlocking(false);
    }
  }

  // Request a signed inline preview URL and open the preview modal
  async function handlePreview(file) {
    setError("");
    try {
      const res = await getPublicFileDownloadUrl(token, file.id || file._id, "preview");
      setPreviewState({ file, url: res.downloadUrl });
      await loadShare();
    } catch (err) {
      setError(err.message);
    }
  }

  // Request a signed download URL and start the file download (mobile-safe)
  async function handleDownload(fileId) {
    setError("");
    try {
      const res = await getPublicFileDownloadUrl(token, fileId);
      window.location.assign(res.downloadUrl);
      await loadShare();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center px-4 py-10">
      <button
        ref={themeBtnRef}
        type="button"
        onClick={() => toggleTheme(themeBtnRef.current)}
        className="cb-btn cb-btn-sm fixed right-4 top-4"
        aria-label="Toggle theme"
      >
        {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
      </button>

      <Land className="cb-pane w-full max-w-lg space-y-6 p-8">
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-2xl bg-[var(--cb-pill)] text-[var(--cb-on-pill)]">
            <Logo className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight">TransferX Shared File</h1>
            <p className="cb-faint text-xs">Secure public file transfer</p>
          </div>
        </div>

        {error && (
          <div className="rounded-2xl border border-[var(--cb-down)] bg-[var(--cb-down-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--cb-down)]">
            {error}
          </div>
        )}

        {loading ? (
          <p className="cb-faint py-6 text-center text-sm">Loading shared link…</p>
        ) : data?.requiresPassword ? (
          <form onSubmit={handleUnlock} className="space-y-4">
            <div className="cb-well flex items-center gap-2.5 rounded-2xl p-3.5 text-xs font-semibold">
              <Lock size={15} className="text-[var(--cb-warn)]" />
              This link is password protected.
            </div>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter link password"
              className="cb-input"
            />
            <button
              type="submit"
              disabled={unlocking}
              className="cb-btn cb-btn-ink w-full"
            >
              {unlocking ? "Unlocking…" : "Unlock Files"}
            </button>
          </form>
        ) : data?.files ? (
          <div className="space-y-3">
            {data.files.map((file) => {
              const fid = file.id || file._id;
              return (
                <div
                  key={fid}
                  className="cb-well flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--cb-glass-2)]">
                      <FileIcon size={16} />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{file.originalName}</p>
                      <p className="cb-faint text-xs">{formatBytes(file.sizeBytes ?? file.size)}</p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {isPreviewable(file.mimeType) && (
                      <button
                        type="button"
                        onClick={() => handlePreview(file)}
                        className="cb-btn cb-btn-sm"
                      >
                        <Eye size={14} /> Preview
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDownload(fid)}
                      className="cb-btn cb-btn-ink cb-btn-sm"
                    >
                      <Download size={14} /> Download
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </Land>

      {previewState && (
        <PreviewModal
          file={previewState.file}
          previewUrl={previewState.url}
          onClose={() => setPreviewState(null)}
          onDownload={() => handleDownload(previewState.file.id || previewState.file._id)}
        />
      )}
    </div>
  );
}
export default PublicSharePage;
