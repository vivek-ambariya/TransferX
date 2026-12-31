import { Download, X } from "lucide-react";

// Check whether a file MIME type (or file object) can be previewed inline in the browser
export function isPreviewable(input = "") {
  const mime = (typeof input === "string" ? input : input?.mimeType || "").toLowerCase();
  return (
    mime.startsWith("image/") ||
    mime.startsWith("video/") ||
    mime.startsWith("audio/") ||
    mime === "application/pdf" ||
    mime.startsWith("text/")
  );
}

// Modal to stream and preview images, videos, audio, PDFs, or text before downloading
export function PreviewModal({ file, previewUrl, onClose, onDownload }) {
  const mime = (file?.mimeType || "").toLowerCase();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="cb-float flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl">
        <div className="flex items-center justify-between gap-4 border-b border-[var(--cb-line)] px-5 py-3.5">
          <div className="truncate text-sm font-semibold">{file.originalName}</div>
          <div className="flex shrink-0 items-center gap-2">
            {onDownload && (
              <button
                type="button"
                onClick={onDownload}
                className="cb-btn cb-btn-ink cb-btn-sm"
              >
                <Download size={14} />
                Download
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="cb-btn-ghost grid h-8 w-8 place-items-center rounded-full"
              aria-label="Close preview"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="cb-well flex min-h-[300px] flex-1 items-center justify-center overflow-auto p-4">
          {mime.startsWith("image/") ? (
            <img
              src={previewUrl}
              alt={file.originalName}
              className="max-h-[75vh] max-w-full rounded-2xl object-contain"
            />
          ) : mime.startsWith("video/") ? (
            <video
              src={previewUrl}
              controls
              autoPlay
              playsInline
              className="max-h-[75vh] w-full rounded-2xl bg-black"
            />
          ) : mime.startsWith("audio/") ? (
            <audio src={previewUrl} controls autoPlay className="w-full max-w-md" />
          ) : mime === "application/pdf" || mime.startsWith("text/") ? (
            <iframe
              src={previewUrl}
              title={file.originalName}
              className="h-[72vh] w-full rounded-2xl bg-white"
            />
          ) : (
            <div className="space-y-3 text-center">
              <p className="cb-muted text-sm">
                Inline preview is not supported for this file type.
              </p>
              {onDownload && (
                <button type="button" onClick={onDownload} className="cb-btn cb-btn-ink">
                  <Download size={15} />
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
export default PreviewModal;
