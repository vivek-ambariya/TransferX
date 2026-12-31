import { io } from 'socket.io-client';
import { getAccessToken } from './api.js';

let socket = null;

// Connect the Socket.IO client using the current Access JWT
export function connectSocket() {
  const token = getAccessToken();
  if (!token) return null;

  if (socket) {
    socket.auth = { token };
    if (!socket.connected) socket.connect();
    return socket;
  }

  socket = io('/', {
    auth: { token },
    withCredentials: true,
    transports: ['websocket', 'polling'],
  });

  return socket;
}

// Return the active Socket.IO client instance (connecting if a token is available)
export function getSocket() {
  if (!socket && getAccessToken()) {
    return connectSocket();
  }
  return socket;
}

// Disconnect and clean up the Socket.IO client on logout
export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}
