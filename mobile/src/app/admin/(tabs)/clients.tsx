import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, RefreshControl, ScrollView, View } from 'react-native';
import { Badge, Button, Chip, EmptyState, ErrorState, Field, Header, ListRow, Screen, SkeletonList, Text } from '@/components/ui';
import { api } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { colors, space } from '@/theme';

interface ClientRow {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  status: string;
  remainingCredits: number;
  hasActiveMembership: boolean;
}

// The same keys as the API's client filters, in the order they are shown.
const SEGMENTS = [
  ['all', 'segAll', null],
  ['active', 'segActive', 'segActiveHint'],
  ['plan', 'segPlan', 'segPlanHint'],
  ['planExpired', 'segPlanExpired', 'segPlanExpiredHint'],
  ['single', 'segSingle', 'segSingleHint'],
  ['none', 'segNone', 'segNoneHint'],
  ['disabled', 'segDisabled', 'segDisabledHint'],
] as const;
type Segment = (typeof SEGMENTS)[number][0];

export default function AdminClients() {
  const router = useRouter();
  const { t } = useT();
  const [q, setQ] = useState('');
  const [segment, setSegment] = useState<Segment>('all');
  const res = useQuery({
    queryKey: ['admin-clients', q, segment],
    queryFn: () => api<ClientRow[]>('GET', `/admin/clients?q=${encodeURIComponent(q.trim())}&limit=500${segment === 'all' ? '' : `&segment=${segment}`}`),
  });
  const counts = useQuery({ queryKey: ['admin-clients', '#segments', 'counts'], queryFn: () => api<Record<Segment, number>>('GET', '/admin/clients/segments') });
  const hint = SEGMENTS.find((s) => s[0] === segment)?.[2];
  const refresh = () => {
    void res.refetch();
    void counts.refetch();
  };
  return (
    <Screen scroll={false}>
      <Header title={t('tabClients')} right={<Button small icon="user-plus" title={t('create')} onPress={() => router.push('/admin/client-new')} />} />
      <Field placeholder={t('search')} value={q} onChangeText={setQ} autoCapitalize="none" clearButtonMode="while-editing" />
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingBottom: space.sm }}>
          {SEGMENTS.map(([key, label]) => (
            <Chip key={key} label={counts.data ? `${t(label)} · ${counts.data[key]}` : t(label)} active={segment === key} onPress={() => setSegment(key)} />
          ))}
        </ScrollView>
      </View>
      {hint ? (
        <Text variant="caption" style={{ color: colors.muted, marginBottom: space.sm }}>
          {t(hint)}
        </Text>
      ) : null}
      {res.isPending ? (
        <SkeletonList count={6} height={56} />
      ) : res.isError && !res.data ? (
        <ErrorState error={res.error} onRetry={() => void res.refetch()} />
      ) : (
        <FlatList
          data={res.data ?? []}
          keyExtractor={(c) => c.id}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={res.isRefetching} onRefresh={refresh} tintColor={colors.wine} />}
          ListEmptyComponent={<EmptyState icon="users" title={t('noClientsHere')} />}
          renderItem={({ item }) => (
            <>
              <ListRow
                icon={item.hasActiveMembership ? 'star' : 'user'}
                label={item.name}
                value={item.status !== 'ACTIVE' ? t(item.status as 'INVITED') : item.hasActiveMembership ? t('creditsLeft', { n: item.remainingCredits }) : item.phone ?? ''}
                onPress={() => router.push({ pathname: '/admin/client/[id]', params: { id: item.id } })}
              />
              {item.status === 'DELETION_REQUESTED' ? <Badge label={t('DELETION_REQUESTED')} tone="danger" /> : null}
            </>
          )}
        />
      )}
    </Screen>
  );
}
