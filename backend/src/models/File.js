import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { MAX_FILE_SIZE_BYTES } from '../utils/fileValidation.js';

const fileSchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    originalName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255,
    },
    mimeType: {
      type: String,
      required: true,
      trim: true,
    },
    category: {
      type: String,
      enum: ['image', 'video', 'audio', 'document', 'archive', 'other'],
      default: 'other',
    },
    sizeBytes: {
      type: Number,
      required: true,
      min: 1,
      max: MAX_FILE_SIZE_BYTES,
    },
    storageKey: {
      type: String,
      required: true,
      unique: true,
    },
    compressed: {
      isCompressed: { type: Boolean, default: false },
      originalSizeBytes: { type: Number, default: null },
      originalStorageKey: { type: String, default: null },
    },
    uploadStatus: {
      type: String,
      enum: ['pending', 'ready'],
      default: 'ready',
    },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + env.fileRetentionHours * 60 * 60 * 1000),
      index: true,
    },
  },
  { timestamps: true }
);

fileSchema.index({ ownerId: 1, createdAt: -1 });

// Return a clean file object for API responses
fileSchema.methods.toPublicJSON = function toPublicJSON() {
  return {
    id: this._id.toString(),
    ownerId: this.ownerId.toString(),
    originalName: this.originalName,
    mimeType: this.mimeType,
    category: this.category,
    sizeBytes: this.sizeBytes,
    storageKey: this.storageKey,
    compressed: this.compressed,
    uploadStatus: this.uploadStatus,
    expiresAt: this.expiresAt,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export const File = mongoose.model('File', fileSchema);
