import crypto from 'crypto';
import fs from 'fs';
import { pipeline } from 'stream/promises';
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateBucketCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from './env.js';

let s3Client = null;

// Lazily create and return the shared S3/MinIO client
export function getS3Client() {
  if (!s3Client) {
    s3Client = new S3Client({
      endpoint: env.s3Endpoint,
      region: env.s3Region,
      forcePathStyle: env.s3ForcePathStyle,
      credentials: {
        accessKeyId: env.s3AccessKey,
        secretAccessKey: env.s3SecretKey,
      },
    });
  }
  return s3Client;
}

// Check if the configured S3 bucket exists, and create it if missing
export async function ensureBucketExists() {
  const client = getS3Client();
  try {
    await client.send(new HeadBucketCommand({ Bucket: env.s3Bucket }));
  } catch (err) {
    const status = err?.$metadata?.httpStatusCode;
    if (status === 404 || err?.name === 'NotFound' || err?.name === 'NoSuchBucket') {
      await client.send(new CreateBucketCommand({ Bucket: env.s3Bucket }));
      console.log(`Created S3 bucket: ${env.s3Bucket}`);
      return;
    }
    throw err;
  }
}

// Build a unique, collision-free S3 object key for a user's uploaded file
export function buildStorageKey(userId, sanitizedName) {
  const uniqueId = crypto.randomUUID();
  return `uploads/${userId}/${uniqueId}-${sanitizedName}`;
}

// Create a time-limited pre-signed URL so the browser can upload directly to S3/MinIO
export async function createPresignedUploadUrl(storageKey, mimeType, expiresIn = 900) {
  const command = new PutObjectCommand({
    Bucket: env.s3Bucket,
    Key: storageKey,
    ContentType: mimeType,
  });
  return getSignedUrl(getS3Client(), command, { expiresIn });
}

// Create a time-limited pre-signed URL for downloading (attachment) or previewing (inline)
export async function createPresignedDownloadUrl(
  storageKey,
  filename,
  expiresIn = 900,
  inline = false
) {
  const disposition = inline ? 'inline' : 'attachment';
  const command = new GetObjectCommand({
    Bucket: env.s3Bucket,
    Key: storageKey,
    ResponseContentDisposition: `${disposition}; filename="${filename}"`,
  });
  return getSignedUrl(getS3Client(), command, { expiresIn });
}

// Check if an object exists in S3/MinIO and return its metadata (like ContentLength)
export async function headStorageObject(storageKey) {
  const command = new HeadObjectCommand({
    Bucket: env.s3Bucket,
    Key: storageKey,
  });
  return getS3Client().send(command);
}

// Delete an object from S3/MinIO by its storage key
export async function deleteStorageObject(storageKey) {
  const command = new DeleteObjectCommand({
    Bucket: env.s3Bucket,
    Key: storageKey,
  });
  return getS3Client().send(command);
}

// Download an object from S3/MinIO into a Node Buffer (used by image compression worker)
export async function downloadStorageBuffer(storageKey) {
  const command = new GetObjectCommand({
    Bucket: env.s3Bucket,
    Key: storageKey,
  });
  const res = await getS3Client().send(command);
  const bytes = await res.Body.transformToByteArray();
  return Buffer.from(bytes);
}

// Upload a Node Buffer directly to S3/MinIO
export async function uploadStorageBuffer(storageKey, buffer, mimeType) {
  const command = new PutObjectCommand({
    Bucket: env.s3Bucket,
    Key: storageKey,
    Body: buffer,
    ContentType: mimeType,
  });
  return getS3Client().send(command);
}

// Stream an object from S3/MinIO directly to a local temp file without buffering in RAM
export async function downloadStorageToFile(storageKey, localPath) {
  const command = new GetObjectCommand({
    Bucket: env.s3Bucket,
    Key: storageKey,
  });
  const res = await getS3Client().send(command);
  await pipeline(res.Body, fs.createWriteStream(localPath));
}

// Stream a local file directly up to S3/MinIO
export async function uploadFileToStorage(storageKey, localPath, mimeType) {
  const stat = await fs.promises.stat(localPath);
  const command = new PutObjectCommand({
    Bucket: env.s3Bucket,
    Key: storageKey,
    Body: fs.createReadStream(localPath),
    ContentLength: stat.size,
    ContentType: mimeType,
  });
  return getS3Client().send(command);
}

// Start a new S3/MinIO multipart upload and return its UploadId
export async function createMultipartUpload(storageKey, mimeType) {
  const command = new CreateMultipartUploadCommand({
    Bucket: env.s3Bucket,
    Key: storageKey,
    ContentType: mimeType,
  });
  const res = await getS3Client().send(command);
  return res.UploadId;
}

// Create a pre-signed URL for uploading a single chunk (partNumber starts at 1)
export async function createPresignedPartUrl(
  storageKey,
  uploadId,
  partNumber,
  expiresIn = 900
) {
  const command = new UploadPartCommand({
    Bucket: env.s3Bucket,
    Key: storageKey,
    UploadId: uploadId,
    PartNumber: partNumber,
  });
  return getSignedUrl(getS3Client(), command, { expiresIn });
}

// Finalize a multipart upload on S3/MinIO by combining all uploaded parts in order
export async function completeMultipartUpload(storageKey, uploadId, parts) {
  const sortedParts = [...parts]
    .sort((a, b) => a.partNumber - b.partNumber)
    .map((p) => ({ PartNumber: p.partNumber, ETag: p.eTag }));

  const command = new CompleteMultipartUploadCommand({
    Bucket: env.s3Bucket,
    Key: storageKey,
    UploadId: uploadId,
    MultipartUpload: { Parts: sortedParts },
  });
  return getS3Client().send(command);
}

// Cancel an incomplete multipart upload on S3/MinIO and free its uploaded parts
export async function abortMultipartUpload(storageKey, uploadId) {
  const command = new AbortMultipartUploadCommand({
    Bucket: env.s3Bucket,
    Key: storageKey,
    UploadId: uploadId,
  });
  return getS3Client().send(command);
}
