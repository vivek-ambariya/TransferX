import crypto from 'crypto';
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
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

// Create a time-limited pre-signed URL for downloading a file as an attachment
export async function createPresignedDownloadUrl(storageKey, filename, expiresIn = 900) {
  const command = new GetObjectCommand({
    Bucket: env.s3Bucket,
    Key: storageKey,
    ResponseContentDisposition: `attachment; filename="${filename}"`,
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
