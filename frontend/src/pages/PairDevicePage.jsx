import { useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import {
  Download,
  File as FileIcon,
  Moon,
  Smartphone,
  Sun,
  UploadCloud,
} from "lucide-react";
import {
  fetchPairedSession,
  getGuestDownloadUrl,
  pairWithDevice,
  uploadFileFromGuest,
} from "../lib/transfersApi.js";
import { useTheme } from "../context/ThemeContext.jsx";
import { Land, Logo } from "../components/CorbelUI.jsx";

// Format byte count into a readable string
function formatBytes(bytes = 0) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

// Public guest page (/pair or /pair/:sessionCode) for phone-to-laptop and laptop-to-phone transfers
export function PairDevicePage() {
  const { sessionCode } = useParams();
  const [searchParams] = useSearchParams();
  const initialPin = searchParams.get("pin") || "";
  const fileInputRef = useRef(null);
  const themeBtnRef = useRef(null);
  const { theme, toggleTheme } = useTheme();

  const [pin, setPin] = useState(initialPin);
  const [guestToken, setGuestToken] = useState("");
  const [files, setFiles] = useState([]);
  const [pairing, setPairing] = useState(Boolean(sessionCode || initialPin));
  const [error, setError] = useState("");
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
    setError("");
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

    setError("");
    for (const file of selected) {
      const id = `${file.name}-${Date.now()}`;
      setUploads((prev) => [
        { id, name: file.name, progress: 0, status: "uploading" },
        ...prev,
      ]);

      try {
        await uploadFileFromGuest(guestToken, file, (pct) => {
          setUploads((prev) =>
            prev.map((u) => (u.id === id ? { ...u, progress: pct } : u))
          );
        });
        setUploads((prev) =>
          prev.map((u) =>
            u.id === id ? { ...u, progress: 100, status: "done" } : u
          )
        );
        await loadSessionFiles(guestToken);
      } catch (err) {
        setUploads((prev) =>
          prev.map((u) =>
            u.id === id ? { ...u, status: "error", error: err.message } : u
          )
        );
      }
    }
  }

  // Download a file from the paired session
  async function handleDownload(fileId) {
    try {
      const res = await getGuestDownloadUrl(guestToken, fileId, "download");
      window.location.assign(res.downloadUrl);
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

      <Land className="cb-pane w-full max-w-lg space-y-6 p-7">
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-2xl bg-[var(--cb-pill)] text-[var(--cb-on-pill)]">
            <Logo className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight">TransferX Device Pair</h1>
            <p className="cb-faint text-xs">Send or receive files across devices</p>
          </div>
        </div>

        {error && (
          <div className="rounded-2xl border border-[var(--cb-down)] bg-[var(--cb-down-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--cb-down)]">
            {error}
          </div>
        )}

        {!guestToken ? (
          <form onSubmit={handlePinSubmit} className="space-y-4">
            <div className="cb-well flex items-center gap-2.5 rounded-2xl p-3.5 text-xs font-semibold">
              <Smartphone size={16} className="text-[var(--cb-primary)]" />
              {pairing
                ? "Connecting to session…"
                : "Enter the 6-digit PIN shown on the receiving device."}
            </div>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              required
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="6-digit PIN"
              className="cb-input text-center text-lg font-bold tracking-[0.25em]"
            />
            <button
              type="submit"
              disabled={pairing}
              className="cb-btn cb-btn-ink w-full"
            >
              {pairing ? "Pairing…" : "Connect Device"}
            </button>
          </form>
        ) : (
          <div className="space-y-5">
            <div
              onClick={() => fileInputRef.current?.click()}
              className="cb-well cursor-pointer rounded-2xl border-2 border-dashed border-[var(--cb-line-2)] p-6 text-center transition hover:border-[var(--cb-text)]"
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  handleFilesSelected(e.target.files);
                  e.target.value = "";
                }}
              />
              <UploadCloud size={26} className="mx-auto mb-2 text-[var(--cb-primary)]" />
              <p className="text-sm font-semibold">Tap to send files to paired device</p>
              <p className="cb-faint mt-1 text-xs">Uploads appear live in your dashboard</p>
            </div>

            {uploads.length > 0 && (
              <div className="space-y-2">
                {uploads.map((u) => (
                  <div key={u.id} className="cb-well rounded-xl p-3 text-xs">
                    <div className="flex justify-between font-semibold">
                      <span className="truncate">{u.name}</span>
                      <span>
                        {u.status === "done"
                          ? "Sent"
                          : u.status === "error"
                          ? u.error
                          : `${u.progress}%`}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-2">
              <h2 className="cb-muted text-xs font-semibold uppercase tracking-wider">
                Available Files ({files.length})
              </h2>
              {files.length === 0 ? (
                <p className="cb-faint text-xs">No files shared in this session yet.</p>
              ) : (
                <div className="divide-y divide-[var(--cb-line)]">
                  {files.map((f) => {
                    const fid = f.id || f._id;
                    return (
                      <div key={fid} className="flex items-center justify-between gap-3 py-2.5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <FileIcon size={15} className="cb-faint shrink-0" />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold">{f.originalName}</p>
                            <p className="cb-faint text-[11px]">{formatBytes(f.sizeBytes ?? f.size)}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDownload(fid)}
                          className="cb-btn cb-btn-ink cb-btn-sm shrink-0"
                        >
                          <Download size={13} /> Download
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </Land>
    </div>
  );
}
export default PairDevicePage;
