import { apiRequest } from './api.js';

// Queue one or more images for background Sharp compression
export function compressImages({ fileIds, preset, quality, format, keepOriginal }) {
  return apiRequest('/jobs/compress-image', {
    method: 'POST',
    body: JSON.stringify({ fileIds, preset, quality, format, keepOriginal }),
  });
}

// Fetch the logged-in user's recent compression jobs
export function fetchJobs() {
  return apiRequest('/jobs');
}
