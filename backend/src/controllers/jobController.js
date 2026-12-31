import mongoose from 'mongoose';
import { File } from '../models/File.js';
import { ProcessingJob } from '../models/ProcessingJob.js';
import { enqueueCompressionJob } from '../queues/compressionQueue.js';

const SUPPORTED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

// Check if a file is a supported image by MIME type or .heic/.heif extension
function isSupportedImageFile(file) {
  const mime = (file.mimeType || '').toLowerCase();
  if (SUPPORTED_IMAGE_MIMES.has(mime)) return true;
  const name = (file.originalName || '').toLowerCase();
  return name.endsWith('.heic') || name.endsWith('.heif');
}

// Queue one or more image compression jobs into BullMQ/Redis
export async function compressImages(req, res, next) {
  try {
    const {
      fileIds,
      preset = 'balanced',
      quality,
      format = 'original',
      keepOriginal = false,
    } = req.body;

    if (!Array.isArray(fileIds) || fileIds.length === 0) {
      return res.status(400).json({ error: 'Select at least one image to compress' });
    }

    const validIds = fileIds.filter((id) => mongoose.Types.ObjectId.isValid(id));
    if (validIds.length !== fileIds.length) {
      return res.status(400).json({ error: 'Invalid file ID in selection' });
    }

    const files = await File.find({
      _id: { $in: validIds },
      ownerId: req.user._id,
      uploadStatus: 'ready',
    });

    if (files.length !== validIds.length) {
      return res.status(404).json({ error: 'One or more selected images were not found' });
    }

    const unsupported = files.find((f) => !isSupportedImageFile(f));
    if (unsupported) {
      return res.status(400).json({
        error: `Unsupported image type for ${unsupported.originalName}. Use JPG, PNG, WebP, or HEIC.`,
      });
    }

    // Apply Fastest Download vs Best Quality presets if custom quality wasn't specified
    let chosenQuality = Number(quality);
    let chosenFormat = format;
    if (!Number.isFinite(chosenQuality)) {
      if (preset === 'fastest') {
        chosenQuality = 65;
        if (format === 'original') chosenFormat = 'webp';
      } else if (preset === 'quality') {
        chosenQuality = 90;
      } else {
        chosenQuality = 78;
      }
    }

    const createdJobs = [];
    for (const file of files) {
      const jobDoc = await ProcessingJob.create({
        ownerId: req.user._id,
        fileId: file._id,
        type: 'image-compress',
        options: {
          preset,
          quality: Math.min(100, Math.max(10, chosenQuality)),
          format: chosenFormat,
          keepOriginal: Boolean(keepOriginal),
        },
      });
      await enqueueCompressionJob(jobDoc);
      createdJobs.push(jobDoc.toPublicJSON());
    }

    res.status(202).json({ jobs: createdJobs });
  } catch (err) {
    next(err);
  }
}

// Queue a video file for background FFmpeg compression into BullMQ/Redis
export async function compressVideo(req, res, next) {
  try {
    const {
      fileId,
      preset = 'balanced',
      resolution = '720p',
      format = 'mp4',
      keepOriginal = false,
    } = req.body;

    if (!fileId || !mongoose.Types.ObjectId.isValid(fileId)) {
      return res.status(400).json({ error: 'Valid video fileId is required' });
    }

    const file = await File.findOne({
      _id: fileId,
      ownerId: req.user._id,
      uploadStatus: 'ready',
    });

    if (!file) {
      return res.status(404).json({ error: 'Video file not found' });
    }

    if (file.category !== 'video') {
      return res.status(400).json({ error: 'Selected file is not a video' });
    }

    const allowedResolutions = new Set(['480p', '720p', '1080p', 'original']);
    const cleanResolution = allowedResolutions.has(resolution) ? resolution : '720p';
    const cleanFormat = format === 'webm' ? 'webm' : 'mp4';

    const jobDoc = await ProcessingJob.create({
      ownerId: req.user._id,
      fileId: file._id,
      type: 'video-compress',
      options: {
        preset,
        resolution: cleanResolution,
        format: cleanFormat,
        keepOriginal: Boolean(keepOriginal),
      },
    });

    await enqueueCompressionJob(jobDoc);
    res.status(202).json({ job: jobDoc.toPublicJSON() });
  } catch (err) {
    next(err);
  }
}

// Queue a PDF document for background compression into BullMQ/Redis
export async function compressPdf(req, res, next) {
  try {
    const { fileId, preset = 'fastest', keepOriginal = false } = req.body;

    if (!fileId || !mongoose.Types.ObjectId.isValid(fileId)) {
      return res.status(400).json({ error: 'Valid PDF fileId is required' });
    }

    const file = await File.findOne({
      _id: fileId,
      ownerId: req.user._id,
      uploadStatus: 'ready',
    });

    if (!file) {
      return res.status(404).json({ error: 'PDF file not found' });
    }

    if (file.mimeType.toLowerCase() !== 'application/pdf') {
      return res.status(400).json({ error: 'Selected file is not a PDF' });
    }

    const jobDoc = await ProcessingJob.create({
      ownerId: req.user._id,
      fileId: file._id,
      type: 'pdf-compress',
      options: {
        preset,
        keepOriginal: Boolean(keepOriginal),
      },
    });

    await enqueueCompressionJob(jobDoc);
    res.status(202).json({ job: jobDoc.toPublicJSON() });
  } catch (err) {
    next(err);
  }
}

// List the logged-in user's recent compression jobs
export async function listJobs(req, res, next) {
  try {
    const jobs = await ProcessingJob.find({ ownerId: req.user._id })
      .populate('fileId', 'originalName category sizeBytes')
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    res.json({
      jobs: jobs.map((j) => ({
        id: j._id.toString(),
        fileId: j.fileId?._id?.toString() || j.fileId?.toString(),
        filename: j.fileId?.originalName || 'Deleted file',
        category: j.fileId?.category || 'other',
        type: j.type,
        status: j.status,
        progress: j.progress,
        options: j.options,
        result: j.result,
        errorMessage: j.errorMessage,
        createdAt: j.createdAt,
        updatedAt: j.updatedAt,
      })),
    });
  } catch (err) {
    next(err);
  }
}

// Get status and progress of a single processing job owned by the user
export async function getJob(req, res, next) {
  try {
    const { jobId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(jobId)) {
      return res.status(400).json({ error: 'Invalid job ID' });
    }

    const job = await ProcessingJob.findOne({
      _id: jobId,
      ownerId: req.user._id,
    });

    if (!job) {
      return res.status(404).json({ error: 'Processing job not found' });
    }

    res.json({ job: job.toPublicJSON() });
  } catch (err) {
    next(err);
  }
}
