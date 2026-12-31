import { apiRequest } from './api.js';

// Queue one or more images for background Sharp compression
export function compressImages({ fileIds, preset, quality, format, keepOriginal }) {
  return apiRequest('/jobs/compress-image', {
    method: 'POST',
    body: JSON.stringify({ fileIds, preset, quality, format, keepOriginal }),
  });
}

// Queue a video for background FFmpeg compression
export function compressVideo({ fileId, preset, resolution, format, keepOriginal }) {
  return apiRequest('/jobs/compress-video', {
    method: 'POST',
    body: JSON.stringify({ fileId, preset, resolution, format, keepOriginal }),
  });
}

// Queue a PDF document for background compression
export function compressPdf({ fileId, preset, keepOriginal }) {
  return apiRequest('/jobs/compress-pdf', {
    method: 'POST',
    body: JSON.stringify({ fileId, preset, keepOriginal }),
  });
}

// Fetch the logged-in user's recent compression jobs
export function fetchJobs() {
  return apiRequest('/jobs');
}
