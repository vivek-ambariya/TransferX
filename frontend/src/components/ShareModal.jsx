import { useState } from 'react';
import { Check, Copy, Link2, Lock, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { createShareLink } from '../lib/sharesApi.js';

// Modal to configure and generate a public share link + QR code for a file
export function ShareModal({ file, onClose, onCreated }) {
  const [password, setPassword] = useState('');
  const [expiresInHours, setExpiresInHours] = useState('');
  const [maxDownloads, setMaxDownloads] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [createdLink, setCreatedLink] = useState(null);
  const [copied, setCopied] = useState(false);

  const shareUrl = createdLink
    ? `${window.location.origin}/s/${createdLink.token}`
    : '';

  // Create the share link with optional password, expiry, and download limit
  async function handleCreate(e) {
    e.preventDefault();
    setError('');
    setCreating(true);
    try {
      const data = await createShareLink({
        fileIds: [file.id],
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Link2 className="h-5 w-5 text-indigo-400" />
            <h2 className="text-lg font-semibold text-white">Share File Online</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-xs text-slate-400 mb-4 truncate">
          Sharing: <span className="text-slate-200 font-medium">{file.originalName}</span>
        </p>

        {error && (
          <div className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {error}
          </div>
        )}

        {!createdLink ? (
          <form onSubmit={handleCreate} className="space-y-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Password protection (optional)
              </label>
              <div className="relative">
                <Lock className="h-3.5 w-3.5 text-slate-500 absolute left-3 top-2.5" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Leave blank for open link"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 pl-8 pr-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Expires in</label>
                <select
                  value={expiresInHours}
                  onChange={(e) => setExpiresInHours(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">Never</option>
                  <option value="1">1 hour</option>
                  <option value="24">24 hours</option>
                  <option value="168">7 days</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Max downloads
                </label>
                <input
                  type="number"
                  min="1"
                  value={maxDownloads}
                  onChange={(e) => setMaxDownloads(e.target.value)}
                  placeholder="Unlimited"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={creating}
              className="w-full rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-4 py-2.5 text-sm font-medium text-white transition"
            >
              {creating ? 'Creating link...' : 'Generate Public Link'}
            </button>
          </form>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 p-2">
              <input
                type="text"
                readOnly
                value={shareUrl}
                className="flex-1 bg-transparent text-xs text-indigo-300 focus:outline-none px-1"
              />
              <button
                onClick={handleCopy}
                className="flex items-center gap-1 rounded-md bg-indigo-600 hover:bg-indigo-500 px-3 py-1.5 text-xs font-medium text-white transition"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>

            <div className="flex flex-col items-center rounded-xl bg-white p-4">
              <QRCodeSVG value={shareUrl} size={148} />
              <span className="mt-2 text-[11px] font-medium text-slate-600">
                Scan QR to open share link
              </span>
            </div>

            <button
              onClick={onClose}
              className="w-full rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-4 py-2 text-sm font-medium text-white transition"
            >
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
