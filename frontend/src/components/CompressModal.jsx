import { useState } from 'react';
import { Sliders, Sparkles, X, Zap } from 'lucide-react';
import { compressImages, compressPdf, compressVideo } from '../lib/jobsApi.js';

// Modal to configure image (Sharp), video (FFmpeg), or PDF compression presets and options
export function CompressModal({ file, onClose, onQueued }) {
  const isVideo = file.category === 'video';
  const isPdf = file.mimeType === 'application/pdf';

  const [preset, setPreset] = useState('fastest');
  const [format, setFormat] = useState(isVideo ? 'mp4' : 'webp');
  const [quality, setQuality] = useState(65);
  const [resolution, setResolution] = useState('480p');
  const [keepOriginal, setKeepOriginal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Apply Fastest Download or Best Quality preset defaults for image or video
  function selectPreset(nextPreset) {
    setPreset(nextPreset);
    if (isVideo) {
      if (nextPreset === 'fastest') {
        setResolution('480p');
        setFormat('mp4');
      } else if (nextPreset === 'quality') {
        setResolution('1080p');
        setFormat('mp4');
      }
    } else {
      if (nextPreset === 'fastest') {
        setFormat('webp');
        setQuality(65);
      } else if (nextPreset === 'quality') {
        setFormat('original');
        setQuality(90);
      }
    }
  }

  // Enqueue the image or video compression job on the backend
  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (isPdf) {
        const data = await compressPdf({
          fileId: file.id,
          preset: preset === 'custom' ? 'fastest' : preset,
          keepOriginal,
        });
        if (onQueued) onQueued([data.job]);
      } else if (isVideo) {
        const data = await compressVideo({
          fileId: file.id,
          preset: preset === 'custom' ? 'balanced' : preset,
          resolution,
          format,
          keepOriginal,
        });
        if (onQueued) onQueued([data.job]);
      } else {
        const data = await compressImages({
          fileIds: [file.id],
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Sliders className="h-5 w-5 text-indigo-400" />
            <h2 className="text-lg font-semibold text-white">
              Compress {isPdf ? 'PDF' : isVideo ? 'Video' : 'Image'}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-xs text-slate-400 mb-4 truncate">
          File: <span className="text-slate-200 font-medium">{file.originalName}</span>
        </p>

        {error && (
          <div className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => selectPreset('fastest')}
              className={`rounded-xl border p-3 text-left transition ${
                preset === 'fastest'
                  ? 'border-indigo-500 bg-indigo-500/10'
                  : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <Zap className="h-3.5 w-3.5 text-amber-400" />
                Fastest Download
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                {isPdf
                  ? 'Object streams + strip metadata'
                  : isVideo
                    ? '480p • MP4 Faststart'
                    : 'WebP • 65% quality'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => selectPreset('quality')}
              className={`rounded-xl border p-3 text-left transition ${
                preset === 'quality'
                  ? 'border-indigo-500 bg-indigo-500/10'
                  : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <Sparkles className="h-3.5 w-3.5 text-sky-400" />
                Best Quality
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                {isPdf
                  ? 'Object streams • Keep metadata'
                  : isVideo
                    ? '1080p • High bitrate'
                    : 'Original format • 90%'}
              </div>
            </button>
          </div>

          {isPdf ? null : isVideo ? (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Resolution</label>
                <select
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                >
                  <option value="480p">480p (Smallest)</option>
                  <option value="720p">720p (Balanced)</option>
                  <option value="1080p">1080p (High)</option>
                  <option value="original">Keep Original</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Format</label>
                <select
                  value={format}
                  onChange={(e) => setFormat(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                >
                  <option value="mp4">MP4 (H.264)</option>
                  <option value="webm">WebM (VP9)</option>
                </select>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Output format</label>
                <select
                  value={format}
                  onChange={(e) => {
                    setPreset('custom');
                    setFormat(e.target.value);
                  }}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                >
                  <option value="webp">WebP (Smallest)</option>
                  <option value="jpeg">JPEG</option>
                  <option value="png">PNG</option>
                  <option value="original">Keep format</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Quality ({quality}%)
                </label>
                <input
                  type="range"
                  min="10"
                  max="100"
                  value={quality}
                  onChange={(e) => {
                    setPreset('custom');
                    setQuality(Number(e.target.value));
                  }}
                  className="w-full mt-2 accent-indigo-500"
                />
              </div>
            </div>
          )}

          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={keepOriginal}
              onChange={(e) => setKeepOriginal(e.target.checked)}
              className="rounded border-slate-700 bg-slate-950 text-indigo-600"
            />
            Keep original file in storage (unchecked replaces original)
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-4 py-2.5 text-sm font-medium text-white transition"
          >
            {submitting ? 'Queuing job...' : 'Start Compression'}
          </button>
        </form>
      </div>
    </div>
  );
}
