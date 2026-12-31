import { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import {
  Download,
  File as FileIcon,
  HardDriveUpload,
  Smartphone,
  UploadCloud,
} from 'lucide-react';
import {
  fetchPairedSession,
  getGuestDownloadUrl,
  pairWithDevice,
  uploadFileFromGuest,
} from '../lib/transfersApi.js';

// Format byte count into a readable string
function formatBytes(bytes = 0) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

// Public guest page (/pair or /pair/:sessionCode) for phone-to-laptop and laptop-to-phone transfers
export function PairDevicePage() {
  const { sessionCode } = useParams();
  const [searchParams] = useSearchParams();
  const initialPin = searchParams.get('pin') || '';
  const fileInputRef = useRef(null);

  const [pin, setPin] = useState(initialPin);
  const [guestToken, setGuestToken] = useState('');
  const [files, setFiles] = useState([]);
  const [pairing, setPairing] = useState(Boolean(sessionCode || initialPin));
  const [error, setError] = useState('');
  const [uploads, setUploads] = useState([]);

  // Load files available in the paired owner's account
  async function loadSessionFiles(token) {
    const data = await fetchPairedSession(token);
    setFiles(data.files || []);
  }

  // Auto-pair when opened via a QR code URL (/pair/:sessionCode) or ?pin=123456
  useEffect(() => {
    if (!sessionCode && !initialPin) return;
    setPairing(true);
    pairWithDevice(sessionCode ? { sessionCode } : { pin: initialPin })
      .then(async (data) => {
        setGuestToken(data.guestToken);
        await loadSessionFiles(data.guestToken);
      })
      .catch((err) => setError(err.message))
      .finally(() => setPairing(false));
  }, [sessionCode, initialPin]);

  // Pair manually using the 6-digit PIN
  async function handlePinSubmit(e) {
    e.preventDefault();
    setError('');
    setPairing(true);
    try {
      const data = await pairWithDevice({ pin: pin.trim() });
      setGuestToken(data.guestToken);
      await loadSessionFiles(data.guestToken);
    } catch (err) {
      setError(err.message);
    } finally {
      setPairing(false);
    }
  }

  // Upload selected files from the phone straight to the initiator's dashboard
  async function handleFilesSelected(fileList) {
    const selected = Array.from(fileList || []);
    if (!selected.length || !guestToken) return;

    setError('');
    for (const file of selected) {
      const id = `${file.name}-${Date.now()}`;
      setUploads((prev) => [
        { id, name: file.name, progress: 0, status: 'uploading' },
        ...prev,
      ]);

      try {
        await uploadFileFromGuest(guestToken, file, (pct) => {
          setUploads((prev) =>
            prev.map((u) => (u.id === id ? { ...u, progress: pct } : u))
          );
        });
        setUploads((prev) =>
          prev.map((u) => (u.id === id ? { ...u, progress: 100, status: 'done' } : u))
        );
        await loadSessionFiles(guestToken);
      } catch (err) {
        setUploads((prev) =>
          prev.map((u) =>
            u.id === id ? { ...u, status: 'error', error: err.message } : u
          )
        );
      }
    }
  }

  // Download a file from the paired initiator's dashboard onto this device
  async function handleDownload(fileId) {
    try {
      const data = await getGuestDownloadUrl(guestToken, fileId);
      window.location.assign(data.downloadUrl);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 px-4 py-10">
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900/70 p-6 sm:p-8 shadow-2xl space-y-6">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-indigo-600 flex items-center justify-center">
            <HardDriveUpload className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-white">TransferX Device Pair</h1>
            <p className="text-xs text-slate-400">
              Send &amp; receive files without logging in
            </p>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">
            {error}
          </div>
        )}

        {!guestToken ? (
          pairing ? (
            <div className="py-6 text-center text-sm text-slate-400">
              Pairing device...
            </div>
          ) : (
            <form onSubmit={handlePinSubmit} className="space-y-4">
              <div className="flex items-center gap-2 text-sm text-slate-300">
                <Smartphone className="h-4 w-4 text-indigo-400" />
                <span>Enter the 6-digit PIN shown on your other device</span>
              </div>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="123456"
                className="w-full text-center text-2xl tracking-[0.35em] rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 text-white focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 hover:bg-indigo-500 px-4 py-2.5 text-sm font-medium text-white transition"
              >
                Connect Device
              </button>
            </form>
          )
        ) : (
          <div className="space-y-6">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                handleFilesSelected(e.target.files);
                e.target.value = '';
              }}
            />
            <div
              onClick={() => fileInputRef.current?.click()}
              className="cursor-pointer rounded-2xl border-2 border-dashed border-slate-700 bg-slate-950/50 hover:border-indigo-500 p-6 text-center transition"
            >
              <UploadCloud className="h-9 w-9 text-indigo-400 mx-auto mb-2" />
              <p className="text-sm font-medium text-white">
                Tap to send files to your laptop
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Uploads straight to your TransferX dashboard
              </p>
            </div>

            {uploads.length > 0 && (
              <div className="space-y-2">
                {uploads.map((u) => (
                  <div key={u.id} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-200 truncate">{u.name}</span>
                      <span
                        className={
                          u.status === 'error'
                            ? 'text-rose-400'
                            : u.status === 'done'
                              ? 'text-emerald-400'
                              : 'text-indigo-300'
                        }
                      >
                        {u.status === 'error'
                          ? u.error
                          : u.status === 'done'
                            ? 'Sent'
                            : `${u.progress}%`}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-indigo-500 transition-all"
                        style={{ width: `${u.progress}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-2">
              <h2 className="text-sm font-medium text-white">
                Available Files ({files.length})
              </h2>
              <div className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-950/50 max-h-64 overflow-auto">
                {files.length === 0 ? (
                  <div className="p-4 text-xs text-slate-400 text-center">
                    No files yet.
                  </div>
                ) : (
                  files.map((f) => (
                    <div
                      key={f.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileIcon className="h-4 w-4 text-indigo-400 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-white truncate">
                            {f.originalName}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {formatBytes(f.sizeBytes)}
                          </div>
                        </div>
                      </div>
                      <button
                        onClick={() => handleDownload(f.id)}
                        className="flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-2.5 py-1.5 text-xs font-medium text-white shrink-0"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Get
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
