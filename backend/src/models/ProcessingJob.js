import mongoose from 'mongoose';

const processingJobSchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    fileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'File',
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: ['image-compress', 'video-compress', 'pdf-compress'],
      required: true,
    },
    status: {
      type: String,
      enum: ['queued', 'processing', 'completed', 'failed'],
      default: 'queued',
      index: true,
    },
    progress: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    options: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    result: {
      originalSizeBytes: { type: Number, default: null },
      compressedSizeBytes: { type: Number, default: null },
      outputKey: { type: String, default: null },
      savedPercent: { type: Number, default: null },
    },
    errorMessage: {
      type: String,
      default: null,
    },
    bullJobId: {
      type: String,
      default: null,
    },
  },
  { timestamps: true }
);

processingJobSchema.index({ ownerId: 1, createdAt: -1 });

// Return a clean processing job object for API responses
processingJobSchema.methods.toPublicJSON = function toPublicJSON() {
  return {
    id: this._id.toString(),
    ownerId: this.ownerId.toString(),
    fileId: this.fileId.toString(),
    type: this.type,
    status: this.status,
    progress: this.progress,
    options: this.options,
    result: this.result,
    errorMessage: this.errorMessage,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export const ProcessingJob = mongoose.model('ProcessingJob', processingJobSchema);
