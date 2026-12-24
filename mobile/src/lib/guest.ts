import { useRouter, type Href } from 'expo-router';
import { useCallback } from 'react';
import { useAuth } from './auth-store';

/**
 * Browsing needs no account; booking, buying and anything of her own does.
 * When a guest tries one of those, we remember where she was, send her to
 * sign in (or create an account), and bring her straight back there after.
 */
let returnTo: Href | null = null;

/** Where to go once she is signed in. */
export const peekReturnTo = (): Href | null => returnTo;
/** Used once: cleared as soon as she has been taken there. */
export function clearReturnTo() {
  returnTo = null;
}

export function useIsGuest() {
  return useAuth((s) => !s.me);
}

/**
 * `requireAccount(here)` is true when she is signed in. Otherwise it opens
 * sign-in, remembers `here`, and returns false.
 */
export function useRequireAccount() {
  const router = useRouter();
  const guest = useIsGuest();
  return useCallback(
    (here: Href) => {
      if (!guest) return true;
      returnTo = here;
      router.push('/sign-in');
      return false;
    },
    [guest, router],
  );
}
