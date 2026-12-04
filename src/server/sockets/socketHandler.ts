import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import { resolveAuthFromToken } from '../middleware/auth.ts';

let ioInstance: SocketIOServer | null = null;

function extractCookieToken(cookieHeader?: string): string {
  if (!cookieHeader) return '';
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    if (name === 'tn_token') {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return '';
}

export function initSocketIO(httpServer: HttpServer): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: true,
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    try {
      const authToken =
        (typeof socket.handshake.auth?.token === 'string' && socket.handshake.auth.token) ||
        '';
      const cookieToken = extractCookieToken(socket.handshake.headers?.cookie);
      const token = authToken || cookieToken;
      if (token) {
        const user = await resolveAuthFromToken(token);
        if (user) {
          socket.data.user = user;
        }
      }
    } catch {
      // Allow anonymous public listeners for live bus tracking room
    }
    next();
  });

  io.on('connection', (socket) => {
    socket.join('tracking:public');

    const user = socket.data.user;
    if (user) {
      socket.join(`user:${user.id}`);
      if (user.role === 'ADMIN') {
        socket.join('admin:alerts');
      }
    }

    socket.on('tracking:subscribe', (routeId?: number) => {
      if (routeId) {
        socket.join(`tracking:route:${routeId}`);
      }
    });
  });

  ioInstance = io;
  return io;
}

export function getIO(): SocketIOServer | null {
  return ioInstance;
}
