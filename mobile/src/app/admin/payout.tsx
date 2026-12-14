import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Alert } from '@/lib/alert';
import { Button, Chip, Field, Gap, Header, Notice, Screen, Segmented, SkeletonList, Text } from '@/components/ui';
import { api } from '@/lib/api';
import { currentMonth, type PayoutLine } from '@/lib/finance';
import { todayISO } from '@/lib/format';
import { errorText, useT } from '@/lib/i18n';
import { space } from '@/theme';

interface StaffRow {
  id: string;
  name: string;
  status: string;
  staff: { isInstructor: boolean; isTherapist: boolean; active: boolean } | null;
}

export default function PayoutForm() {
  const { id, month } = useLocalSearchParams<{ id?: string; month?: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const { t, lang } = useT();
  const staff = useQuery({ queryKey: ['admin-staff'], queryFn: () => api<StaffRow[]>('GET', '/admin/staff') });
  // Editing: the payout comes from its month's list.
  const existing = useQuery({
    queryKey: ['finance', 'payouts', month ?? currentMonth()],
    queryFn: () => api<{ lines: PayoutLine[] }>('GET', `/admin/finance/payouts?month=${month ?? currentMonth()}`),
    enabled: !!id,
  });
  const p = id ? existing.data?.lines.find((l) => l.id === id) : undefined;

  const [staffId, setStaffId] = useState('');
  const [amount, setAmount] = useState('');
  const [paidOn, setPaidOn] = useState(todayISO());
  const [method, setMethod] = useState<'CASH' | 'BANK'>('CASH');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  if (p && loadedFor !== p.id) {
    setLoadedFor(p.id);
    setStaffId(p.staffId);
    setAmount(String(p.amount));
    setPaidOn(p.paidOn);
    setMethod(p.method);
    setNote(p.note ?? '');
  }

  const done = () => {
    void qc.invalidateQueries({ queryKey: ['finance'] });
    router.back();
  };
  const save = useMutation({
    mutationFn: () => api(id ? 'PUT' : 'POST', id ? `/admin/payouts/${id}` : '/admin/payouts', { body: { staffId, amount: Number(amount), paidOn, method, note: note.trim() || undefined } }),
    onSuccess: done,
    onError: (e) => setError(errorText(e, lang)),
  });
  const remove = useMutation({ mutationFn: () => api('DELETE', `/admin/payouts/${id}`), onSuccess: done, onError: (e) => setError(errorText(e, lang)) });

  const submit = () => {
    if (!staffId) return setError(t('pickStaff'));
    if (amount === '' || (!p?.auto && !Number(amount))) return setError(t('badAmount'));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn)) return setError(t('badDate'));
    setError(null);
    save.mutate();
  };

  const people = (staff.data ?? []).filter((s) => s.staff && (s.staff.isInstructor || s.staff.isTherapist) && (s.staff.active || s.id === staffId));
  return (
    <Screen>
      <Header title={id ? t('editPayout') : t('addPayout')} back />
      {staff.isPending || (id && existing.isPending) ? (
        <SkeletonList count={3} />
      ) : (
        <>
          <Text variant="label">{t('payoutTo')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm }}>
            {people.map((s) => (
              <Chip key={s.id} label={s.name} active={staffId === s.id} onPress={() => setStaffId(s.id)} />
            ))}
          </View>
          <Gap h={space.lg} />
          <Field label={t('amountLek')} value={amount} onChangeText={(v) => setAmount(v.replace(/\D/g, '').slice(0, 8))} keyboardType="number-pad" />
          <Field label={t('paidOnDate')} value={paidOn} onChangeText={setPaidOn} autoCapitalize="none" />
          <Text variant="label">{t('payoutMethod')}</Text>
          <Gap h={space.sm} />
          <Segmented options={[{ value: 'CASH', label: t('CASH') }, { value: 'BANK', label: t('BANK') }]} value={method} onChange={setMethod} />
          <Gap h={space.md} />
          <Field label={t('payoutNote')} value={note} onChangeText={setNote} maxLength={300} />
          {error ? <Notice tone="danger" icon="alert-circle" text={error} /> : null}
          <Button title={t('save')} onPress={submit} loading={save.isPending} />
          {p?.auto ? <Notice text={t('autoPayNote')} /> : null}
          {id && !p?.auto ? (
            <Button
              variant="ghost"
              title={t('deletePayout')}
              onPress={() =>
                Alert.alert(t('deletePayoutQ'), '', [
                  { text: t('cancel'), style: 'cancel' },
                  { text: t('deletePayout'), style: 'destructive', onPress: () => remove.mutate() },
                ])
              }
            />
          ) : null}
        </>
      )}
    </Screen>
  );
}
