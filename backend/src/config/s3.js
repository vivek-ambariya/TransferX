import crypto from 'crypto';
import {
  CreateBucketCommand,
  HeadBucketCommand,
  S3Client,
} from '@aws-sdk/client-s3';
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
