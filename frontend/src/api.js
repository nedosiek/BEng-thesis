import axios from 'axios';

// Adres backendu można zmienić w pliku .env (VITE_API_URL), domyślnie lokalny serwer
export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const api = axios.create({
  baseURL: API_URL,
});

// Automatyczne doklejanie tokenu JWT do każdego żądania
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('jwt_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export default api;