import { useEffect, useRef, useState } from "react";
import {
  Download,
  Eye,
  File as FileIcon,
  FileArchive,
  FileAudio,
  FileText,
  Film,
  Image as ImageIcon,
  Pause,
  Play,
  Search,
  Share2,
  Sliders,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { deleteUserFile, fetchFiles, getFileDownloadUrl, getFileId } from "../lib/filesApi.js";
import { cancelMultipartUpload, uploadFileSmart } from "../lib/multipartUpload.js";
import { ShareModal } from "./ShareModal.jsx";
import { CompressModal } from "./CompressModal.jsx";
import { isPreviewable, PreviewModal } from "./PreviewModal.jsx";

const CATEGORIES = ["all", "image", "video", "audio", "document", "archive", "other"];

// Match the image job endpoint so an unsupported file cannot reject the whole batch.
function isCompressibleImage(file) {
  return (
    /^image\/(jpe?g|png|webp|heic|heif)$/i.test(file.mimeType) ||
    /\.hei[cf]$/i.test(file.originalName)
  );
}

// Format bytes into a readable size string
function formatBytes(bytes = 0) {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

// Show remaining hours before a file is auto-deleted by the 24h retention policy
function formatTimeLeft(expiresAt) {
  if (!expiresAt) return "24h retention";
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (diffMs <= 0) return "Expiring soon";
  const hours = Math.ceil(diffMs / (60 * 60 * 1000));
  return `${hours}h left`;
}

// Pick an icon component matching the file's category
function CategoryIcon({ category }) {
  if (category === "image") return <ImageIcon size={16} className="text-[var(--cb-primary)]" />;
  if (category === "video") return <Film size={16} className="text-[var(--cb-sea)]" />;
  if (category === "audio") return <FileAudio size={16} className="text-[var(--cb-up)]" />;
  if (category === "document") return <FileText size={16} className="text-[var(--cb-warn)]" />;
  if (category === "archive") return <FileArchive size={16} className="text-[var(--cb-down)]" />;
  return <FileIcon size={16} className="cb-faint" />;
}

// Drag-and-drop file upload zone, active upload progress list, and file manager table
export function FilesPanel({ onStorageChange }) {
  const fileInputRef = useRef(null);
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [category, setCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [uploads, setUploads] = useState([]);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [shareFiles, setShareFiles] = useState(null);
  const [compressFiles, setCompressFiles] = useState(null);
  const [previewState, setPreviewState] = useState(null);
  const controllersRef = useRef(new Map());

  const selectedFiles = files.filter((file) => selectedIds.has(getFileId(file)));
  const selectedImages = selectedFiles.filter(isCompressibleImage);

  // Keep selection tied to file IDs even if an upload refreshes the list.
  function toggleSelection(file) {
    const id = getFileId(file);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // Only remove files that were actually shared, queued or deleted.
  function deselect(completed) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      completed.forEach((file) => next.delete(getFileId(file)));
      return next;
    });
  }

  // Load the user's files whenever filters change
  async function loadFiles() {
    setLoading(true);
    setError("");
    try {
      const data = await fetchFiles({ category, search });
      setFiles(data.files || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setSelectedIds(new Set());
    loadFiles();
  }, [category, search]);

  // Run or resume a single file upload with abort support
  async function startUploadItem(uploadId, file) {
    const controller = new AbortController();
    controllersRef.current.set(uploadId, controller);

    try {
      await uploadFileSmart(file, {
        signal: controller.signal,
        onSession: (session, resumed) => {
          setUploads((prev) =>
            prev.map((u) =>
              u.id === uploadId
                ? {
                    ...u,
                    sessionId: session.id,
                    resumed,
                    partsDone: (session.uploadedParts || []).length,
                    totalParts: session.totalParts,
                  }
                : u
            )
          );
        },
        onProgress: (percent) => {
          setUploads((prev) =>
            prev.map((u) => (u.id === uploadId ? { ...u, progress: percent } : u))
          );
        },
      });

      setUploads((prev) =>
        prev.map((u) =>
          u.id === uploadId ? { ...u, progress: 100, status: "done" } : u
        )
      );
      setTimeout(() => {
        setUploads((prev) => prev.filter((u) => u.id !== uploadId));
      }, 1200);
      await loadFiles();
      if (onStorageChange) onStorageChange();
    } catch (err) {
      if (err.name === "AbortError") {
        setUploads((prev) =>
          prev.map((u) =>
            u.id === uploadId && u.status !== "cancelled"
              ? { ...u, status: "paused" }
              : u
          )
        );
      } else {
        setUploads((prev) =>
          prev.map((u) =>
            u.id === uploadId ? { ...u, status: "error", error: err.message } : u
          )
        );
      }
    } finally {
      controllersRef.current.delete(uploadId);
    }
  }

  // Queue selected/dropped files and start uploading them
  async function handleFilesSelected(fileList) {
    const selected = Array.from(fileList || []);
    if (selected.length === 0) return;

    setError("");
    for (const file of selected) {
      const uploadId = `${file.name}-${Date.now()}-${Math.random()}`;
      setUploads((prev) => [
        {
          id: uploadId,
          file,
          name: file.name,
          size: file.size,
          progress: 0,
          status: "uploading",
          sessionId: null,
          resumed: false,
        },
        ...prev,
      ]);

      await startUploadItem(uploadId, file);
    }
  }

  // Pause an active multipart upload (preserving uploaded chunks on S3/MinIO)
  function handlePauseUpload(upload) {
    controllersRef.current.get(upload.id)?.abort();
  }

  // Resume a paused upload from where it left off
  function handleResumeUpload(upload) {
    setUploads((prev) =>
      prev.map((u) => (u.id === upload.id ? { ...u, status: "uploading" } : u))
    );
    startUploadItem(upload.id, upload.file);
  }

  // Cancel an upload and clean up incomplete parts on S3/MinIO
  async function handleCancelUpload(upload) {
    setUploads((prev) =>
      prev.map((u) => (u.id === upload.id ? { ...u, status: "cancelled" } : u))
    );
    controllersRef.current.get(upload.id)?.abort();
    if (upload.sessionId) {
      try {
        await cancelMultipartUpload(upload.sessionId);
      } catch {
        // ignore cleanup errors
      }
    }
  }

  // Download a file using a pre-signed URL
  async function handleDownload(file) {
    try {
      const { downloadUrl } = await getFileDownloadUrl(getFileId(file), "download");
      window.open(downloadUrl, "_blank", "noopener,noreferrer");
    } catch (err) {
      setError(err.message);
    }
  }

  // Open inline preview modal for supported media/PDF files
  async function handlePreview(file) {
    try {
      const { downloadUrl } = await getFileDownloadUrl(getFileId(file), "preview");
      setPreviewState({ file, url: downloadUrl });
    } catch (err) {
      setError(err.message);
    }
  }

  // Delete a file from S3/MinIO and MongoDB
  async function handleDelete(file) {
    const id = getFileId(file);
    try {
      await deleteUserFile(id);
      setFiles((prev) => prev.filter((f) => getFileId(f) !== id));
      deselect([file]);
      if (onStorageChange) onStorageChange();
    } catch (err) {
      setError(err.message);
    }
  }

  // Check if a file can be compressed (Image, Video, or PDF)
  function canCompress(file) {
    const mime = (file.mimeType || "").toLowerCase();
    const name = (file.originalName || "").toLowerCase();
    return (
      file.category === "image" ||
      file.category === "video" ||
      mime.includes("pdf") ||
      name.endsWith(".pdf")
    );
  }

  return (
    <div className={selectedFiles.length ? "space-y-4 pb-32 sm:pb-20" : "space-y-4"}>
      {/* Drag-and-Drop Upload Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          handleFilesSelected(e.dataTransfer.files);
        }}
        onClick={() => fileInputRef.current?.click()}
        className={`cb-pane cursor-pointer border-2 border-dashed p-8 text-center transition ${
          isDragging
            ? "border-[var(--cb-primary)] bg-[var(--cb-primary-soft)]"
            : "border-[var(--cb-line-2)] hover:border-[var(--cb-text)]"
        }`}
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
        <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-[var(--cb-pill)] text-[var(--cb-on-pill)]">
          <UploadCloud size={22} />
        </div>
        <p className="text-sm font-semibold">
          Drag and drop files here, or click to browse
        </p>
        <p className="cb-faint mt-1 text-xs">
          Images, HEIC, videos, PDFs, audio &amp; archives up to 10 GB per file · 24h auto-cleanup
        </p>
      </div>

      {/* Active / Recent Uploads */}
      {uploads.length > 0 && (
        <div className="cb-pane space-y-3 p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider cb-muted">
              Uploads ({uploads.length})
            </h2>
            <button
              type="button"
              onClick={() =>
                setUploads((prev) =>
                  prev.filter((u) => u.status === "uploading" || u.status === "paused")
                )
              }
              className="cb-btn-ghost rounded-full px-2.5 py-1 text-xs font-semibold"
            >
              Clear finished
            </button>
          </div>
          <div className="space-y-2.5">
            {uploads.map((u) => (
              <div key={u.id} className="cb-well rounded-2xl p-3">
                <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                  <span className="truncate">{u.name}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="cb-faint">
                      {u.status === "done"
                        ? "Uploaded"
                        : u.status === "paused"
                        ? `Paused (${u.progress}%)`
                        : u.status === "cancelled"
                        ? "Cancelled"
                        : u.status === "error"
                        ? u.error
                        : `${u.progress}%`}
                    </span>
                    {u.status === "uploading" && u.sessionId && (
                      <button
                        type="button"
                        onClick={() => handlePauseUpload(u)}
                        className="cb-btn cb-btn-sm h-7 px-2"
                        title="Pause upload"
                      >
                        <Pause size={12} />
                      </button>
                    )}
                    {u.status === "paused" && (
                      <button
                        type="button"
                        onClick={() => handleResumeUpload(u)}
                        className="cb-btn cb-btn-sm h-7 px-2"
                        title="Resume upload"
                      >
                        <Play size={12} />
                      </button>
                    )}
                    {(u.status === "uploading" || u.status === "paused") && (
                      <button
                        type="button"
                        onClick={() => handleCancelUpload(u)}
                        className="cb-btn cb-btn-sm h-7 px-2 text-[var(--cb-down)]"
                        title="Cancel upload"
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--cb-line)]">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${u.progress}%`,
                      background:
                        u.status === "error" || u.status === "cancelled"
                          ? "var(--cb-down)"
                          : u.status === "done"
                          ? "var(--cb-up)"
                          : "var(--cb-primary)",
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {error && (
        <div className="cb-pane border border-[var(--cb-down)] bg-[var(--cb-down-soft)] px-4 py-3 text-xs font-semibold text-[var(--cb-down)]">
          {error}
        </div>
      )}

      {/* Filter & Search Toolbar */}
      <div className="cb-pane p-4 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search size={15} className="cb-faint pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search files by name…"
              className="cb-input pl-10"
            />
          </div>

          <div className="cb-noscroll flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0">
            {CATEGORIES.map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
                    active
                      ? "bg-[var(--cb-pill)] text-[var(--cb-on-pill)]"
                      : "cb-well cb-muted hover:text-[var(--cb-text)]"
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>

        {/* File List */}
        {loading ? (
          <div className="py-10 text-center text-sm cb-faint">Loading files…</div>
        ) : files.length === 0 ? (
          <div className="cb-well rounded-2xl py-10 text-center text-sm cb-muted">
            No files match this filter yet.
          </div>
        ) : (
          <div className="divide-y divide-[var(--cb-line)]">
            {files.map((file) => (
              <div
                key={getFileId(file)}
                className="cb-row flex flex-col gap-3 rounded-2xl px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <input
                    type="checkbox"
                    aria-label={`Select ${file.originalName}`}
                    checked={selectedIds.has(getFileId(file))}
                    onChange={() => toggleSelection(file)}
                    className="h-4 w-4 shrink-0 cursor-pointer accent-[var(--cb-primary)]"
                  />
                  <div className="cb-well grid h-10 w-10 shrink-0 place-items-center rounded-xl">
                    <CategoryIcon category={file.category} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold">{file.originalName}</p>
                      {file.isCompressed && (
                        <span className="cb-badge cb-badge-up">Compressed</span>
                      )}
                    </div>
                    <p className="cb-faint text-xs">
                      {formatBytes(file.sizeBytes ?? file.size)} · {file.category} ·{" "}
                      {formatTimeLeft(file.expiresAt)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {isPreviewable(file) && (
                    <button
                      type="button"
                      onClick={() => handlePreview(file)}
                      className="cb-btn cb-btn-sm"
                      title="Preview"
                    >
                      <Eye size={14} />
                      <span className="hidden md:inline">Preview</span>
                    </button>
                  )}
                  {canCompress(file) && (
                    <button
                      type="button"
                      onClick={() => setCompressFiles([file])}
                      className="cb-btn cb-btn-sm"
                      title="Compress"
                    >
                      <Sliders size={14} />
                      <span className="hidden md:inline">Compress</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShareFiles([file])}
                    className="cb-btn cb-btn-sm"
                    title="Share link"
                  >
                    <Share2 size={14} />
                    <span className="hidden md:inline">Share</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload(file)}
                    className="cb-btn cb-btn-ink cb-btn-sm"
                    title="Download"
                  >
                    <Download size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(file)}
                    className="cb-btn cb-btn-sm text-[var(--cb-down)]"
                    title="Delete file"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {!loading && selectedFiles.length > 0 && (
        <div
          role="group"
          aria-label="Selected file actions"
          className="cb-float fixed bottom-24 left-1/2 z-30 grid w-[calc(100%-1.5rem)] max-w-sm -translate-x-1/2 grid-cols-[auto_1fr] items-center gap-2 rounded-2xl p-2 sm:flex sm:w-max sm:max-w-none sm:p-3 lg:bottom-6"
        >
          <span className="px-1 text-sm font-semibold" aria-live="polite">
            {selectedFiles.length} selected
          </span>
          <button
            type="button"
            className="cb-btn cb-btn-ghost cb-btn-sm justify-self-end"
            onClick={() => setSelectedIds(new Set())}
          >
            Clear selection
          </button>
          <button
            type="button"
            className="cb-btn cb-btn-ink cb-btn-sm"
            aria-label="Create share link"
            onClick={() => setShareFiles(selectedFiles)}
          >
            <Share2 size={14} />
            <span className="sm:hidden">Share</span>
            <span className="hidden sm:inline">Create share link</span>
          </button>
          <button
            type="button"
            className="cb-btn cb-btn-sm"
            disabled={selectedImages.length === 0}
            onClick={() => setCompressFiles(selectedImages)}
          >
            <Sliders size={14} />
            Compress images ({selectedImages.length})
          </button>
        </div>
      )}

      {shareFiles && (
        <ShareModal
          files={shareFiles}
          onClose={() => setShareFiles(null)}
          onCreated={() => {
            deselect(shareFiles);
            if (onStorageChange) onStorageChange();
          }}
        />
      )}

      {compressFiles && (
        <CompressModal
          files={compressFiles}
          onClose={() => setCompressFiles(null)}
          onQueued={() => {
            deselect(compressFiles);
            if (onStorageChange) onStorageChange();
          }}
        />
      )}

      {previewState && (
        <PreviewModal
          file={previewState.file}
          previewUrl={previewState.url}
          onClose={() => setPreviewState(null)}
          onDownload={() => handleDownload(previewState.file)}
        />
      )}
    </div>
  );
}
export default FilesPanel;
