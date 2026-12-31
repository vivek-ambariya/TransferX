import { apiRequest } from './api.js';

// Create a new 15-minute cross-device transfer session (returns QR code + 6-digit PIN)
export function createTransferSession() {
  return apiRequest('/transfers', { method: 'POST' });
}

// Fetch the logged-in user's recent transfer sessions
export function fetchTransferSessions() {
  return apiRequest('/transfers');
}

// Close an active transfer session early
export function closeTransferSession(transferId) {
  return apiRequest(`/transfers/${transferId}`, { method: 'DELETE' });
}

// Pair a second device without logging in using a QR sessionCode or 6-digit PIN
export async function pairWithDevice({ sessionCode, pin }) {
  const res = await fetch('/api/transfers/pair', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionCode, pin }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Pairing failed');
  }
  return data;
}

// Fetch the paired session info and owner's files using the scoped guestToken
export async function fetchPairedSession(guestToken) {
  const res = await fetch('/api/transfers/session', {
    headers: { Authorization: `Bearer ${guestToken}` },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Session unavailable');
  }
  return data;
}

// Upload a file from the paired device straight to MinIO/S3 using the guestToken
export async function uploadFileFromGuest(guestToken, file, onProgress) {
  const mimeType = file.type || 'application/octet-stream';

  const presignRes = await fetch('/api/transfers/presign-upload', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${guestToken}`,
    },
    body: JSON.stringify({
      filename: file.name,
      mimeType,
      sizeBytes: file.size,
    }),
  });
  const presignData = await presignRes.json();
  if (!presignRes.ok) {
    throw new Error(presignData?.error || 'Could not start upload');
  }

  await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', presignData.uploadUrl);
    xhr.setRequestHeader('Content-Type', mimeType);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error(`Storage upload failed (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error('Network error during upload'));
    xhr.send(file);
  });

  const confirmRes = await fetch('/api/transfers/confirm-upload', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${guestToken}`,
    },
    body: JSON.stringify({ fileId: presignData.file.id }),
  });
  const confirmData = await confirmRes.json();
  if (!confirmRes.ok) {
    throw new Error(confirmData?.error || 'Could not confirm upload');
  }
  return confirmData.file;
}

// Request a signed download or preview URL from the paired guest session
export async function getGuestDownloadUrl(guestToken, fileId, mode = 'download') {
  const suffix = mode === 'preview' ? '?mode=preview' : '';
  const res = await fetch(`/api/transfers/files/${fileId}/download${suffix}`, {
    headers: { Authorization: `Bearer ${guestToken}` },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Download failed');
  }
  return data;
}
