import type { Href } from 'expo-router';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Button, EmptyState, Header, Screen } from '@/components/ui';
import { useIsGuest, useRequireAccount } from '@/lib/guest';
import { useT } from '@/lib/i18n';
import { space } from '@/theme';

/**
 * A screen that is hers alone (her bookings, her packages, her notifications).
 * A guest sees what it is for and a way to sign in, which brings her back here.
 */
export function AccountGate({ title, body, here, back, children }: { title: string; body: string; here: Href; back?: boolean; children: ReactNode }) {
  const guest = useIsGuest();
  if (!guest) return <>{children}</>;
  return <SignInPrompt title={title} body={body} here={here} back={back} />;
}

export function SignInPrompt({ title, body, here, back }: { title: string; body: string; here: Href; back?: boolean }) {
  const { t } = useT();
  const requireAccount = useRequireAccount();
  return (
    <Screen>
      <Header title={title} back={back} />
      <View style={{ paddingTop: space.xxl }}>
        <EmptyState
          icon="lock"
          title={t('accountNeededTitle')}
          body={body}
          action={<Button title={t('signInOrCreate')} onPress={() => requireAccount(here)} />}
        />
      </View>
    </Screen>
  );
}
