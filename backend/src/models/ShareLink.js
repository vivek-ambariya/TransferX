import mongoose from 'mongoose';

const shareLinkSchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    token: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    fileIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'File',
        required: true,
      },
    ],
    passwordHash: {
      type: String,
      default: null,
      select: false,
    },
    expiresAt: {
      type: Date,
      default: null,
    },
    maxDownloads: {
      type: Number,
      default: null,
      min: 1,
    },
    downloadCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

// Return a safe share link object without exposing passwordHash
shareLinkSchema.methods.toPublicJSON = function toPublicJSON() {
  return {
    id: this._id.toString(),
    token: this.token,
    fileIds: this.fileIds.map((f) => (f._id ? f._id.toString() : f.toString())),
    hasPassword: Boolean(this.passwordHash),
    expiresAt: this.expiresAt,
    maxDownloads: this.maxDownloads,
    downloadCount: this.downloadCount,
    isActive: this.isActive,
    createdAt: this.createdAt,
  };
};

export const ShareLink = mongoose.model('ShareLink', shareLinkSchema);
