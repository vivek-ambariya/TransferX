import mongoose from 'mongoose';

const uploadedPartSchema = new mongoose.Schema(
  {
    partNumber: { type: Number, required: true, min: 1 },
    eTag: { type: String, required: true },
  },
  { _id: false }
);

const uploadSessionSchema = new mongoose.Schema(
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
    },
    storageKey: {
      type: String,
      required: true,
    },
    uploadId: {
      type: String,
      required: true,
    },
    filename: {
      type: String,
      required: true,
    },
    mimeType: {
      type: String,
      required: true,
    },
    sizeBytes: {
      type: Number,
      required: true,
      min: 1,
    },
    partSizeBytes: {
      type: Number,
      required: true,
      default: 10 * 1024 * 1024, // 10 MB
    },
    totalParts: {
      type: Number,
      required: true,
      min: 1,
    },
    fingerprint: {
      type: String,
      default: '',
      index: true,
    },
    uploadedParts: {
      type: [uploadedPartSchema],
      default: [],
    },
    status: {
      type: String,
      enum: ['active', 'completed', 'aborted'],
      default: 'active',
      index: true,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: true,
    },
  },
  { timestamps: true }
);

// Return a clean upload session object for API responses
uploadSessionSchema.methods.toPublicJSON = function toPublicJSON() {
  return {
    id: this._id.toString(),
    fileId: this.fileId.toString(),
    filename: this.filename,
    mimeType: this.mimeType,
    sizeBytes: this.sizeBytes,
    partSizeBytes: this.partSizeBytes,
    totalParts: this.totalParts,
    fingerprint: this.fingerprint,
    uploadedParts: this.uploadedParts,
    status: this.status,
    expiresAt: this.expiresAt,
    createdAt: this.createdAt,
  };
};

export const UploadSession = mongoose.model('UploadSession', uploadSessionSchema);
