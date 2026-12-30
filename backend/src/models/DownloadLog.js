import mongoose from 'mongoose';

const downloadLogSchema = new mongoose.Schema(
  {
    shareLinkId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ShareLink',
      required: true,
      index: true,
    },
    fileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'File',
      required: true,
    },
    ipAddress: {
      type: String,
      default: '',
    },
    userAgent: {
      type: String,
      default: 'Unknown',
    },
  },
  { timestamps: true }
);

export const DownloadLog = mongoose.model('DownloadLog', downloadLogSchema);
