import { AccountGate } from '@/components/AccountGate';
import { PreferencesScreen } from '@/components/shared-screens';
import { useT } from '@/lib/i18n';

/** Hers alone: a guest is asked to sign in first. */
export default function ClientPreferencesScreen() {
  const { t } = useT();
  return (
    <AccountGate title={t('notificationPrefs')} body={t('guestProfileBody')} here="/client/preferences" back>
      <PreferencesScreen />
    </AccountGate>
  );
}
