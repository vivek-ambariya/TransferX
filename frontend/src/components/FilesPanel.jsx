import { useEffect, useRef, useState } from 'react';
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
} from 'lucide-react';
import {
  deleteUserFile,
  fetchFiles,
  getFileDownloadUrl,
} from '../lib/filesApi.js';
import {
  cancelMultipartUpload,
  uploadFileSmart,
} from '../lib/multipartUpload.js';
import { ShareModal } from './ShareModal.jsx';
import { CompressModal } from './CompressModal.jsx';
import { isPreviewable, PreviewModal } from './PreviewModal.jsx';

const CATEGORIES = ['all', 'image', 'video', 'audio', 'document', 'archive', 'other'];

// Format bytes into a readable size string
function formatBytes(bytes = 0) {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

// Show remaining hours before a file is auto-deleted by the 24h retention policy
function formatTimeLeft(expiresAt) {
  if (!expiresAt) return '24h retention';
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (diffMs <= 0) return 'Expiring soon';
  const hours = Math.ceil(diffMs / (60 * 60 * 1000));
  return `${hours}h left`;
}

// Pick an icon component matching the file's category
function CategoryIcon({ category }) {
  if (category === 'image') return <ImageIcon className="h-4 w-4 text-sky-400" />;
  if (category === 'video') return <Film className="h-4 w-4 text-purple-400" />;
  if (category === 'audio') return <FileAudio className="h-4 w-4 text-emerald-400" />;
  if (category === 'document') return <FileText className="h-4 w-4 text-amber-400" />;
  if (category === 'archive') return <FileArchive className="h-4 w-4 text-orange-400" />;
  return <FileIcon className="h-4 w-4 text-slate-400" />;
}

// Drag-and-drop file upload zone, active upload progress list, and file manager table
export function FilesPanel({ onStorageChange }) {
  const fileInputRef = useRef(null);
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [uploads, setUploads] = useState([]);
  const [shareFile, setShareFile] = useState(null);
  const [compressFile, setCompressFile] = useState(null);
  const [previewState, setPreviewState] = useState(null);
  const controllersRef = useRef(new Map());

  // Load the user's files whenever filters change
  async function loadFiles() {
    setLoading(true);
    setError('');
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
          u.id === uploadId ? { ...u, progress: 100, status: 'done' } : u
        )
      );
      await loadFiles();
      if (onStorageChange) onStorageChange();
    } catch (err) {
      if (err.name === 'AbortError') {
        setUploads((prev) =>
          prev.map((u) =>
            u.id === uploadId && u.status !== 'cancelled'
              ? { ...u, status: 'paused' }
              : u
          )
        );
      } else {
        setUploads((prev) =>
          prev.map((u) =>
            u.id === uploadId ? { ...u, status: 'error', error: err.message } : u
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

    setError('');
    for (const file of selected) {
      const uploadId = `${file.name}-${Date.now()}-${Math.random()}`;
      setUploads((prev) => [
        {
          id: uploadId,
          file,
          name: file.name,
          size: file.size,
          progress: 0,
          status: 'uploading',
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
      prev.map((u) => (u.id === upload.id ? { ...u, status: 'uploading' } : u))
    );
    startUploadItem(upload.id, upload.file);
  }

  // Cancel an upload and clean up incomplete parts on S3/MinIO
  async function handleCancelUpload(upload) {
    setUploads((prev) =>
      prev.map((u) => (u.id === upload.id ? { ...u, status: 'cancelled' } : u))
    );
    controllersRef.current.get(upload.id)?.abort();
    if (upload.sessionId) {
      try {
        await cancelMultipartUpload(upload.sessionId);
      } catch {
        // ignore if already cleaned up
      }
    }
    setUploads((prev) => prev.filter((u) => u.id !== upload.id));
  }

  // Handle drag-and-drop file drop event
  function handleDrop(e) {
    e.preventDefault();
    setIsDragging(false);
    handleFilesSelected(e.dataTransfer.files);
  }

  // Fetch a signed inline preview URL and open the preview modal
  async function handlePreview(file) {
    try {
      const data = await getFileDownloadUrl(file.id, 'preview');
      setPreviewState({ file, url: data.downloadUrl });
    } catch (err) {
      setError(err.message);
    }
  }

  // Fetch a signed download URL and trigger browser download
  async function handleDownload(file) {
    try {
      const data = await getFileDownloadUrl(file.id);
      window.open(data.downloadUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err.message);
    }
  }

  // Delete a file and refresh list + storage total
  async function handleDelete(file) {
    try {
      await deleteUserFile(file.id);
      setFiles((prev) => prev.filter((f) => f.id !== file.id));
      if (onStorageChange) onStorageChange();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-white">Files & Uploads</h1>
        <p className="text-sm text-slate-400 mt-1">
          Upload files directly to S3/MinIO storage, search, download, or delete.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">
          {error}
        </div>
      )}

      {/* Drag & Drop Upload Zone */}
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
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        className={`cursor-pointer rounded-2xl border-2 border-dashed p-6 sm:p-8 text-center transition ${
          isDragging
            ? 'border-indigo-400 bg-indigo-500/10'
            : 'border-slate-700 bg-slate-900/40 hover:border-slate-600 hover:bg-slate-900/70'
        }`}
      >
        <UploadCloud className="h-10 w-10 text-indigo-400 mx-auto mb-3" />
        <p className="text-sm font-medium text-white">
          Drag and drop files here, or click to browse
        </p>
        <p className="text-xs text-slate-400 mt-1">
          Images, videos, audio, documents & archives supported (up to 10 GB per file)
        </p>
      </div>

      {/* Active / Recent Upload Progress */}
      {uploads.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-white">Uploads</h2>
            <button
              onClick={() => setUploads((prev) => prev.filter((u) => u.status === 'uploading'))}
              className="text-xs text-slate-400 hover:text-slate-200"
            >
              Clear finished
            </button>
          </div>
          {uploads.map((u) => (
            <div key={u.id} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-slate-200 truncate max-w-xs">{u.name}</span>
                  {u.resumed && u.status === 'uploading' && (
                    <span className="text-[10px] rounded-full bg-indigo-500/20 text-indigo-300 px-2 py-0.5 shrink-0">
                      Resumed ({u.partsDone}/{u.totalParts} parts)
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={
                      u.status === 'error'
                        ? 'text-rose-400'
                        : u.status === 'done'
                          ? 'text-emerald-400'
                          : u.status === 'paused'
                            ? 'text-amber-300'
                            : 'text-indigo-300'
                    }
                  >
                    {u.status === 'error'
                      ? u.error
                      : u.status === 'done'
                        ? 'Uploaded'
                        : u.status === 'paused'
                          ? `Paused (${u.progress}%)`
                          : `${u.progress}%`}
                  </span>

                  {u.sessionId && u.status === 'uploading' && (
                    <button
                      onClick={() => handlePauseUpload(u)}
                      className="p-1 rounded text-slate-400 hover:text-amber-300 hover:bg-slate-800"
                      title="Pause upload"
                    >
                      <Pause className="h-3.5 w-3.5" />
                    </button>
                  )}

                  {u.status === 'paused' && (
                    <button
                      onClick={() => handleResumeUpload(u)}
                      className="p-1 rounded text-slate-400 hover:text-emerald-300 hover:bg-slate-800"
                      title="Resume upload"
                    >
                      <Play className="h-3.5 w-3.5" />
                    </button>
                  )}

                  {(u.status === 'uploading' || u.status === 'paused') && (
                    <button
                      onClick={() => handleCancelUpload(u)}
                      className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800"
                      title="Cancel upload"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    u.status === 'error'
                      ? 'bg-rose-500'
                      : u.status === 'done'
                        ? 'bg-emerald-500'
                        : u.status === 'paused'
                          ? 'bg-amber-400'
                          : 'bg-indigo-500'
                  }`}
                  style={{ width: `${u.progress}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Search & Category Filters */}
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="h-4 w-4 text-slate-500 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search files..."
            className="w-full rounded-lg border border-slate-700 bg-slate-900 pl-9 pr-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              onClick={() => setCategory(cat)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition ${
                category === cat
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Files Table */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-400">Loading files...</div>
        ) : files.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            No files found. Drag and drop a file above to get started.
          </div>
        ) : (
          <div className="divide-y divide-slate-800">
            {files.map((file) => (
              <div
                key={file.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 hover:bg-slate-800/40 transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-9 w-9 rounded-lg bg-slate-800 flex items-center justify-center shrink-0">
                    <CategoryIcon category={file.category} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-white truncate">
                        {file.originalName}
                      </span>
                      {file.compressed?.isCompressed && (
                        <span className="text-[10px] rounded-full bg-emerald-500/20 text-emerald-300 px-2 py-0.5 shrink-0">
                          Compressed
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-400">
                      {formatBytes(file.sizeBytes)} •{' '}
                      <span className="capitalize">{file.category}</span> •{' '}
                      {new Date(file.createdAt).toLocaleDateString()} •{' '}
                      <span className="text-slate-500">{formatTimeLeft(file.expiresAt)}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center flex-wrap gap-1.5 shrink-0">
                  {(file.category === 'image' ||
                    file.category === 'video' ||
                    file.mimeType === 'application/pdf') && (
                    <button
                      onClick={() => setCompressFile(file)}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/20 transition"
                      title={`Compress ${file.mimeType === 'application/pdf' ? 'PDF' : file.category}`}
                    >
                      <Sliders className="h-3.5 w-3.5" />
                      Compress
                    </button>
                  )}
                  {isPreviewable(file.mimeType) && (
                    <button
                      onClick={() => handlePreview(file)}
                      className="p-2 rounded-lg text-slate-400 hover:text-sky-400 hover:bg-slate-800 transition"
                      title="Preview"
                    >
                      <Eye className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    onClick={() => setShareFile(file)}
                    className="p-2 rounded-lg text-slate-400 hover:text-emerald-400 hover:bg-slate-800 transition"
                    title="Share online"
                  >
                    <Share2 className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => handleDownload(file)}
                    className="p-2 rounded-lg text-slate-400 hover:text-indigo-400 hover:bg-slate-800 transition"
                    title="Download"
                  >
                    <Download className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => handleDelete(file)}
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition"
                    title="Delete"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {shareFile && (
        <ShareModal
          file={shareFile}
          onClose={() => setShareFile(null)}
          onCreated={() => {
            if (onStorageChange) onStorageChange();
          }}
        />
      )}

      {compressFile && (
        <CompressModal
          file={compressFile}
          onClose={() => setCompressFile(null)}
          onQueued={() => {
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
