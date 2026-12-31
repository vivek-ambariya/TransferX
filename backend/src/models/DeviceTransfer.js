import mongoose from 'mongoose';

const deviceTransferSchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    sessionCode: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    pin: {
      type: String,
      required: true,
      index: true,
    },
    pairedDeviceAgent: {
      type: String,
      default: null,
    },
    pairedAt: {
      type: Date,
      default: null,
    },
    transferredFileIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'File',
      },
    ],
    status: {
      type: String,
      enum: ['waiting', 'paired', 'closed'],
      default: 'waiting',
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

// Return a clean cross-device transfer session object for API responses
deviceTransferSchema.methods.toPublicJSON = function toPublicJSON() {
  return {
    id: this._id.toString(),
    sessionCode: this.sessionCode,
    pin: this.pin,
    status: this.status,
    pairedDeviceAgent: this.pairedDeviceAgent,
    pairedAt: this.pairedAt,
    transferredFileIds: (this.transferredFileIds || []).map((f) =>
      f._id ? f._id.toString() : f.toString()
    ),
    expiresAt: this.expiresAt,
    createdAt: this.createdAt,
  };
};

export const DeviceTransfer = mongoose.model('DeviceTransfer', deviceTransferSchema);
