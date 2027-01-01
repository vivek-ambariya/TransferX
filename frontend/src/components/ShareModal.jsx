import { useEffect, useState } from "react";
import { Check, Copy, Link2, Lock, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { getShareOrigin } from "../lib/api.js";
import { getFileId } from "../lib/filesApi.js";
import { createShareLink } from "../lib/sharesApi.js";

// Modal to configure and generate a public share link + QR code for one or more files
export function ShareModal({ files, onClose, onCreated }) {
  const [password, setPassword] = useState("");
  const [expiresInHours, setExpiresInHours] = useState("");
  const [maxDownloads, setMaxDownloads] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [createdLink, setCreatedLink] = useState(null);
  const [shareOrigin, setShareOrigin] = useState(window.location.origin);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    getShareOrigin().then(setShareOrigin).catch(() => {});
  }, []);

  const shareUrl = createdLink
    ? `${shareOrigin}/s/${createdLink.token}`
    : "";

  // Create the share link with optional password, expiry, and download limit
  async function handleCreate(e) {
    e.preventDefault();
    setError("");
    setCreating(true);
    try {
      const data = await createShareLink({
        fileIds: files.map(getFileId),
        password: password.trim() || undefined,
        expiresInHours: expiresInHours ? Number(expiresInHours) : undefined,
        maxDownloads: maxDownloads ? Number(maxDownloads) : undefined,
      });
      setCreatedLink(data.shareLink);
      if (onCreated) onCreated(data.shareLink);
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  }

  // Copy the generated public link to clipboard
  async function handleCopy() {
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="cb-float max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-3xl p-6">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Link2 size={18} className="text-[var(--cb-primary)]" />
            <h2 className="text-[17px] font-semibold">
              {files.length === 1 ? "Share File Online" : `Share ${files.length} Files Online`}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cb-btn-ghost grid h-8 w-8 place-items-center rounded-full"
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <p className="cb-faint mb-4 max-h-24 overflow-y-auto break-all text-xs">
          Sharing: <span className="font-semibold text-[var(--cb-text)]">{files.map((file) => file.originalName).join(", ")}</span>
        </p>

        {error && (
          <div className="mb-4 rounded-2xl border border-[var(--cb-down)] bg-[var(--cb-down-soft)] px-3 py-2 text-xs font-semibold text-[var(--cb-down)]">
            {error}
          </div>
        )}

        {!createdLink ? (
          <form onSubmit={handleCreate} className="space-y-4">
            <div>
              <label className="cb-muted mb-1.5 block text-xs font-semibold">
                Password protection (optional)
              </label>
              <div className="relative">
                <Lock size={14} className="cb-faint pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Leave blank for open link"
                  className="cb-input pl-9"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="cb-muted mb-1.5 block text-xs font-semibold">
                  Expires in
                </label>
                <select
                  value={expiresInHours}
                  onChange={(e) => setExpiresInHours(e.target.value)}
                  className="cb-input"
                >
                  <option value="">Never</option>
                  <option value="1">1 hour</option>
                  <option value="24">24 hours</option>
                  <option value="72">3 days</option>
                  <option value="168">7 days</option>
                </select>
              </div>
              <div>
                <label className="cb-muted mb-1.5 block text-xs font-semibold">
                  Max downloads
                </label>
                <input
                  type="number"
                  min={1}
                  value={maxDownloads}
                  onChange={(e) => setMaxDownloads(e.target.value)}
                  placeholder="Unlimited"
                  className="cb-input"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={onClose} className="cb-btn cb-btn-sm">
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="cb-btn cb-btn-ink cb-btn-sm"
              >
                {creating ? "Creating…" : "Create Share Link"}
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            <div className="flex justify-center rounded-2xl bg-white p-4 shadow-sm">
              <QRCodeSVG value={shareUrl} size={156} />
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                readOnly
                value={shareUrl}
                className="cb-input flex-1 text-xs"
              />
              <button
                type="button"
                onClick={handleCopy}
                className="cb-btn cb-btn-ink shrink-0"
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>

            <div className="flex justify-end">
              <button type="button" onClick={onClose} className="cb-btn cb-btn-sm">
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
export default ShareModal;
