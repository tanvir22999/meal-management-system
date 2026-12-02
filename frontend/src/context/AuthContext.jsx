import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import api, { TOKEN_KEY } from '../api/client.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(localStorage.getItem(TOKEN_KEY)));

  const clear = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setUser(null);
  }, []);

  // Restore the session from a stored token.
  useEffect(() => {
    if (!localStorage.getItem(TOKEN_KEY)) return;
    let cancelled = false;
    api
      .get('/auth/me')
      .then((res) => !cancelled && setUser(res.data.user))
      .catch(() => !cancelled && clear())
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [clear]);

  // Any protected API call that comes back 401 signs the user out.
  useEffect(() => {
    window.addEventListener('mms:unauthorized', clear);
    return () => window.removeEventListener('mms:unauthorized', clear);
  }, [clear]);

  const accept = ({ token, user: u }) => {
    localStorage.setItem(TOKEN_KEY, token);
    setUser(u);
    return u;
  };

  const value = useMemo(
    () => ({
      user,
      loading,
      isAuthenticated: Boolean(user),
      // UI convenience only - every admin API re-checks the role on the server.
      isAdmin: user?.role === 'ADMIN',
      login: async (email, password) => accept((await api.post('/auth/login', { email, password })).data),
      register: async (payload) => accept((await api.post('/auth/register', payload)).data),
      logout: clear,
    }),
    [user, loading, clear]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
