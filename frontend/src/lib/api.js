let accessToken = null;
let refreshInFlight = null;

// Store the short-lived access token in JS memory
export function setAccessToken(token) {
  accessToken = token;
}

// Read the current in-memory access token
export function getAccessToken() {
  return accessToken;
}

// Request a new access token using the HttpOnly refresh token cookie (deduplicated)
export async function refreshAccessToken() {
  if (refreshInFlight) {
    return refreshInFlight;
  }

  refreshInFlight = fetch('/api/auth/refresh', {
    method: 'POST',
    credentials: 'include',
  })
    .then(async (res) => {
      if (!res.ok) {
        accessToken = null;
        return null;
      }
      const data = await res.json();
      accessToken = data.accessToken;
      return data;
    })
    .finally(() => {
      refreshInFlight = null;
    });

  return refreshInFlight;
}

// Send an authenticated API request and automatically retry once after refreshing an expired token
export async function apiRequest(path, options = {}, retry = true) {
  const headers = { ...(options.headers || {}) };

  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  if (options.body && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`/api${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  // If access token expired, try refreshing once and retry the request
  if (res.status === 401 && retry && !path.startsWith('/auth/refresh')) {
    const refreshed = await refreshAccessToken();
    if (refreshed?.accessToken) {
      return apiRequest(path, options, false);
    }
  }

  const isJson = (res.headers.get('content-type') || '').includes('application/json');
  const data = isJson ? await res.json() : null;

  if (!res.ok) {
    throw new Error(data?.error || 'Request failed');
  }

  return data;
}
