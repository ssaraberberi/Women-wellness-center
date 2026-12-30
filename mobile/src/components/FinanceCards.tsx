import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { api } from '@/lib/api';
import Feather from '@expo/vector-icons/Feather';
import { Card, ErrorState, Row, Skeleton, Text } from '@/components/ui';
import type { FinanceSummary } from '@/lib/finance';
import { lek } from '@/lib/format';
import { useT, type TKey } from '@/lib/i18n';
import { colors, space } from '@/theme';

/** Takings, staff payments, costs and profit for one month; each opens its own list. */
export function FinanceCards({ month }: { month: string }) {
  const router = useRouter();
  const { t } = useT();
  const q = useQuery({ queryKey: ['finance', 'summary', month], queryFn: () => api<FinanceSummary>('GET', `/admin/finance/summary?month=${month}`) });
  if (q.isPending) return <Skeleton height={96} />;
  if (!q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const d = q.data;
  const cards: { kind: 'revenue' | 'payouts' | 'expenses' | 'profit'; label: TKey; value: number; sub: string; tone?: string }[] = [
    { kind: 'revenue', label: 'takings', value: d.revenue.net, sub: t('nPayments', { n: d.revenue.count }) },
    { kind: 'payouts', label: 'staffPayouts', value: d.payouts.total, sub: t('nPayments', { n: d.payouts.count }) },
    { kind: 'expenses', label: 'expenses', value: d.expenses?.total ?? 0, sub: t('nCosts', { n: d.expenses?.count ?? 0 }) },
    { kind: 'profit', label: 'profit', value: d.profit, sub: t('profitHint'), tone: d.profit < 0 ? colors.danger : colors.success },
  ];
  return (
    <View style={{ gap: space.sm }}>
      {cards.map((c) => (
        <Card key={c.kind} onPress={() => router.push({ pathname: '/admin/finance', params: { kind: c.kind, month } })}>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <Text variant="caption">{t(c.label).toUpperCase()}</Text>
              <Text variant="small">{c.sub}</Text>
            </View>
            <Text variant="title" style={{ color: c.tone ?? colors.ink }}>{lek(c.value)}</Text>
            <Feather name="chevron-right" size={18} color={colors.muted} />
          </Row>
        </Card>
      ))}
    </View>
  );
}
