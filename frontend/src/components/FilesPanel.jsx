import { useEffect, useRef, useState } from 'react';
import {
  Download,
  File as FileIcon,
  FileArchive,
  FileAudio,
  FileText,
  Film,
  Image as ImageIcon,
  Search,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import {
  deleteUserFile,
  fetchFiles,
  getFileDownloadUrl,
  uploadSingleFile,
} from '../lib/filesApi.js';

const CATEGORIES = ['all', 'image', 'video', 'audio', 'document', 'archive', 'other'];

// Format a byte count into a readable size string
function formatBytes(bytes = 0) {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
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

  // Upload one or more selected/dropped files sequentially with live progress
  async function handleFilesSelected(fileList) {
    const selected = Array.from(fileList || []);
    if (selected.length === 0) return;

    setError('');
    for (const file of selected) {
      const tempId = `${file.name}-${Date.now()}-${Math.random()}`;
      setUploads((prev) => [
        { id: tempId, name: file.name, size: file.size, progress: 0, status: 'uploading' },
        ...prev,
      ]);

      try {
        await uploadSingleFile(file, (percent) => {
          setUploads((prev) =>
            prev.map((u) => (u.id === tempId ? { ...u, progress: percent } : u))
          );
        });
        setUploads((prev) =>
          prev.map((u) => (u.id === tempId ? { ...u, progress: 100, status: 'done' } : u))
        );
        await loadFiles();
        if (onStorageChange) onStorageChange();
      } catch (err) {
        setUploads((prev) =>
          prev.map((u) =>
            u.id === tempId ? { ...u, status: 'error', error: err.message } : u
          )
        );
      }
    }
  }

  // Handle drag-and-drop file drop event
  function handleDrop(e) {
    e.preventDefault();
    setIsDragging(false);
    handleFilesSelected(e.dataTransfer.files);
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
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        className={`cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center transition ${
          isDragging
            ? 'border-indigo-400 bg-indigo-500/10'
            : 'border-slate-700 bg-slate-900/40 hover:border-slate-600 hover:bg-slate-900/70'
        }`}
      >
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
        <UploadCloud className="h-10 w-10 text-indigo-400 mx-auto mb-3" />
        <p className="text-sm font-medium text-white">
          Drag and drop files here, or click to browse
        </p>
        <p className="text-xs text-slate-400 mt-1">
          Images, videos, audio, documents & archives supported (up to 5 GB per file)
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
            <div key={u.id} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-200 truncate max-w-xs">{u.name}</span>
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
                      ? 'Uploaded'
                      : `${u.progress}%`}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    u.status === 'error'
                      ? 'bg-rose-500'
                      : u.status === 'done'
                        ? 'bg-emerald-500'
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
                className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-slate-800/40 transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-9 w-9 rounded-lg bg-slate-800 flex items-center justify-center shrink-0">
                    <CategoryIcon category={file.category} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-white truncate">
                      {file.originalName}
                    </div>
                    <div className="text-xs text-slate-400">
                      {formatBytes(file.sizeBytes)} •{' '}
                      <span className="capitalize">{file.category}</span> •{' '}
                      {new Date(file.createdAt).toLocaleDateString()}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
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
    </div>
  );
}
