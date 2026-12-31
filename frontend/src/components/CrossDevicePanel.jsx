import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  File as FileIcon,
  FolderOpen,
  Link2,
  QrCode,
  Smartphone,
  Wifi,
  XCircle,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { getShareOrigin } from "../lib/api.js";
import {
  closeTransferSession,
  createTransferSession,
  fetchTransferSessions,
} from "../lib/transfersApi.js";
import { getSocket } from "../lib/socket.js";

// Format byte size into a readable string
function formatBytes(bytes = 0) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

// Extract a short, readable device label from a browser user-agent string
function formatDeviceLabel(userAgent = "") {
  if (!userAgent) return "Paired device";
  if (/iPhone/i.test(userAgent)) return "iPhone";
  if (/iPad/i.test(userAgent)) return "iPad";
  if (/Android/i.test(userAgent)) return "Android Phone";
  if (/Macintosh|Mac OS/i.test(userAgent)) return "Mac";
  if (/Windows/i.test(userAgent)) return "Windows PC";
  return "Paired device";
}

// Dashboard panel to generate QR + 6-digit PIN pairing sessions, enter another device's PIN, and view incoming files
export function CrossDevicePanel({ onFileReceived, onOpenFiles }) {
  const navigate = useNavigate();
  const [activeTransfer, setActiveTransfer] = useState(null);
  const [receivedFiles, setReceivedFiles] = useState([]);
  const [creating, setCreating] = useState(false);
  const [joinPin, setJoinPin] = useState("");
  const [shareOrigin, setShareOrigin] = useState(window.location.origin);
  const [error, setError] = useState("");

  // Load any currently active transfer session on mount
  async function loadLatest() {
    getShareOrigin().then(setShareOrigin).catch(() => {});
    try {
      const data = await fetchTransferSessions();
      const open = (data.transfers || []).find(
        (t) => t.status !== "closed" && new Date(t.expiresAt) > new Date()
      );
      if (open) {
        setActiveTransfer(open);
        setReceivedFiles(open.transferredFiles || []);
      }
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadLatest();

    const socket = getSocket();
    if (!socket) return undefined;

    function handlePaired(updated) {
      setActiveTransfer((prev) =>
        prev && prev.id === updated.id ? { ...prev, ...updated } : prev
      );
    }

    function handleFileReceived(payload) {
      setReceivedFiles((prev) => [payload.file, ...prev]);
      if (onFileReceived) onFileReceived();
    }

    socket.on("transfer:paired", handlePaired);
    socket.on("transfer:file-received", handleFileReceived);
    return () => {
      socket.off("transfer:paired", handlePaired);
      socket.off("transfer:file-received", handleFileReceived);
    };
  }, []);

  // Generate a new 15-minute QR + 6-digit PIN session
  async function handleCreateSession() {
    setError("");
    setCreating(true);
    try {
      const data = await createTransferSession();
      setActiveTransfer(data.transfer);
      setReceivedFiles([]);
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  }

  // Close the active transfer session
  async function handleCloseSession() {
    if (!activeTransfer) return;
    try {
      await closeTransferSession(activeTransfer.id);
      setActiveTransfer(null);
      setReceivedFiles([]);
    } catch (err) {
      setError(err.message);
    }
  }

  // Navigate to the device pairing page with the entered 6-digit PIN
  function handleJoinWithPin(e) {
    e.preventDefault();
    const cleaned = joinPin.replace(/\D/g, "");
    if (cleaned.length !== 6) {
      setError("Please enter a valid 6-digit PIN.");
      return;
    }
    navigate(`/pair?pin=${cleaned}`);
  }

  const pairUrl = activeTransfer
    ? `${shareOrigin}/pair/${activeTransfer.sessionCode}`
    : "";

  return (
    <div className="space-y-4">
      {/* Top Action Bar */}
      <div className="cb-pane flex flex-wrap items-center justify-between gap-3 p-5">
        <div>
          <h2 className="text-[15px] font-semibold">QR &amp; PIN Device Pairing</h2>
          <p className="cb-faint text-xs">
            Pair your phone and laptop over Wi-Fi or the internet for instant file handoff.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!activeTransfer ? (
            <button
              type="button"
              onClick={handleCreateSession}
              disabled={creating}
              className="cb-btn cb-btn-ink cb-btn-sm"
            >
              <QrCode size={15} />
              {creating ? "Creating…" : "Generate QR & PIN"}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleCloseSession}
              className="cb-btn cb-btn-sm text-[var(--cb-down)]"
            >
              <XCircle size={15} />
              Close Session
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="cb-pane border border-[var(--cb-down)] bg-[var(--cb-down-soft)] px-4 py-3 text-xs font-semibold text-[var(--cb-down)]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Left Column: Receive on this device */}
        <div className="cb-pane flex flex-col justify-between p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Receive on This Device</h3>
            {activeTransfer && (
              <span
                className={`cb-badge ${
                  activeTransfer.status === "paired" ? "cb-badge-up" : "cb-badge-warn"
                }`}
              >
                {activeTransfer.status === "paired" ? (
                  <>
                    <CheckCircle2 size={12} /> Connected
                  </>
                ) : (
                  <>
                    <Wifi size={12} /> Waiting
                  </>
                )}
              </span>
            )}
          </div>

          {!activeTransfer ? (
            <div className="cb-well rounded-2xl p-6 text-center space-y-3">
              <QrCode size={36} className="mx-auto cb-faint" />
              <p className="cb-muted text-xs">
                Generate a 15-minute QR code and 6-digit PIN to receive files from another device.
              </p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-4 sm:flex-row">
              <div className="rounded-2xl bg-white p-3 shadow-sm">
                <QRCodeSVG value={pairUrl} size={140} />
              </div>
              <div className="space-y-2 text-center sm:text-left">
                <p className="cb-faint text-xs font-semibold uppercase tracking-wider">
                  6-Digit Pairing PIN
                </p>
                <p className="text-3xl font-bold tracking-[0.2em]">
                  {activeTransfer.pin}
                </p>
                <p className="cb-faint text-xs">
                  Scan QR or open <code className="font-mono">{shareOrigin}/pair</code> and enter PIN.
                </p>
                {activeTransfer.guestUserAgent && (
                  <p className="cb-badge cb-badge-sea">
                    <Smartphone size={12} />
                    {formatDeviceLabel(activeTransfer.guestUserAgent)}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Send from this device via PIN */}
          <form
            onSubmit={handleJoinWithPin}
            className="border-t border-[var(--cb-line)] pt-4 space-y-2"
          >
            <label className="cb-muted block text-xs font-semibold">
              Or send files to another device using its 6-digit PIN
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={joinPin}
                onChange={(e) => setJoinPin(e.target.value)}
                placeholder="Enter 6-digit PIN"
                className="cb-input"
              />
              <button type="submit" className="cb-btn cb-btn-ink shrink-0">
                Connect <ArrowRight size={15} />
              </button>
            </div>
          </form>
        </div>

        {/* Right Column: Received Items */}
        <div className="cb-pane flex flex-col justify-between p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <Link2 size={15} /> Received Items ({receivedFiles.length})
            </h3>
            {onOpenFiles && (
              <button type="button" onClick={onOpenFiles} className="cb-btn cb-btn-sm">
                <FolderOpen size={14} /> Open Files
              </button>
            )}
          </div>

          {receivedFiles.length === 0 ? (
            <div className="cb-well flex-1 grid place-items-center rounded-2xl p-8 text-center text-xs cb-muted">
              Files sent from your paired phone or laptop will appear here in real time.
            </div>
          ) : (
            <div className="divide-y divide-[var(--cb-line)]">
              {receivedFiles.map((f, idx) => (
                <div key={f._id || idx} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="cb-well grid h-8 w-8 shrink-0 place-items-center rounded-lg">
                      <FileIcon size={14} />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold">{f.originalName}</p>
                      <p className="cb-faint text-[11px]">{formatBytes(f.sizeBytes ?? f.size)}</p>
                    </div>
                  </div>
                  <span className="cb-badge cb-badge-up">Saved</span>
                </div>
              ))}
            </div>
          )}

          <p className="cb-faint border-t border-[var(--cb-line)] pt-3 text-xs">
            To preview or download received files, open the <strong>Files</strong> tab.
          </p>
        </div>
      </div>
    </div>
  );
}
export default CrossDevicePanel;
