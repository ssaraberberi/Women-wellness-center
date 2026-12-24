import { useT } from '@/lib/i18n';
import { AccountGate } from '@/components/AccountGate';
import { useRouter } from 'expo-router';
import { NotificationsScreen } from '@/components/shared-screens';

function ClientNotificationsScreen() {
  const router = useRouter();
  return (
    <NotificationsScreen
      onOpen={(n) => {
        if (n.data?.sessionId) router.push({ pathname: '/client/class/[id]', params: { id: n.data.sessionId } });
        else if (n.data?.kind === 'purchase' || n.data?.kind === 'order') router.push('/client/memberships');
        else if (n.data?.kind === 'spa') router.push('/client/classes');
      }}
    />
  );
}
/** Hers alone: a guest is asked to sign in first. */
export default function ClientNotifications() {
  const { t } = useT();
  return (
    <AccountGate title={t('notifications')} body={t('notificationsGuestBody')} here="/client/notifications" back>
      <ClientNotificationsScreen />
    </AccountGate>
  );
}
