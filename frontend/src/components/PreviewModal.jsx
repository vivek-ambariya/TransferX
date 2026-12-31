import { useEffect, useRef, useState } from "react";
import { init as initPptxPreview } from "pptx-preview";
import { renderAsync as renderDocx } from "docx-preview";
import { Download, Info, X } from "lucide-react";

const PPTX_MIME =
  "application/vnd.openxmlformats-officedocument.presentationml.presentation";
const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

// Check whether a file is a PowerPoint PPTX presentation
function isPptxFile(input) {
  if (!input) return false;
  const mime = (typeof input === "string" ? input : input.mimeType || "").toLowerCase();
  const name = (typeof input === "string" ? "" : input.originalName || "").toLowerCase();
  return mime === PPTX_MIME || name.endsWith(".pptx");
}

// Check whether a file is a Word DOCX document
function isDocxFile(input) {
  if (!input) return false;
  const mime = (typeof input === "string" ? input : input.mimeType || "").toLowerCase();
  const name = (typeof input === "string" ? "" : input.originalName || "").toLowerCase();
  return mime === DOCX_MIME || name.endsWith(".docx");
}

// Check whether a file MIME type or filename can be previewed inline in the browser
export function isPreviewable(input = "") {
  const mime = (typeof input === "string" ? input : input?.mimeType || "").toLowerCase();
  return (
    mime.startsWith("image/") ||
    mime.startsWith("video/") ||
    mime.startsWith("audio/") ||
    mime === "application/pdf" ||
    mime.startsWith("text/") ||
    isPptxFile(input) ||
    isDocxFile(input)
  );
}

// Modal to stream and preview images, videos, audio, PDFs, text, PPTX slides, or DOCX documents
export function PreviewModal({ file, previewUrl, onClose, onDownload }) {
  const mime = (file?.mimeType || "").toLowerCase();
  const pptx = isPptxFile(file);
  const docx = isDocxFile(file);

  const pptxContainerRef = useRef(null);
  const docxContainerRef = useRef(null);
  const [docLoading, setDocLoading] = useState(false);
  const [docError, setDocError] = useState("");

  useEffect(() => {
    if ((!pptx && !docx) || !previewUrl) return undefined;

    let cancelled = false;
    let previewer = null;
    setDocLoading(true);
    setDocError("");

    fetch(previewUrl)
      .then((res) => {
        if (!res.ok) throw new Error("Failed to load document for preview");
        return res.arrayBuffer();
      })
      .then(async (buf) => {
        if (cancelled) return;
        if (pptx && pptxContainerRef.current) {
          previewer = initPptxPreview(pptxContainerRef.current, {
            width: 960,
            height: 540,
            mode: "slide",
          });
          await previewer.preview(buf);
        } else if (docx && docxContainerRef.current) {
          docxContainerRef.current.innerHTML = "";
          await renderDocx(buf, docxContainerRef.current, undefined, {
            inWrapper: true,
            ignoreWidth: false,
          });
        }
      })
      .catch((err) => {
        if (!cancelled) setDocError(err.message);
      })
      .finally(() => {
        if (!cancelled) setDocLoading(false);
      });

    return () => {
      cancelled = true;
      try {
        previewer?.destroy();
      } catch {
        // ignore cleanup errors
      }
      if (pptxContainerRef.current) {
        pptxContainerRef.current.innerHTML = "";
      }
      if (docxContainerRef.current) {
        docxContainerRef.current.innerHTML = "";
      }
    };
  }, [pptx, docx, previewUrl]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="cb-float flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl">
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

        <div className="cb-well flex min-h-[340px] flex-1 items-center justify-center overflow-auto p-4">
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
          ) : pptx || docx ? (
            <div className="w-full self-start space-y-3">
              <div className="cb-pane mx-auto flex max-w-4xl items-center gap-2.5 px-4 py-2.5 text-xs cb-muted">
                <Info size={15} className="shrink-0 text-[var(--cb-primary)]" />
                <span>
                  Browser preview is an approximation — page layout, fonts, or formatting may
                  differ slightly from the original file. Download for exact formatting.
                </span>
              </div>
              {docLoading && (
                <p className="cb-faint py-8 text-center text-sm">
                  Rendering {pptx ? "presentation slides" : "document pages"}…
                </p>
              )}
              {docError && (
                <p className="py-8 text-center text-sm font-semibold text-[var(--cb-down)]">
                  {docError}
                </p>
              )}
              {pptx && (
                <div
                  ref={pptxContainerRef}
                  className="mx-auto w-full overflow-x-auto"
                  style={{ fontFamily: "Arial, sans-serif", lineHeight: "normal", color: "#111" }}
                />
              )}
              {docx && (
                <div
                  ref={docxContainerRef}
                  className="mx-auto w-full overflow-x-auto rounded-2xl"
                  style={{ color: "#111" }}
                />
              )}
            </div>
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
