import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { MonthPicker } from '@/components/MonthPicker';
import { Button, Card, EmptyState, ErrorState, Gap, Header, Row, Screen, Section, Segmented, SkeletonList, Text } from '@/components/ui';
import { api } from '@/lib/api';
import { currentMonth, type ExpenseLine, type FinanceSummary, type PayoutLine, type RevenueLine } from '@/lib/finance';
import { dateShort, lek, whenShort } from '@/lib/format';
import { useT, type TKey } from '@/lib/i18n';
import { colors, space } from '@/theme';

type Kind = 'revenue' | 'payouts' | 'expenses' | 'profit';

export default function AdminFinance() {
  const params = useLocalSearchParams<{ kind?: Kind; month?: string }>();
  const { t } = useT();
  const [kind, setKind] = useState<Kind>(params.kind ?? 'revenue');
  const [month, setMonth] = useState(params.month ?? currentMonth());
  return (
    <Screen>
      <Header title={t('finance')} back />
      <MonthPicker value={month} onChange={setMonth} />
      <Gap h={space.md} />
      <Segmented options={[{ value: 'revenue', label: t('takings') }, { value: 'payouts', label: t('staffPayouts') }, { value: 'expenses', label: t('expenses') }, { value: 'profit', label: t('profit') }]} value={kind} onChange={setKind} />
      <Gap h={space.md} />
      {kind === 'revenue' ? <Revenue month={month} /> : kind === 'payouts' ? <Payouts month={month} /> : kind === 'expenses' ? <Expenses month={month} /> : <Profit month={month} />}
    </Screen>
  );
}

function Line({ label, value, strong, tone }: { label: string; value: number; strong?: boolean; tone?: string }) {
  return (
    <Row style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
      <Text variant={strong ? 'heading' : 'body'} style={{ flex: 1 }}>{label}</Text>
      <Text variant={strong ? 'heading' : 'bodyMedium'} style={tone ? { color: tone } : undefined}>{lek(value)}</Text>
    </Row>
  );
}

function Revenue({ month }: { month: string }) {
  const router = useRouter();
  const { t, lang, tEnum } = useT();
  const q = useQuery({ queryKey: ['finance', 'revenue', month], queryFn: () => api<{ gross: number; refunded: number; net: number; byMethod: Record<string, number>; lines: RevenueLine[] }>('GET', `/admin/finance/revenue?month=${month}`) });
  if (q.isPending) return <SkeletonList count={5} />;
  if (!q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const d = q.data;
  return (
    <>
      <Card>
        <Line label={t('grossTakings')} value={d.gross} />
        {d.refunded ? <Line label={t('refundsTotal')} value={-d.refunded} tone={colors.danger} /> : null}
        <Line label={t('netTakings')} value={d.net} strong />
        {Object.entries(d.byMethod).map(([m, v]) => (
          <Text key={m} variant="small">{tEnum(m)}: {lek(v)}</Text>
        ))}
      </Card>
      <Text variant="caption" style={{ color: colors.muted, marginTop: space.sm }}>{t('takingsHint')}</Text>
      <Gap h={space.md} />
      {!d.lines.length ? (
        <EmptyState icon="dollar-sign" title={t('nothingThisMonth')} />
      ) : (
        d.lines.map((l) => (
          <Card key={`${l.kind}-${l.id}`} style={{ marginBottom: space.sm }} onPress={() => router.push({ pathname: '/admin/client/[id]', params: { id: l.clientId } })}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}>
                <Text variant="heading">{l.client}</Text>
                <Text variant="small">
                  {l.kind === 'REFUND' ? `${t('REFUND_LINE')} · ` : ''}
                  {l.product ?? '—'}
                  {l.classAt ? ` (${t('classOn', { date: dateShort(l.classAt, lang) })})` : ''} · {tEnum(l.method)}
                </Text>
                <Text variant="caption">
                  {whenShort(l.at, lang)} · {l.reference}
                  {l.recordedBy ? ` · ${t('recordedBy', { name: l.recordedBy })}` : ''}
                </Text>
                {l.note ? <Text variant="caption">{l.note}</Text> : null}
              </View>
              <Text variant="heading" style={{ color: l.amount < 0 ? colors.danger : colors.ink }}>{lek(l.amount)}</Text>
            </Row>
          </Card>
        ))
      )}
    </>
  );
}

function Payouts({ month }: { month: string }) {
  const router = useRouter();
  const { t, lang, tEnum } = useT();
  const q = useQuery({ queryKey: ['finance', 'payouts', month], queryFn: () => api<{ total: number; byStaff: FinanceSummary['payouts']['byStaff']; lines: PayoutLine[] }>('GET', `/admin/finance/payouts?month=${month}`) });
  return (
    <>
      <Button icon="plus" title={t('addPayout')} onPress={() => router.push('/admin/payout')} />
      <Gap h={space.md} />
      {q.isPending ? (
        <SkeletonList count={4} />
      ) : !q.data ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <>
          <Card>
            {q.data.byStaff.map((s) => (
              <Line key={s.staffId} label={`${s.staff} (${s.count})`} value={s.total} />
            ))}
            <Line label={t('staffPayouts')} value={q.data.total} strong />
          </Card>
          <Text variant="caption" style={{ color: colors.muted, marginTop: space.sm }}>{t('payoutsHint')}</Text>
          <Gap h={space.md} />
          {!q.data.lines.length ? (
            <EmptyState icon="dollar-sign" title={t('nothingThisMonth')} />
          ) : (
            q.data.lines.map((l) => (
              <Card key={l.id} style={{ marginBottom: space.sm }} onPress={() => router.push({ pathname: '/admin/payout', params: { id: l.id, month } })}>
                <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <View style={{ flex: 1 }}>
                    <Text variant="heading">{l.staff}</Text>
                    <Text variant="small">
                      {l.auto && l.classAt ? `${t('autoPay')} · ${l.className ?? ''} ${whenShort(l.classAt, lang)}` : `${dateShort(l.paidOn, lang)} · ${tEnum(l.method)}`}
                      {l.note ? ` · ${l.note}` : ''}
                    </Text>
                    {l.recordedBy ? <Text variant="caption">{t('recordedBy', { name: l.recordedBy })}</Text> : null}
                  </View>
                  <Text variant="heading">{lek(l.amount)}</Text>
                </Row>
              </Card>
            ))
          )}
        </>
      )}
    </>
  );
}

function Expenses({ month }: { month: string }) {
  const router = useRouter();
  const { t, lang, tEnum } = useT();
  const q = useQuery({ queryKey: ['finance', 'expenses', month], queryFn: () => api<{ total: number; byCategory: FinanceSummary['expenses']['byCategory']; lines: ExpenseLine[] }>('GET', `/admin/finance/expenses?month=${month}`) });
  return (
    <>
      <Button icon="plus" title={t('addExpense')} onPress={() => router.push('/admin/expense')} />
      <Gap h={space.md} />
      {q.isPending ? (
        <SkeletonList count={4} />
      ) : !q.data ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <>
          <Card>
            {q.data.byCategory.map((c) => (
              <Line key={c.category} label={`${t(`EXP_${c.category}` as TKey)} (${c.count})`} value={c.total} />
            ))}
            <Line label={t('expenses')} value={q.data.total} strong />
          </Card>
          <Text variant="caption" style={{ color: colors.muted, marginTop: space.sm }}>{t('expensesHint')}</Text>
          <Gap h={space.md} />
          {!q.data.lines.length ? (
            <EmptyState icon="file-text" title={t('nothingThisMonth')} />
          ) : (
            q.data.lines.map((l) => (
              <Card key={l.id} style={{ marginBottom: space.sm }} onPress={() => router.push({ pathname: '/admin/expense', params: { id: l.id, month } })}>
                <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <View style={{ flex: 1 }}>
                    <Text variant="heading">{t(`EXP_${l.category}` as TKey)}</Text>
                    <Text variant="small">
                      {l.currency === 'EUR' && l.amountEur !== null ? `${Number.isInteger(l.amountEur) ? l.amountEur.toLocaleString('en-US') : l.amountEur.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € × ${l.eurRate} · ` : ''}
                      {dateShort(l.paidOn, lang)} · {tEnum(l.method)}
                      {l.note ? ` · ${l.note}` : ''}
                    </Text>
                    {l.recordedBy ? <Text variant="caption">{t('recordedBy', { name: l.recordedBy })}</Text> : null}
                  </View>
                  <Text variant="heading">{lek(l.amount)}</Text>
                </Row>
              </Card>
            ))
          )}
        </>
      )}
    </>
  );
}

function Profit({ month }: { month: string }) {
  const { t, tEnum } = useT();
  const q = useQuery({ queryKey: ['finance', 'summary', month], queryFn: () => api<FinanceSummary>('GET', `/admin/finance/summary?month=${month}`) });
  if (q.isPending) return <SkeletonList count={3} />;
  if (!q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const d = q.data;
  return (
    <>
      <Card>
        <Line label={t('netTakings')} value={d.revenue.net} />
        <Line label={`− ${t('staffPayouts')}`} value={-d.payouts.total || 0} tone={colors.danger} />
        <Line label={`− ${t('expenses')}`} value={-(d.expenses?.total ?? 0) || 0} tone={colors.danger} />
        <View style={{ height: 1, backgroundColor: colors.line, marginVertical: space.xs }} />
        <Line label={t('profit')} value={d.profit} strong tone={d.profit < 0 ? colors.danger : colors.success} />
      </Card>
      <Section title={t('byMethod')}>
        <Card>
          {Object.keys(d.revenue.byMethod).length ? Object.entries(d.revenue.byMethod).map(([m, v]) => <Line key={m} label={tEnum(m)} value={v} />) : <Text variant="small">—</Text>}
          {d.revenue.refunded ? <Line label={t('refundsTotal')} value={-d.revenue.refunded} tone={colors.danger} /> : null}
        </Card>
      </Section>
      <Section title={`${t('staffPayouts')} · ${t('byPerson')}`}>
        <Card>{d.payouts.byStaff.length ? d.payouts.byStaff.map((s) => <Line key={s.staffId} label={`${s.staff} (${s.count})`} value={s.total} />) : <Text variant="small">—</Text>}</Card>
      </Section>
      <Section title={`${t('expenses')} · ${t('byType')}`}>
        <Card>{d.expenses?.byCategory.length ? d.expenses.byCategory.map((c) => <Line key={c.category} label={`${t(`EXP_${c.category}` as TKey)} (${c.count})`} value={c.total} />) : <Text variant="small">—</Text>}</Card>
      </Section>
    </>
  );
}
