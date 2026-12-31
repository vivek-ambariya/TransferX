import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  File as FileIcon,
  QrCode,
  Smartphone,
  XCircle,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import {
  closeTransferSession,
  createTransferSession,
  fetchTransferSessions,
} from '../lib/transfersApi.js';
import { getSocket } from '../lib/socket.js';

// Format byte size into a readable string
function formatBytes(bytes = 0) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

// Dashboard panel to generate QR + 6-digit PIN pairing sessions and watch incoming transfers live
export function CrossDevicePanel({ onFileReceived }) {
  const [activeTransfer, setActiveTransfer] = useState(null);
  const [receivedFiles, setReceivedFiles] = useState([]);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  // Load any currently active transfer session on mount
  async function loadLatest() {
    try {
      const data = await fetchTransferSessions();
      const open = (data.transfers || []).find(
        (t) => t.status !== 'closed' && new Date(t.expiresAt) > new Date()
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

    socket.on('transfer:paired', handlePaired);
    socket.on('transfer:file-received', handleFileReceived);
    return () => {
      socket.off('transfer:paired', handlePaired);
      socket.off('transfer:file-received', handleFileReceived);
    };
  }, []);

  // Generate a new 15-minute QR + 6-digit PIN session
  async function handleCreateSession() {
    setError('');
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

  // Close the active transfer session early
  async function handleCloseSession() {
    if (!activeTransfer) return;
    await closeTransferSession(activeTransfer.id);
    setActiveTransfer(null);
    setReceivedFiles([]);
  }

  const pairUrl = activeTransfer
    ? `${window.location.origin}/pair/${activeTransfer.sessionCode}`
    : '';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-white">Cross-Device Transfer</h1>
        <p className="text-sm text-slate-400 mt-1">
          Pair your phone or another laptop using a QR code or 6-digit PIN — no login
          needed on the second device.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">
          {error}
        </div>
      )}

      {!activeTransfer ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center space-y-4">
          <div className="h-12 w-12 rounded-2xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center mx-auto">
            <QrCode className="h-6 w-6 text-indigo-400" />
          </div>
          <div>
            <h2 className="text-base font-medium text-white">
              Start a Temporary Pairing Session
            </h2>
            <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
              Scan the QR code or enter the 6-digit PIN at{' '}
              <span className="text-indigo-300">{window.location.origin}/pair</span> on
              your phone to send or receive files instantly.
            </p>
          </div>
          <button
            onClick={handleCreateSession}
            disabled={creating}
            className="rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-5 py-2.5 text-sm font-medium text-white transition"
          >
            {creating ? 'Generating...' : 'Generate QR Code & PIN'}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 flex flex-col items-center text-center space-y-4">
            <div className="flex items-center gap-2 text-xs font-medium">
              {activeTransfer.status === 'paired' ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 text-emerald-300 px-3 py-1">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Device Paired
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 text-amber-300 px-3 py-1">
                  <Smartphone className="h-3.5 w-3.5" />
                  Waiting for device...
                </span>
              )}
            </div>

            <div className="rounded-xl bg-white p-4">
              <QRCodeSVG value={pairUrl} size={172} />
            </div>

            <div>
              <div className="text-xs uppercase tracking-wider text-slate-400">
                Or enter 6-digit PIN at /pair
              </div>
              <div className="text-3xl font-bold tracking-[0.25em] text-white mt-1">
                {activeTransfer.pin}
              </div>
            </div>

            <div className="text-[11px] text-slate-500 break-all">{pairUrl}</div>

            <button
              onClick={handleCloseSession}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-4 py-2 text-xs font-medium text-slate-200 transition"
            >
              <XCircle className="h-3.5 w-3.5 text-rose-400" />
              Close Session
            </button>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 space-y-4">
            <h2 className="text-base font-medium text-white">
              Received from Paired Device
            </h2>
            {receivedFiles.length === 0 ? (
              <p className="text-sm text-slate-400">
                Files uploaded from your phone will appear here and in Files &amp;
                Uploads automatically.
              </p>
            ) : (
              <div className="divide-y divide-slate-800">
                {receivedFiles.map((f) => (
                  <div key={f.id} className="py-2.5 flex items-center gap-3">
                    <FileIcon className="h-4 w-4 text-indigo-400 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-sm text-white truncate">{f.originalName}</div>
                      <div className="text-xs text-slate-400">
                        {formatBytes(f.sizeBytes)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
