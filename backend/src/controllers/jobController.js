import mongoose from 'mongoose';
import { ProcessingJob } from '../models/ProcessingJob.js';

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
