import axios from 'axios';

export const TOKEN_KEY = 'mms_token';

const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || '/api', timeout: 15000 });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (error) => {
    const url = error.config?.url || '';
    // An expired / invalid token on a protected call signs the user out.
    if (error.response?.status === 401 && !url.startsWith('/auth/login') && !url.startsWith('/auth/register')) {
      window.dispatchEvent(new Event('mms:unauthorized'));
    }
    return Promise.reject(error);
  }
);

/** Normalize any axios error into { message, fields } for UI display. */
export function parseError(error) {
  // API error shape: { message, errors?: { field: message } }
  const data = error.response?.data;
  if (data?.message) return { message: data.message, fields: data.errors || {}, status: error.response.status };
  if (error.code === 'ECONNABORTED') return { message: 'The server took too long to respond. Please try again.', fields: {} };
  if (!error.response) return { message: 'Cannot reach the server. Check that the API is running.', fields: {} };
  return { message: 'Something went wrong. Please try again.', fields: {} };
}

export default api;
