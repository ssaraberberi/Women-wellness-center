import { Redirect } from 'expo-router';
import { useEffect } from 'react';
import { useAuth } from '@/lib/auth-store';
import { clearReturnTo, peekReturnTo } from '@/lib/guest';

/**
 * The door: each role to its own app. Nobody is asked to sign in at launch:
 * a guest opens the client app and browses. Right after signing in from a
 * booking or a purchase, she goes back to that screen.
 */
export default function Index() {
  const role = useAuth((s) => s.me?.role);
  const back = role === 'CLIENT' ? peekReturnTo() : null;
  useEffect(() => {
    if (role) clearReturnTo();
  }, [role]);
  if (role === 'ADMIN') return <Redirect href="/admin" />;
  if (role === 'STAFF') return <Redirect href="/staff" />;
  if (role === 'CLIENT') return <Redirect href={back ?? '/client'} />;
  return <Redirect href="/client" />;
}
