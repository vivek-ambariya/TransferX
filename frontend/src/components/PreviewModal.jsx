import { Download, X } from 'lucide-react';

// Check whether a file MIME type can be previewed inline in the browser
export function isPreviewable(mimeType = '') {
  const mime = mimeType.toLowerCase();
  return (
    mime.startsWith('image/') ||
    mime.startsWith('video/') ||
    mime.startsWith('audio/') ||
    mime === 'application/pdf' ||
    mime.startsWith('text/')
  );
}

// Modal to stream and preview images, videos, audio, PDFs, or text before downloading
export function PreviewModal({ file, previewUrl, onClose, onDownload }) {
  const mime = (file?.mimeType || '').toLowerCase();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4 py-6">
      <div className="w-full max-w-4xl rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-800">
          <div className="text-sm font-medium text-white truncate">
            {file.originalName}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onDownload && (
              <button
                onClick={onDownload}
                className="flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3 py-1.5 text-xs font-medium text-white transition"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </button>
            )}
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-slate-950 flex items-center justify-center p-4 min-h-[300px]">
          {mime.startsWith('image/') ? (
            <img
              src={previewUrl}
              alt={file.originalName}
              className="max-h-[75vh] max-w-full rounded-lg object-contain"
            />
          ) : mime.startsWith('video/') ? (
            <video
              src={previewUrl}
              controls
              autoPlay
              playsInline
              className="max-h-[75vh] w-full rounded-lg bg-black"
            />
          ) : mime.startsWith('audio/') ? (
            <audio src={previewUrl} controls autoPlay className="w-full max-w-md" />
          ) : mime === 'application/pdf' || mime.startsWith('text/') ? (
            <iframe
              src={previewUrl}
              title={file.originalName}
              className="w-full h-[72vh] rounded-lg bg-white"
            />
          ) : (
            <div className="text-center space-y-3">
              <p className="text-sm text-slate-400">
                Inline preview is not supported for this file type.
              </p>
              {onDownload && (
                <button
                  onClick={onDownload}
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-sm font-medium text-white transition"
                >
                  <Download className="h-4 w-4" />
                  Download file
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
