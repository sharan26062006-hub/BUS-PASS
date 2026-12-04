import axios from 'axios';
import {
  persistNativeAuthToken,
  readNativeAuthToken,
  resolveApiUrl,
} from './platform.ts';

let inMemoryToken: string | null = readNativeAuthToken();

export function setInMemoryAuthToken(token: string | null) {
  inMemoryToken = token;
  persistNativeAuthToken(token);
}

export function getInMemoryAuthToken(): string | null {
  return inMemoryToken;
}

export const api = axios.create({
  baseURL: resolveApiUrl('/api'),
  withCredentials: true,
  headers: {
    'X-Requested-With': 'XMLHttpRequest',
  },
});

api.interceptors.request.use((config) => {
  const token = getInMemoryAuthToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});
