import Feather from '@expo/vector-icons/Feather';
import { Redirect, Stack, useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '@/components/ui';
import { useAuth } from '@/lib/auth-store';
import { useT } from '@/lib/i18n';
import { exitViewAs } from '@/lib/session';
import { colors, radius, space } from '@/theme';

export const unstable_settings = { anchor: '(tabs)' };

export default function StaffLayout() {
  const viewAs = useAuth((s) => s.viewAs);
  const role = useAuth((s) => s.me?.role);
  // A view-as session that ended (left, or expired) puts the admin back in her own app.
  if (role === 'ADMIN' && !viewAs) return <Redirect href="/admin" />;
  return (
    <View style={{ flex: 1 }}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />
      {viewAs ? <ViewAsBar name={viewAs.name} /> : null}
    </View>
  );
}

/** Always on screen while an admin looks at the app as an instructor: who, read-only, and the way out. */
function ViewAsBar({ name }: { name: string }) {
  const { t } = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + 72, alignItems: 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: colors.ink, borderRadius: radius.pill, paddingLeft: space.md, paddingRight: 6, paddingVertical: 6, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 6 }}>
        <Feather name="eye" size={15} color="#fff" />
        <Text variant="small" style={{ color: '#fff' }} numberOfLines={1}>{t('viewingAs', { name })}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            exitViewAs();
            router.replace('/admin');
          }}
          style={{ backgroundColor: colors.wine, borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: 6 }}
        >
          <Text variant="small" style={{ color: '#fff', fontWeight: '600' }}>{t('leaveViewAs')}</Text>
        </Pressable>
      </View>
    </View>
  );
}
