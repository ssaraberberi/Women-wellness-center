import { AccountGate } from '@/components/AccountGate';
import { DetailsScreen } from '@/components/shared-screens';
import { useT } from '@/lib/i18n';

/** Hers alone: a guest is asked to sign in first. */
export default function ClientDetailsScreen() {
  const { t } = useT();
  return (
    <AccountGate title={t('myDetails')} body={t('guestProfileBody')} here="/client/details" back>
      <DetailsScreen />
    </AccountGate>
  );
}
