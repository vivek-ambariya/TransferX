import { useEffect, useState } from "react";
import { Check, Copy, History, Link2, Lock, Power, QrCode, Trash2, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { getShareOrigin } from "../lib/api.js";
import {
  deleteShareLink,
  fetchShareLinks,
  fetchShareLogs,
  toggleShareLink,
} from "../lib/sharesApi.js";

// Manage all public share links created by the user and inspect download logs
export function ShareLinksPanel({ onLinksChange }) {
  const [links, setLinks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState(null);
  const [selectedLogs, setSelectedLogs] = useState(null);
  const [qrLink, setQrLink] = useState(null);
  const [shareOrigin, setShareOrigin] = useState(window.location.origin);

  // Load the user's share links from the backend
  async function loadLinks() {
    setLoading(true);
    try {
      const [data, origin] = await Promise.all([
        fetchShareLinks(),
        getShareOrigin(),
      ]);
      setLinks(data.shareLinks || []);
      setShareOrigin(origin);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadLinks();
  }, []);

  // Copy a share link URL to the clipboard (using LAN IP when on localhost)
  async function handleCopy(link) {
    const origin = await getShareOrigin();
    const url = `${origin}/s/${link.token}`;
    await navigator.clipboard.writeText(url);
    setCopiedId(link.id);
    setTimeout(() => setCopiedId(null), 2000);
  }

  // Toggle a share link active/disabled
  async function handleToggle(link) {
    const data = await toggleShareLink(link.id);
    setLinks((prev) =>
      prev.map((l) =>
        l.id === link.id ? { ...l, isActive: data.shareLink.isActive } : l
      )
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
    <div className="space-y-4">
      <div className="cb-pane p-5 space-y-4">
        <div>
          <h2 className="text-[15px] font-semibold">Your Share Links</h2>
          <p className="cb-faint text-xs">
            Manage passwords, download limits, expiration, and download history.
          </p>
        </div>

        {loading ? (
          <div className="py-10 text-center text-sm cb-faint">Loading share links…</div>
        ) : links.length === 0 ? (
          <div className="cb-well rounded-2xl py-10 text-center text-sm cb-muted">
            No share links yet. Click <strong>Share</strong> on any file in Files to create one.
          </div>
        ) : (
          <div className="divide-y divide-[var(--cb-line)]">
            {links.map((link) => {
              const expired = link.expiresAt && new Date(link.expiresAt) <= new Date();
              const fileNames = (link.files || []).map((f) => f.originalName).join(", ");
              return (
                <div
                  key={link.id}
                  className="cb-row flex flex-col justify-between gap-3 rounded-2xl px-2.5 py-3.5 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 space-y-1">
                    <button
                      type="button"
                      onClick={() => setQrLink(link)}
                      className="flex flex-wrap items-center gap-2 text-left hover:opacity-80 transition"
                      title="View QR code & share link"
                    >
                      <Link2 size={15} className="text-[var(--cb-primary)] shrink-0" />
                      <span className="truncate text-sm font-semibold underline decoration-[var(--cb-line-2)] underline-offset-4">
                        {fileNames || "Shared file"}
                      </span>
                      {link.hasPassword && (
                        <span className="cb-badge cb-badge-warn">
                          <Lock size={11} /> Protected
                        </span>
                      )}
                      {!link.isActive || expired ? (
                        <span className="cb-badge cb-badge-down">
                          {expired ? "Expired" : "Disabled"}
                        </span>
                      ) : (
                        <span className="cb-badge cb-badge-up">Active</span>
                      )}
                    </button>
                    <p className="cb-faint text-xs">
                      /s/{link.token} · {link.downloadCount || 0}
                      {link.maxDownloads ? ` / ${link.maxDownloads}` : ""} downloads
                      {link.expiresAt &&
                        ` · Expires ${new Date(link.expiresAt).toLocaleString()}`}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setQrLink(link)}
                      className="cb-btn cb-btn-ink cb-btn-sm"
                      title="Show QR code & link"
                    >
                      <QrCode size={14} /> QR &amp; Link
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopy(link)}
                      className="cb-btn cb-btn-sm"
                    >
                      {copiedId === link.id ? <Check size={14} /> : <Copy size={14} />}
                      {copiedId === link.id ? "Copied" : "Copy"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleViewLogs(link)}
                      className="cb-btn cb-btn-sm"
                    >
                      <History size={14} /> Logs
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggle(link)}
                      className="cb-btn cb-btn-sm"
                      title={link.isActive ? "Disable link" : "Enable link"}
                    >
                      <Power size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(link.id)}
                      className="cb-btn cb-btn-sm text-[var(--cb-down)]"
                      title="Delete link"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {selectedLogs && (
        <div className="cb-pane p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">
              Download History · /s/{selectedLogs.token}
            </h3>
            <button
              type="button"
              onClick={() => setSelectedLogs(null)}
              className="cb-btn cb-btn-sm"
            >
              Close
            </button>
          </div>
          {selectedLogs.logs.length === 0 ? (
            <p className="cb-faint text-xs">No downloads recorded for this link yet.</p>
          ) : (
            <div className="divide-y divide-[var(--cb-line)]">
              {selectedLogs.logs.map((log, i) => (
                <div key={i} className="flex items-center justify-between py-2 text-xs">
                  <span className="cb-muted">IP {log.ipAddress || "unknown"}</span>
                  <span className="cb-faint">
                    {new Date(log.downloadedAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {qrLink && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="cb-float w-full max-w-md space-y-4 rounded-3xl p-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <QrCode size={18} className="text-[var(--cb-primary)]" />
                <h3 className="text-[17px] font-semibold">Public Share QR &amp; Link</h3>
              </div>
              <button
                type="button"
                onClick={() => setQrLink(null)}
                className="cb-btn-ghost grid h-8 w-8 place-items-center rounded-full"
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <p className="cb-faint truncate text-xs">
              File:{" "}
              <span className="font-semibold text-[var(--cb-text)]">
                {(qrLink.files || []).map((f) => f.originalName).join(", ") || "Shared file"}
              </span>
            </p>

            <div className="flex justify-center rounded-2xl bg-white p-4 shadow-sm">
              <QRCodeSVG value={`${shareOrigin}/s/${qrLink.token}`} size={180} />
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                readOnly
                value={`${shareOrigin}/s/${qrLink.token}`}
                className="cb-input flex-1 text-xs"
              />
              <button
                type="button"
                onClick={() => handleCopy(qrLink)}
                className="cb-btn cb-btn-ink shrink-0"
              >
                {copiedId === qrLink.id ? <Check size={14} /> : <Copy size={14} />}
                {copiedId === qrLink.id ? "Copied" : "Copy"}
              </button>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setQrLink(null)}
                className="cb-btn cb-btn-sm"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
export default ShareLinksPanel;
