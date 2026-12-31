import { useEffect, useState } from "react";
import JSZip from "jszip";
import { Download, Presentation, X } from "lucide-react";

const PPTX_MIME =
  "application/vnd.openxmlformats-officedocument.presentationml.presentation";

// Check whether a file is a PowerPoint PPTX presentation
function isPptxFile(input) {
  if (!input) return false;
  const mime = (typeof input === "string" ? input : input.mimeType || "").toLowerCase();
  const name = (typeof input === "string" ? "" : input.originalName || "").toLowerCase();
  return mime === PPTX_MIME || name.endsWith(".pptx");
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
    isPptxFile(input)
  );
}

// Extract ordered slide paragraphs from a .pptx ZIP buffer
async function parsePptxSlides(arrayBuffer) {
  const zip = await JSZip.loadAsync(arrayBuffer);
  const slidePaths = Object.keys(zip.files)
    .filter((p) => /^ppt\/slides\/slide\d+\.xml$/i.test(p))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
      const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
      return na - nb;
    });

  const parser = new DOMParser();
  const slides = [];

  for (const slidePath of slidePaths) {
    const xmlText = await zip.files[slidePath].async("text");
    const doc = parser.parseFromString(xmlText, "application/xml");
    const paragraphs = Array.from(doc.getElementsByTagName("a:p"))
      .map((p) =>
        Array.from(p.getElementsByTagName("a:t"))
          .map((t) => t.textContent || "")
          .join("")
          .trim()
      )
      .filter(Boolean);

    slides.push({
      number: Number(slidePath.match(/slide(\d+)\.xml/i)?.[1] || slides.length + 1),
      lines: paragraphs,
    });
  }

  return slides;
}

// Modal to stream and preview images, videos, audio, PDFs, text, or PPTX slides before downloading
export function PreviewModal({ file, previewUrl, onClose, onDownload }) {
  const mime = (file?.mimeType || "").toLowerCase();
  const pptx = isPptxFile(file);

  const [slides, setSlides] = useState([]);
  const [pptxLoading, setPptxLoading] = useState(false);
  const [pptxError, setPptxError] = useState("");

  useEffect(() => {
    if (!pptx || !previewUrl) return undefined;
    let cancelled = false;
    setPptxLoading(true);
    setPptxError("");

    fetch(previewUrl)
      .then((res) => {
        if (!res.ok) throw new Error("Failed to load presentation for preview");
        return res.arrayBuffer();
      })
      .then((buf) => parsePptxSlides(buf))
      .then((parsed) => {
        if (!cancelled) setSlides(parsed);
      })
      .catch((err) => {
        if (!cancelled) setPptxError(err.message);
      })
      .finally(() => {
        if (!cancelled) setPptxLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [pptx, previewUrl]);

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

        <div className="cb-well flex min-h-[320px] flex-1 items-center justify-center overflow-auto p-4">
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
          ) : pptx ? (
            <div className="w-full max-w-2xl space-y-3 self-start">
              {pptxLoading ? (
                <p className="cb-faint py-12 text-center text-sm">
                  Loading presentation slides…
                </p>
              ) : pptxError ? (
                <p className="py-12 text-center text-sm font-semibold text-[var(--cb-down)]">
                  {pptxError}
                </p>
              ) : slides.length === 0 ? (
                <p className="cb-faint py-12 text-center text-sm">
                  No readable slide text found in this presentation.
                </p>
              ) : (
                slides.map((slide) => (
                  <div key={slide.number} className="cb-pane space-y-2 p-5">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider cb-faint">
                      <Presentation size={14} /> Slide {slide.number}
                    </div>
                    {slide.lines.length === 0 ? (
                      <p className="cb-faint text-xs italic">(Visual / empty slide)</p>
                    ) : (
                      <div className="space-y-1.5">
                        {slide.lines.map((line, idx) => (
                          <p
                            key={idx}
                            className={
                              idx === 0
                                ? "text-base font-semibold"
                                : "cb-muted text-sm"
                            }
                          >
                            {line}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                ))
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
