import { apiRequest } from './api.js';

// Create a new public share link for one or more files
export function createShareLink({ fileIds, password, expiresInHours, maxDownloads }) {
  return apiRequest('/shares', {
    method: 'POST',
    body: JSON.stringify({ fileIds, password, expiresInHours, maxDownloads }),
  });
}

// Fetch all share links owned by the logged-in user
export function fetchShareLinks() {
  return apiRequest('/shares');
}

// Toggle a share link between active and disabled
export function toggleShareLink(shareId) {
  return apiRequest(`/shares/${shareId}/toggle`, { method: 'PATCH' });
}

// Permanently revoke and delete a share link
export function deleteShareLink(shareId) {
  return apiRequest(`/shares/${shareId}`, { method: 'DELETE' });
}

// Fetch download history logs for a share link
export function fetchShareLogs(shareId) {
  return apiRequest(`/shares/${shareId}/logs`);
}

// Fetch public share metadata without requiring user login
export async function fetchPublicShare(token) {
  const res = await fetch(`/api/shares/public/${token}`, {
    credentials: 'include',
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Share link unavailable');
  }
  return data;
}

// Submit password to unlock a protected public share link
export async function unlockPublicShare(token, password) {
  const res = await fetch(`/api/shares/public/${token}/unlock`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ password }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Failed to unlock');
  }
  return data;
}

// Request a signed download or preview URL for a file inside a public share link
export async function getPublicFileDownloadUrl(token, fileId, mode = 'download') {
  const suffix = mode === 'preview' ? '?mode=preview' : '';
  const res = await fetch(
    `/api/shares/public/${token}/files/${fileId}/download${suffix}`,
    { credentials: 'include' }
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Download failed');
  }
  return data;
}
