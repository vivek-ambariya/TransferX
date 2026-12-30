import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  History,
  Link2,
  Lock,
  Power,
  Trash2,
} from 'lucide-react';
import {
  deleteShareLink,
  fetchShareLinks,
  fetchShareLogs,
  toggleShareLink,
} from '../lib/sharesApi.js';

// Manage all public share links created by the user and inspect download logs
export function ShareLinksPanel({ onLinksChange }) {
  const [links, setLinks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState(null);
  const [selectedLogs, setSelectedLogs] = useState(null);

  // Load the user's share links from the backend
  async function loadLinks() {
    setLoading(true);
    try {
      const data = await fetchShareLinks();
      setLinks(data.shareLinks || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadLinks();
  }, []);

  // Copy a share link URL to the clipboard
  async function handleCopy(link) {
    const url = `${window.location.origin}/s/${link.token}`;
    await navigator.clipboard.writeText(url);
    setCopiedId(link.id);
    setTimeout(() => setCopiedId(null), 2000);
  }

  // Toggle a share link active/disabled
  async function handleToggle(link) {
    const data = await toggleShareLink(link.id);
    setLinks((prev) =>
      prev.map((l) => (l.id === link.id ? { ...l, isActive: data.shareLink.isActive } : l))
    );
    if (onLinksChange) onLinksChange();
  }

  // Revoke and delete a share link
  async function handleDelete(linkId) {
    await deleteShareLink(linkId);
    setLinks((prev) => prev.filter((l) => l.id !== linkId));
    if (selectedLogs?.shareId === linkId) setSelectedLogs(null);
    if (onLinksChange) onLinksChange();
  }

  // Load download history for a specific share link
  async function handleViewLogs(link) {
    const data = await fetchShareLogs(link.id);
    setSelectedLogs({
      shareId: link.id,
      token: link.token,
      logs: data.logs || [],
    });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-white">Share Links</h1>
        <p className="text-sm text-slate-400 mt-1">
          Manage public links, passwords, download limits, and activity logs.
        </p>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/60 overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-400">Loading share links...</div>
        ) : links.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            No share links yet. Click the Share icon on any file in Files & Uploads to
            create one.
          </div>
        ) : (
          <div className="divide-y divide-slate-800">
            {links.map((link) => {
              const expired = link.expiresAt && new Date(link.expiresAt) <= new Date();
              const fileNames = (link.files || []).map((f) => f.originalName).join(', ');
              return (
                <div
                  key={link.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-4 py-3.5"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <Link2 className="h-4 w-4 text-indigo-400 shrink-0" />
                      <span className="text-sm font-medium text-white truncate">
                        {fileNames || 'Shared file'}
                      </span>
                      {link.hasPassword && (
                        <Lock className="h-3.5 w-3.5 text-amber-400 shrink-0" title="Password protected" />
                      )}
                      <span
                        className={`text-[10px] rounded-full px-2 py-0.5 ${
                          !link.isActive
                            ? 'bg-slate-800 text-slate-400'
                            : expired
                              ? 'bg-rose-500/20 text-rose-300'
                              : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        {!link.isActive ? 'Disabled' : expired ? 'Expired' : 'Active'}
                      </span>
                    </div>

                    <div className="text-xs text-slate-400">
                      /s/{link.token} • Downloads: {link.downloadCount}
                      {link.maxDownloads ? ` / ${link.maxDownloads}` : ''}
                      {link.expiresAt
                        ? ` • Expires ${new Date(link.expiresAt).toLocaleString()}`
                        : ''}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => handleCopy(link)}
                      className="p-2 rounded-lg text-slate-400 hover:text-indigo-400 hover:bg-slate-800 transition"
                      title="Copy link"
                    >
                      {copiedId === link.id ? (
                        <Check className="h-4 w-4 text-emerald-400" />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                    </button>
                    <button
                      onClick={() => handleViewLogs(link)}
                      className="p-2 rounded-lg text-slate-400 hover:text-sky-400 hover:bg-slate-800 transition"
                      title="Download history"
                    >
                      <History className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => handleToggle(link)}
                      className="p-2 rounded-lg text-slate-400 hover:text-amber-300 hover:bg-slate-800 transition"
                      title={link.isActive ? 'Disable link' : 'Enable link'}
                    >
                      <Power className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(link.id)}
                      className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition"
                      title="Revoke & delete"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {selectedLogs && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-white">
              Download History (/s/{selectedLogs.token})
            </h2>
            <button
              onClick={() => setSelectedLogs(null)}
              className="text-xs text-slate-400 hover:text-white"
            >
              Close
            </button>
          </div>

          {selectedLogs.logs.length === 0 ? (
            <p className="text-xs text-slate-400">No downloads recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-800 text-xs">
              {selectedLogs.logs.map((log) => (
                <div key={log.id} className="py-2 flex items-center justify-between gap-4">
                  <span className="text-slate-200 truncate">{log.filename}</span>
                  <span className="text-slate-400 shrink-0">
                    {log.ipAddress || 'unknown'} •{' '}
                    {new Date(log.downloadedAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
