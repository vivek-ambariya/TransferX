import { useState } from "react";
import { Sliders, Sparkles, X, Zap } from "lucide-react";
import { getFileId } from "../lib/filesApi.js";
import { compressImages, compressPdf, compressVideo } from "../lib/jobsApi.js";

// Modal to configure image (Sharp), video (FFmpeg), or PDF compression presets and options
export function CompressModal({ files, onClose, onQueued }) {
  const singleFile = files.length === 1 ? files[0] : null;
  const isVideo = singleFile?.category === "video";
  const isPdf = singleFile?.mimeType === "application/pdf";

  const [preset, setPreset] = useState("fastest");
  const [format, setFormat] = useState(isVideo ? "mp4" : "webp");
  const [quality, setQuality] = useState(65);
  const [resolution, setResolution] = useState("480p");
  const [keepOriginal, setKeepOriginal] = useState(files.length > 1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  // Apply Fastest Download or Best Quality preset defaults for image or video
  function selectPreset(nextPreset) {
    setPreset(nextPreset);
    if (isVideo) {
      if (nextPreset === "fastest") {
        setResolution("480p");
        setFormat("mp4");
      } else if (nextPreset === "quality") {
        setResolution("1080p");
        setFormat("mp4");
      }
    } else {
      if (nextPreset === "fastest") {
        setFormat("webp");
        setQuality(65);
      } else if (nextPreset === "quality") {
        setFormat("original");
        setQuality(90);
      }
    }
  }

  // Enqueue the image, video, or PDF compression job on the backend
  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      if (isPdf) {
        const data = await compressPdf({
          fileId: getFileId(singleFile),
          preset: preset === "custom" ? "fastest" : preset,
          keepOriginal,
        });
        if (onQueued) onQueued([data.job]);
      } else if (isVideo) {
        const data = await compressVideo({
          fileId: getFileId(singleFile),
          preset: preset === "custom" ? "balanced" : preset,
          resolution,
          format,
          keepOriginal,
        });
        if (onQueued) onQueued([data.job]);
      } else {
        const data = await compressImages({
          fileIds: files.map(getFileId),
          preset,
          quality: Number(quality),
          format,
          keepOriginal,
        });
        if (onQueued) onQueued(data.jobs);
      }
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="cb-float max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-3xl p-6">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sliders size={18} className="text-[var(--cb-primary)]" />
            <h2 className="text-[17px] font-semibold">
              {singleFile
                ? `Compress ${isPdf ? "PDF" : isVideo ? "Video" : "Image"}`
                : `Compress ${files.length} Images`}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cb-btn-ghost grid h-8 w-8 place-items-center rounded-full"
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <p className="cb-faint mb-4 max-h-24 overflow-y-auto break-all text-xs">
          {singleFile ? "File" : "Files"}: <span className="font-semibold text-[var(--cb-text)]">{files.map((file) => file.originalName).join(", ")}</span>
        </p>

        {error && (
          <div className="mb-4 rounded-2xl border border-[var(--cb-down)] bg-[var(--cb-down-soft)] px-3 py-2 text-xs font-semibold text-[var(--cb-down)]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Presets */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => selectPreset("fastest")}
              className={`rounded-2xl p-3 text-left transition ${
                preset === "fastest"
                  ? "bg-[var(--cb-pill)] text-[var(--cb-on-pill)]"
                  : "cb-well hover:bg-[var(--cb-glass-2)]"
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <Zap size={14} /> Fastest Download
              </div>
              <p className="mt-1 text-[11px] opacity-75">Smallest size &amp; quickest transfer</p>
            </button>

            <button
              type="button"
              onClick={() => selectPreset("quality")}
              className={`rounded-2xl p-3 text-left transition ${
                preset === "quality"
                  ? "bg-[var(--cb-pill)] text-[var(--cb-on-pill)]"
                  : "cb-well hover:bg-[var(--cb-glass-2)]"
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <Sparkles size={14} /> Best Quality
              </div>
              <p className="mt-1 text-[11px] opacity-75">Crisp detail with smart savings</p>
            </button>
          </div>

          {!isPdf && isVideo && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="cb-muted mb-1.5 block text-xs font-semibold">
                  Resolution
                </label>
                <select
                  value={resolution}
                  onChange={(e) => {
                    setPreset("custom");
                    setResolution(e.target.value);
                  }}
                  className="cb-input"
                >
                  <option value="480p">480p (Fastest)</option>
                  <option value="720p">720p HD</option>
                  <option value="1080p">1080p Full HD</option>
                  <option value="original">Original</option>
                </select>
              </div>
              <div>
                <label className="cb-muted mb-1.5 block text-xs font-semibold">
                  Format
                </label>
                <select
                  value={format}
                  onChange={(e) => {
                    setPreset("custom");
                    setFormat(e.target.value);
                  }}
                  className="cb-input"
                >
                  <option value="mp4">MP4 (H.264)</option>
                  <option value="webm">WebM (VP9)</option>
                </select>
              </div>
            </div>
          )}

          {!isPdf && !isVideo && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="cb-muted mb-1.5 block text-xs font-semibold">
                  Output format
                </label>
                <select
                  value={format}
                  onChange={(e) => {
                    setPreset("custom");
                    setFormat(e.target.value);
                  }}
                  className="cb-input"
                >
                  <option value="webp">WebP (Smallest)</option>
                  <option value="jpeg">JPEG</option>
                  <option value="png">PNG</option>
                  <option value="original">Keep original</option>
                </select>
              </div>
              <div>
                <label className="cb-muted mb-1.5 block text-xs font-semibold">
                  Quality ({quality}%)
                </label>
                <input
                  type="range"
                  min={20}
                  max={95}
                  value={quality}
                  onChange={(e) => {
                    setPreset("custom");
                    setQuality(e.target.value);
                  }}
                  className="mt-2.5 w-full accent-[var(--cb-primary)]"
                />
              </div>
            </div>
          )}

          <label className="cb-muted flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={keepOriginal}
              onChange={(e) => setKeepOriginal(e.target.checked)}
              className="h-4 w-4 rounded accent-[var(--cb-primary)]"
            />
            {singleFile ? "Keep original file alongside compressed version" : "Keep original files"}
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="cb-btn cb-btn-sm">
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="cb-btn cb-btn-ink cb-btn-sm"
            >
              {submitting ? "Queuing…" : "Start Compression"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
export default CompressModal;
