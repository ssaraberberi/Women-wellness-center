import { storage } from './storage';
import { create } from 'zustand';

export type Role = 'CLIENT' | 'STAFF' | 'ADMIN';

export interface Me {
  id: string;
  email: string;
  role: Role;
  status: string;
  isOwner: boolean;
  /** false: signs in with an emailed code only, until she sets a password. */
  hasPassword: boolean;
  createdAt: string;
  profile: { firstName: string; lastName: string; phone: string | null; language: 'sq' | 'en'; marketingConsent: boolean } | null;
  staff: { isInstructor: boolean; isTherapist: boolean; canViewClientNotes: boolean; bio: string | null } | null;
  notificationPrefs: { pushEnabled: boolean; emailEnabled: boolean; reminders: boolean; waitlist: boolean; marketing: boolean };
  /** A morning plan: she books only classes starting within these hours (studio time, both included). */
  morningPlan?: { from: string; until: string } | null;
}

const REFRESH_KEY = 'dua.refreshToken';
const LANG_KEY = 'dua.lang';
// The profile is kept too, so an offline launch still opens the right app.
const ME_KEY = 'dua.me';

interface AuthState {
  /** false until the stored session has been read at launch */
  ready: boolean;
  accessToken: string | null;
  refreshToken: string | null;
  me: Me | null;
  lang: 'sq' | 'en';
  /** An admin looking at the app as a team member (read-only). Lives in memory only. */
  viewAs: { name: string; adminAccess: string | null; adminMe: Me } | null;
  /** Back to the admin's own session, in memory: nothing is stored or fetched. */
  leaveViewAs: () => void;
  setTokens: (access: string, refresh: string) => Promise<void>;
  setMe: (me: Me | null) => void;
  setLang: (lang: 'sq' | 'en') => void;
  signOutLocal: () => Promise<void>;
  hydrate: () => Promise<string | null>;
}

/**
 * The refresh token lives in the Keychain / Keystore (localStorage on the web); the
 * short-lived access token only in memory.
 */
export const useAuth = create<AuthState>((set, get) => ({
  ready: false,
  accessToken: null,
  refreshToken: null,
  me: null,
  lang: 'sq',
  viewAs: null,
  leaveViewAs: () =>
    set((st) => (st.viewAs ? { accessToken: st.viewAs.adminAccess, me: st.viewAs.adminMe, viewAs: null } : {})),
  setTokens: async (accessToken, refreshToken) => {
    await storage.set(REFRESH_KEY, refreshToken);
    set({ accessToken, refreshToken });
  },
  setMe: (me) => {
    set({ me });
    if (get().viewAs) return; // her profile is shown, but the admin's stored session and language stay

    if (me) void storage.set(ME_KEY, JSON.stringify(me));
    if (me?.profile?.language) {
      set({ lang: me.profile.language });
      void storage.set(LANG_KEY, me.profile.language);
    }
  },
  setLang: (lang) => {
    set({ lang });
    void storage.set(LANG_KEY, lang);
  },
  signOutLocal: async () => {
    await Promise.all([storage.remove(REFRESH_KEY), storage.remove(ME_KEY)]);
    set({ accessToken: null, refreshToken: null, me: null, viewAs: null });
  },
  hydrate: async () => {
    const [refreshToken, lang, meJson] = await Promise.all([storage.get(REFRESH_KEY), storage.get(LANG_KEY), storage.get(ME_KEY)]);
    let me: Me | null = null;
    try {
      me = refreshToken && meJson ? (JSON.parse(meJson) as Me) : null;
    } catch {
      me = null;
    }
    set({ refreshToken, me, lang: lang === 'en' ? 'en' : 'sq' });
    return refreshToken;
  },
}));

export const markReady = () => useAuth.setState({ ready: true });
