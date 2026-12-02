import { create } from 'zustand';
import { api, type SessionUser } from '@/lib/api';

interface AuthState {
  ready: boolean;
  user: SessionUser | null;
  authRequired: boolean;
  siteName: string;
  refresh: () => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  ready: false,
  user: null,
  authRequired: false,
  siteName: 'ServerFlow',
  refresh: async () => {
    try {
      const data = await api.getAuth();
      set({
        ready: true,
        user: data.user,
        authRequired: data.authRequired,
        siteName: data.siteName || 'ServerFlow',
      });
    } catch {
      set({ ready: true });
    }
  },
  login: async (username, password) => {
    const data = await api.login(username, password);
    set({ user: data.user, ready: true });
    await get().refresh();
  },
  logout: async () => {
    try {
      await api.logout();
    } finally {
      set({ user: null });
      await get().refresh();
    }
  },
}));

if (typeof window !== 'undefined') {
  window.addEventListener('sf:unauthorized', () => {
    if (useAuthStore.getState().user) {
      useAuthStore.setState({ user: null });
    }
  });
}
