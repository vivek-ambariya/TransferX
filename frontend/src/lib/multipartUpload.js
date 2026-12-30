import { apiRequest } from './api.js';
import { uploadSingleFile } from './filesApi.js';

const MULTIPART_THRESHOLD = 10 * 1024 * 1024; // 10 MB
const CONCURRENCY = 3;

// Build a stable fingerprint so re-selecting the same file can resume remaining parts
export function getFileFingerprint(file) {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

// Cancel an active multipart upload on the backend and S3/MinIO
export function cancelMultipartUpload(sessionId) {
  return apiRequest(`/uploads/${sessionId}`, { method: 'DELETE' });
}

// Upload a single 10 MB chunk to S3/MinIO via XHR so we can track bytes and abort cleanly
function uploadChunkToStorage(uploadUrl, chunkBlob, signal, onChunkProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl);

    if (signal) {
      if (signal.aborted) {
        reject(new DOMException('Upload paused or cancelled', 'AbortError'));
        return;
      }
      signal.addEventListener('abort', () => xhr.abort(), { once: true });
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onChunkProgress) {
        onChunkProgress(event.loaded);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        const eTag = xhr.getResponseHeader('etag') || xhr.getResponseHeader('ETag');
        if (!eTag) {
          reject(new Error('Storage did not expose ETag header'));
          return;
        }
        resolve(eTag);
      } else {
        reject(new Error(`Chunk upload failed (${xhr.status})`));
      }
    };

    xhr.onabort = () => reject(new DOMException('Upload paused or cancelled', 'AbortError'));
    xhr.onerror = () => reject(new Error('Network error during chunk upload'));
    xhr.send(chunkBlob);
  });
}

// Upload any file: uses single-PUT for <=10 MB and resumable 3-concurrent-part upload for >10 MB
export async function uploadFileSmart(
  file,
  { onProgress, onSession, signal } = {}
) {
  if (file.size <= MULTIPART_THRESHOLD) {
    return uploadSingleFile(file, onProgress);
  }

  const mimeType = file.type || 'application/octet-stream';
  const fingerprint = getFileFingerprint(file);

  // Step 1: Initiate new session or resume an active one matching this file's fingerprint
  const { session, resumed } = await apiRequest('/uploads/initiate', {
    method: 'POST',
    body: JSON.stringify({
      filename: file.name,
      mimeType,
      sizeBytes: file.size,
      fingerprint,
    }),
  });

  if (onSession) {
    onSession(session, resumed);
  }

  const completedSet = new Set(
    (session.uploadedParts || []).map((p) => p.partNumber)
  );

  // Track uploaded bytes per part so overall % stays smooth across concurrent chunks
  const bytesByPart = new Map();
  for (const partNum of completedSet) {
    const start = (partNum - 1) * session.partSizeBytes;
    const end = Math.min(start + session.partSizeBytes, file.size);
    bytesByPart.set(partNum, end - start);
  }

  function reportOverallProgress() {
    if (!onProgress) return;
    let totalUploaded = 0;
    for (const bytes of bytesByPart.values()) {
      totalUploaded += bytes;
    }
    const percent = Math.min(99, Math.round((totalUploaded / file.size) * 100));
    onProgress(percent);
  }

  reportOverallProgress();

  // Build queue of remaining parts to upload
  const pendingParts = [];
  for (let partNumber = 1; partNumber <= session.totalParts; partNumber++) {
    if (!completedSet.has(partNumber)) {
      pendingParts.push(partNumber);
    }
  }

  // Step 2: Upload remaining parts using 3 concurrent workers
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < pendingParts.length) {
      if (signal?.aborted) {
        throw new DOMException('Upload paused or cancelled', 'AbortError');
      }

      const partNumber = pendingParts[nextIndex++];
      const start = (partNumber - 1) * session.partSizeBytes;
      const end = Math.min(start + session.partSizeBytes, file.size);
      const chunk = file.slice(start, end);

      const { uploadUrl } = await apiRequest(`/uploads/${session.id}/part-url`, {
        method: 'POST',
        body: JSON.stringify({ partNumber }),
      });

      const eTag = await uploadChunkToStorage(uploadUrl, chunk, signal, (loaded) => {
        bytesByPart.set(partNumber, loaded);
        reportOverallProgress();
      });

      bytesByPart.set(partNumber, chunk.size);
      reportOverallProgress();

      await apiRequest(`/uploads/${session.id}/part-complete`, {
        method: 'POST',
        body: JSON.stringify({ partNumber, eTag }),
      });
    }
  }

  const workerCount = Math.min(CONCURRENCY, Math.max(1, pendingParts.length));
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  // Step 3: Tell backend to merge all parts in S3/MinIO
  const completed = await apiRequest(`/uploads/${session.id}/complete`, {
    method: 'POST',
  });

  if (onProgress) onProgress(100);
  return completed.file;
}
