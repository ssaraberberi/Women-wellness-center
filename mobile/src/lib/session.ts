import { api, refreshSession } from './api';
import { markReady, useAuth, type Me } from './auth-store';
import { queryClient } from './query';
import { registerForPush, unregisterPush } from './push';

export async function loadMe() {
  const me = await api<Me>('GET', '/me');
  useAuth.getState().setMe(me);
  return me;
}

/** At launch: a stored refresh token becomes a session again, or we start signed out. */
export async function restoreSession() {
  try {
    const stored = await useAuth.getState().hydrate();
    if (stored && (await refreshSession())) {
      await loadMe();
      void registerForPush();
    }
  } catch {
    // Offline at launch with a stored session: keep the token, the next request retries.
  } finally {
    markReady();
  }
}

export async function completeSignIn(tokens: { accessToken: string; refreshToken: string }) {
  await useAuth.getState().setTokens(tokens.accessToken, tokens.refreshToken);
  // What was read as a guest (no "my booking", no credits) is read again as her.
  queryClient.clear();
  await loadMe();
  void registerForPush();
}

/** The admin sees the app as this instructor sees it. The server refuses every change. */
export async function enterViewAs(staffId: string) {
  const res = await api<{ accessToken: string; name: string }>('POST', `/admin/staff/${staffId}/view-as`);
  const { accessToken, me } = useAuth.getState();
  if (!me) return;
  useAuth.setState({ viewAs: { name: res.name, adminAccess: accessToken, adminMe: me }, accessToken: res.accessToken });
  queryClient.clear();
  await loadMe();
}

export function exitViewAs() {
  useAuth.getState().leaveViewAs();
  queryClient.clear();
}

export async function signOut() {
  if (useAuth.getState().viewAs) return exitViewAs();
  const { refreshToken, signOutLocal } = useAuth.getState();
  await unregisterPush();
  if (refreshToken) {
    try {
      await api('POST', '/auth/logout', { body: { refreshToken }, auth: false });
    } catch {
      /* the local session goes either way */
    }
  }
  await signOutLocal();
  queryClient.clear();
}
