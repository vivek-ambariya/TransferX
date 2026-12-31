import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 5001),
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  mongodbUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/transferx',
  redisUrl: process.env.REDIS_URL || 'redis://127.0.0.1:6379',
  jwtAccessSecret:
    process.env.JWT_ACCESS_SECRET || 'dev-access-secret-change-in-production-32ch',
  jwtRefreshSecret:
    process.env.JWT_REFRESH_SECRET || 'dev-refresh-secret-change-in-production-32ch',
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
  jwtRefreshExpiresDays: Number(process.env.JWT_REFRESH_EXPIRES_DAYS || 7),
  s3Endpoint: process.env.S3_ENDPOINT || 'http://127.0.0.1:9000',
  s3Region: process.env.S3_REGION || 'us-east-1',
  s3Bucket: process.env.S3_BUCKET || 'transferx-files',
  s3AccessKey: process.env.S3_ACCESS_KEY || 'transferx',
  s3SecretKey: process.env.S3_SECRET_KEY || 'transferx123',
  s3ForcePathStyle: process.env.S3_FORCE_PATH_STYLE !== 'false',
  maxUserStorageBytes:
    Number(process.env.MAX_USER_STORAGE_GB || 50) * 1024 * 1024 * 1024,
  fileRetentionHours: Number(process.env.FILE_RETENTION_HOURS || 24),
};

// Refuse to boot in production with weak or placeholder JWT secrets
export function validateProductionEnv() {
  if (env.nodeEnv !== 'production') return;

  const weakSecrets = [
    env.jwtAccessSecret,
    env.jwtRefreshSecret,
  ].some(
    (secret) =>
      !secret ||
      secret.length < 32 ||
      secret.includes('replace-with') ||
      secret.includes('dev-')
  );

  if (weakSecrets) {
    throw new Error(
      'Production startup blocked: set strong 32+ character JWT_ACCESS_SECRET and JWT_REFRESH_SECRET'
    );
  }
}
