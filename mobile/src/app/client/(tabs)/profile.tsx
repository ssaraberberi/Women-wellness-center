import { Linking, View } from 'react-native';
import { ProfileScreen } from '@/components/shared-screens';
import { Button, Gap, Header, ListRow, Screen, Text } from '@/components/ui';
import { useAuth } from '@/lib/auth-store';
import { useIsGuest, useRequireAccount } from '@/lib/guest';
import { useT } from '@/lib/i18n';
import { openLegal } from '@/lib/legal';
import { colors, radius, space } from '@/theme';

export default function ClientProfile() {
  const { t } = useT();
  const guest = useIsGuest();
  if (guest) return <GuestProfile />;
  return (
    <ProfileScreen
      base="/client"
      links={[
        { icon: 'credit-card', label: t('myMemberships'), href: '/client/memberships' },
        { icon: 'clock', label: t('bookingHistory'), href: '/client/classes' },
      ]}
    />
  );
}

/** No account yet: what one is for, a way in, and the things that need none. */
function GuestProfile() {
  const { t, lang } = useT();
  const setLang = useAuth((s) => s.setLang);
  const requireAccount = useRequireAccount();
  return (
    <Screen>
      <Header title={t('guestProfileTitle')} />
      <View style={{ backgroundColor: colors.blush, borderRadius: radius.xl, padding: space.xl }}>
        <Text variant="title">{t('accountNeededTitle')}</Text>
        <Text variant="body" style={{ marginTop: space.sm, marginBottom: space.lg }}>{t('guestProfileBody')}</Text>
        <Button title={t('signInOrCreate')} onPress={() => requireAccount('/client/profile')} />
      </View>
      <Gap h={space.xl} />
      <ListRow icon="globe" label={t('language')} value={lang === 'sq' ? 'Shqip' : 'English'} onPress={() => setLang(lang === 'sq' ? 'en' : 'sq')} />
      <ListRow icon="message-circle" label={t('contactStudio')} onPress={() => void Linking.openURL('https://wa.me/355697104072')} />
      <ListRow icon="map-pin" label={t('studioAddressLine')} />
      <ListRow icon="shield" label={t('privacyPolicy')} onPress={() => void openLegal('privacy', lang)} />
      <Gap h={space.xl} />
      <Text variant="caption" center>{t('allRights', { year: new Date().getFullYear() })}</Text>
    </Screen>
  );
}
