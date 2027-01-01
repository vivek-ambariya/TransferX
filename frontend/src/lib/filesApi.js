import { apiRequest } from './api.js';

// List responses use id and file documents use _id.
export function getFileId(file) {
  return file.id || file._id;
}

// Fetch the logged-in user's files with optional category and search filters
export async function fetchFiles({ category = 'all', search = '' } = {}) {
  const params = new URLSearchParams();
  if (category && category !== 'all') params.set('category', category);
  if (search.trim()) params.set('search', search.trim());

  const query = params.toString();
  return apiRequest(`/files${query ? `?${query}` : ''}`);
}

// Upload a single file directly to MinIO/S3 using a pre-signed URL and report progress
export async function uploadSingleFile(file, onProgress) {
  const mimeType = file.type || 'application/octet-stream';

  // Step 1: Request a pre-signed upload URL from Express
  const { file: pendingFile, uploadUrl } = await apiRequest('/files/presign-upload', {
    method: 'POST',
    body: JSON.stringify({
      filename: file.name,
      mimeType,
      sizeBytes: file.size,
    }),
  });

  // Step 2: Upload bytes directly to MinIO/S3 via XHR so we can track upload %
  await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl);
    xhr.setRequestHeader('Content-Type', mimeType);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        const percent = Math.round((event.loaded / event.total) * 100);
        onProgress(percent);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        reject(new Error(`Storage upload failed (${xhr.status})`));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading to storage'));
    xhr.send(file);
  });

  // Step 3: Confirm the upload with Express so the file is marked ready
  const confirmed = await apiRequest(`/files/${pendingFile.id}/confirm`, {
    method: 'POST',
  });

  return confirmed.file;
}

// Get a temporary signed download or preview URL for a file
export function getFileDownloadUrl(fileId, mode = 'download') {
  const suffix = mode === 'preview' ? '?mode=preview' : '';
  return apiRequest(`/files/${fileId}/download${suffix}`);
}

// Delete a file from both storage and database
export function deleteUserFile(fileId) {
  return apiRequest(`/files/${fileId}`, { method: 'DELETE' });
}
