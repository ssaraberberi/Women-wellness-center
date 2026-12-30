import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Alert } from '@/lib/alert';
import { Button, Chip, Field, Gap, Header, Notice, Screen, Segmented, SkeletonList, Text } from '@/components/ui';
import { api } from '@/lib/api';
import { EUR_RATE, EXPENSE_CATEGORIES, currentMonth, type ExpenseCategory, type ExpenseLine } from '@/lib/finance';
import { lek, todayISO } from '@/lib/format';
import { errorText, useT, type TKey } from '@/lib/i18n';
import { space } from '@/theme';

/** Add or correct one of the studio's own costs: rent, electricity, water… */
export default function ExpenseForm() {
  const { id, month } = useLocalSearchParams<{ id?: string; month?: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const { t, lang } = useT();
  // Editing: the cost comes from its month's list.
  const existing = useQuery({
    queryKey: ['finance', 'expenses', month ?? currentMonth()],
    queryFn: () => api<{ lines: ExpenseLine[] }>('GET', `/admin/finance/expenses?month=${month ?? currentMonth()}`),
    enabled: !!id,
  });
  const x = id ? existing.data?.lines.find((l) => l.id === id) : undefined;

  const [category, setCategory] = useState<ExpenseCategory | ''>('');
  const [currency, setCurrency] = useState<'ALL' | 'EUR'>('ALL');
  const [amount, setAmount] = useState('');
  const [paidOn, setPaidOn] = useState(todayISO());
  const [method, setMethod] = useState<'CASH' | 'BANK'>('CASH');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  if (x && loadedFor !== x.id) {
    setLoadedFor(x.id);
    setCategory(x.category);
    setCurrency(x.currency);
    setAmount(x.currency === 'EUR' && x.amountEur !== null ? String(x.amountEur) : String(x.amount));
    setPaidOn(x.paidOn);
    setMethod(x.method);
    setNote(x.note ?? '');
  }

  const done = () => {
    void qc.invalidateQueries({ queryKey: ['finance'] });
    router.back();
  };
  const save = useMutation({
    mutationFn: () => api(id ? 'PUT' : 'POST', id ? `/admin/expenses/${id}` : '/admin/expenses', { body: { category, currency, ...(currency === 'EUR' ? { amountEur: eur } : { amount: Number(amount) }), paidOn, method, note: note.trim() || undefined } }),
    onSuccess: done,
    onError: (e) => setError(errorText(e, lang)),
  });
  const remove = useMutation({ mutationFn: () => api('DELETE', `/admin/expenses/${id}`), onSuccess: done, onError: (e) => setError(errorText(e, lang)) });

  // Euros may carry cents: "350,50" or "350.50".
  const eur = Math.round(Number(amount.replace(',', '.')) * 100) / 100;
  const submit = () => {
    if (!category) return setError(t('expenseType'));
    if (currency === 'EUR' ? !(eur > 0) : !Number(amount)) return setError(t('badAmount'));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn)) return setError(t('badDate'));
    setError(null);
    save.mutate();
  };

  return (
    <Screen>
      <Header title={id ? t('editExpense') : t('addExpense')} back />
      {id && existing.isPending ? (
        <SkeletonList count={3} />
      ) : (
        <>
          <Text variant="label">{t('expenseType')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm }}>
            {EXPENSE_CATEGORIES.map((c) => (
              <Chip key={c} label={t(`EXP_${c}` as TKey)} active={category === c} onPress={() => setCategory(c)} />
            ))}
          </View>
          <Gap h={space.lg} />
          <Text variant="label">{t('currency')}</Text>
          <Gap h={space.sm} />
          <Segmented
            options={[{ value: 'ALL', label: 'L' }, { value: 'EUR', label: '€' }]}
            value={currency}
            onChange={(c) => {
              setCurrency(c);
              setAmount('');
            }}
          />
          <Gap h={space.md} />
          {currency === 'EUR' ? (
            <>
              <Field label={t('amountEur')} value={amount} onChangeText={(v) => setAmount(v.replace(/[^\d.,]/g, '').slice(0, 10))} keyboardType="decimal-pad" />
              {eur > 0 ? <Text variant="small" style={{ marginTop: -space.sm, marginBottom: space.md }}>{t('eurConverted', { lek: lek(Math.round(eur * EUR_RATE)), rate: EUR_RATE })}</Text> : null}
            </>
          ) : (
            <Field label={t('amountLek')} value={amount} onChangeText={(v) => setAmount(v.replace(/\D/g, '').slice(0, 9))} keyboardType="number-pad" />
          )}
          <Field label={t('paidOnDate')} value={paidOn} onChangeText={setPaidOn} autoCapitalize="none" />
          <Text variant="label">{t('payoutMethod')}</Text>
          <Gap h={space.sm} />
          <Segmented options={[{ value: 'CASH', label: t('CASH') }, { value: 'BANK', label: t('BANK') }]} value={method} onChange={setMethod} />
          <Gap h={space.md} />
          <Field label={t('expenseNote')} value={note} onChangeText={setNote} maxLength={300} />
          {error ? <Notice tone="danger" icon="alert-circle" text={error} /> : null}
          <Button title={t('save')} onPress={submit} loading={save.isPending} />
          {id ? (
            <Button
              variant="ghost"
              title={t('deleteExpense')}
              onPress={() =>
                Alert.alert(t('deleteExpenseQ'), '', [
                  { text: t('cancel'), style: 'cancel' },
                  { text: t('deleteExpense'), style: 'destructive', onPress: () => remove.mutate() },
                ])
              }
            />
          ) : null}
        </>
      )}
    </Screen>
  );
}
