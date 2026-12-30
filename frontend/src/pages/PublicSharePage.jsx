import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Download, Eye, File as FileIcon, HardDriveUpload, Lock } from 'lucide-react';
import {
  fetchPublicShare,
  getPublicFileDownloadUrl,
  unlockPublicShare,
} from '../lib/sharesApi.js';
import { isPreviewable, PreviewModal } from '../components/PreviewModal.jsx';

// Format byte size into a human-readable string
function formatBytes(bytes = 0) {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

// Public page (/s/:token) where anyone with a share link can unlock and download files
export function PublicSharePage() {
  const { token } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [password, setPassword] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [previewState, setPreviewState] = useState(null);

  // Load public share metadata or password prompt
  async function loadShare() {
    setLoading(true);
    setError('');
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
    setError('');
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
    setError('');
    try {
      const res = await getPublicFileDownloadUrl(token, file.id, 'preview');
      setPreviewState({ file, url: res.downloadUrl });
      await loadShare();
    } catch (err) {
      setError(err.message);
    }
  }

  // Request a signed download URL and start the file download (mobile-safe)
  async function handleDownload(fileId) {
    setError('');
    try {
      const res = await getPublicFileDownloadUrl(token, fileId);
      window.location.assign(res.downloadUrl);
      await loadShare();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 px-4 py-10">
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900/70 p-8 shadow-2xl space-y-6">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-indigo-600 flex items-center justify-center">
            <HardDriveUpload className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-white">TransferX Shared Files</h1>
            <p className="text-xs text-slate-400">Secure public link</p>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">
            {error}
          </div>
        )}

        {loading ? (
          <div className="text-sm text-slate-400 py-6 text-center">
            Loading shared files...
          </div>
        ) : data?.requiresPassword ? (
          <form onSubmit={handleUnlock} className="space-y-4">
            <div className="flex items-center gap-2 text-sm text-slate-300">
              <Lock className="h-4 w-4 text-amber-400" />
              <span>This link is password-protected ({data.fileCount} file(s))</span>
            </div>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter share password"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={unlocking}
              className="w-full rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-4 py-2.5 text-sm font-medium text-white transition"
            >
              {unlocking ? 'Unlocking...' : 'Unlock Files'}
            </button>
          </form>
        ) : data?.files ? (
          <div className="space-y-3">
            {data.files.map((file) => (
              <div
                key={file.id}
                className="flex items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <FileIcon className="h-5 w-5 text-indigo-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-white truncate">
                      {file.originalName}
                    </div>
                    <div className="text-xs text-slate-400">
                      {formatBytes(file.sizeBytes)}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {isPreviewable(file.mimeType) && (
                    <button
                      onClick={() => handlePreview(file)}
                      className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-medium text-white transition"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Preview
                    </button>
                  )}
                  <button
                    onClick={() => handleDownload(file.id)}
                    className="flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3 py-1.5 text-xs font-medium text-white transition"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </button>
                </div>
              </div>
            ))}

            <div className="text-xs text-slate-500 pt-2">
              Downloads: {data.downloadCount}
              {data.maxDownloads ? ` / ${data.maxDownloads}` : ''}
              {data.expiresAt
                ? ` • Expires ${new Date(data.expiresAt).toLocaleString()}`
                : ''}
            </div>
          </div>
        ) : null}
      </div>

      {previewState && (
        <PreviewModal
          file={previewState.file}
          previewUrl={previewState.url}
          onClose={() => setPreviewState(null)}
          onDownload={() => handleDownload(previewState.file.id)}
        />
      )}
    </div>
  );
}
