import Feather from '@expo/vector-icons/Feather';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { Button, ErrorState, Gap, Header, Notice, Screen, Segmented, SkeletonList, Text } from '@/components/ui';
import { Alert } from '@/lib/alert';
import { api } from '@/lib/api';
import { errorText, useT } from '@/lib/i18n';
import { colors, radius, space } from '@/theme';

interface Grid {
  slots: { weekday: number; startTime: string; durationMin: number; className: string; weeks: (string | null)[] }[];
  validUntil: string | null;
  instructors: { id: string; name: string; availability: { weekday: number; startTime: string; endTime: string }[] }[];
}
type Mode = 'all' | '1' | '2' | '3' | '4';
type Cells = Record<string, (string | null)[]>; // "weekday|HH:mm" → instructor per week 1–4

const DAYS = { sq: ['Hën', 'Mar', 'Mër', 'Enj', 'Pre', 'Sht', 'Die'], en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] };
// One soft tone per instructor, so the grid reads at a glance.
const TONES = ['#F3E6E4', '#E6EFE7', '#F6EBD6', '#E4E9F3', '#EFE4F3', '#E3F1F0', '#F3EDE4', '#ECE3D8'];
const TIME_W = 58;

const plus = (hhmm: string, min: number) => {
  const m = Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5)) + min;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
const CELL_W = 74;
const CELL_H = 46;

/**
 * Hours down, weekdays across: who teaches each class, for the whole month or
 * week by week (days 1–7, 8–14, 15–21, 22–end). Saving applies it to the next
 * 3 months and notifies nobody.
 */
export default function TimetableGrid() {
  const qc = useQueryClient();
  const { t, lang } = useT();
  const q = useQuery({ queryKey: ['admin-timetable-grid'], queryFn: () => api<Grid>('GET', '/admin/timetable-grid') });
  const [mode, setMode] = useState<Mode>('all');
  const [cells, setCells] = useState<Cells>({});
  const [dirty, setDirty] = useState(false);
  const [picking, setPicking] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [seeded, setSeeded] = useState<Grid | undefined>(undefined);
  if (q.data && seeded !== q.data) {
    setSeeded(q.data);
    setCells(Object.fromEntries(q.data.slots.map((s) => [`${s.weekday}|${s.startTime}`, [...s.weeks]])));
    setDirty(false);
  }

  const names = useMemo(() => new Map((q.data?.instructors ?? []).map((i) => [i.id, i.name])), [q.data]);
  const tone = (id: string | null) => {
    if (!id) return colors.surface;
    const i = (q.data?.instructors ?? []).findIndex((x) => x.id === id);
    return TONES[(i < 0 ? 0 : i) % TONES.length];
  };
  const slotOf = useMemo(() => new Map((q.data?.slots ?? []).map((x) => [`${x.weekday}|${x.startTime}`, x])), [q.data]);
  // She is offered in a cell only if one of her availability ranges covers the whole class.
  const canTeach = (id: string, key: string) => {
    const slot = slotOf.get(key);
    const who = q.data?.instructors.find((i) => i.id === id);
    if (!slot || !who) return false;
    const end = plus(slot.startTime, slot.durationMin);
    return who.availability.some((a) => a.weekday === slot.weekday && a.startTime <= slot.startTime && a.endTime >= end);
  };
  const firstName = (id: string | null) => (id ? (names.get(id) ?? '?').split(' ')[0] : '—');
  const times = useMemo(() => [...new Set((q.data?.slots ?? []).map((s) => s.startTime))].sort(), [q.data]);

  const save = useMutation({
    mutationFn: () =>
      api<{ changedClasses: number; validUntil: string }>('PUT', '/admin/timetable-grid', {
        body: {
          cells: Object.entries(cells).flatMap(([k, weeks]) => {
            const [weekday, startTime] = k.split('|');
            return weeks.map((instructorId, i) => ({ weekday: Number(weekday), startTime, week: i + 1, instructorId }));
          }),
        },
      }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['admin-timetable-grid'] });
      void qc.invalidateQueries({ queryKey: ['admin-sessions'] });
      Alert.alert(t('saved'), t('gridSaved', { n: r.changedClasses, date: r.validUntil }));
    },
    onError: (e) => Alert.alert('DUA', errorText(e, lang)),
  });

  const choose = (id: string | null) => {
    if (!picking) return;
    const weeks = [...(cells[picking] ?? [null, null, null, null])];
    if (mode === 'all') weeks.fill(id);
    else weeks[Number(mode) - 1] = id;
    setCells({ ...cells, [picking]: weeks });
    setDirty(true);
    setPicking(null);
  };

  const confirmSave = () =>
    Alert.alert(t('gridSaveTitle'), t('gridSaveBody'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('save'), onPress: () => save.mutate() },
    ]);

  const cell = (weekday: number, time: string) => {
    const k = `${weekday}|${time}`;
    const weeks = cells[k];
    if (!weeks) return <View key={k} style={{ width: CELL_W, height: CELL_H, margin: 2 }} />;
    const shown = mode === 'all' ? weeks : [weeks[Number(mode) - 1]];
    const same = shown.every((w) => w === shown[0]);
    return (
      <Pressable
        key={k}
        accessibilityRole="button"
        accessibilityLabel={`${DAYS[lang][weekday - 1]} ${time}`}
        onPress={() => {
          setShowAll(false);
          setPicking(k);
        }}
        style={({ pressed }) => ({
          width: CELL_W,
          height: CELL_H,
          margin: 2,
          borderRadius: radius.sm,
          backgroundColor: same ? tone(shown[0]) : colors.sand,
          borderWidth: 1,
          borderColor: colors.line,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: 4,
          opacity: pressed ? 0.7 : 1,
        })}
      >
        {shown.some((w) => w && !canTeach(w, k)) ? (
          // Someone set here outside her availability.
          <View style={{ position: 'absolute', top: 4, right: 4, width: 7, height: 7, borderRadius: 4, backgroundColor: colors.warning }} />
        ) : null}
        {same ? (
          <Text variant="small" numberOfLines={1} style={{ color: shown[0] ? colors.ink : colors.muted, fontWeight: '600' }}>{firstName(shown[0])}</Text>
        ) : (
          // Full month view with different instructors per week: one initial per week.
          <Text variant="caption" numberOfLines={1} style={{ color: colors.ink }}>{weeks.map((w) => (w ? firstName(w)[0] : '–')).join(' · ')}</Text>
        )}
      </Pressable>
    );
  };

  return (
    <Screen>
      <Header title={t('instructorGrid')} back />
      {q.isPending ? (
        <SkeletonList count={5} />
      ) : !q.data ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <>
          <Segmented
            options={[
              { value: 'all', label: t('fullMonth') },
              { value: '1', label: t('weekN', { n: 1 }) },
              { value: '2', label: t('weekN', { n: 2 }) },
              { value: '3', label: t('weekN', { n: 3 }) },
              { value: '4', label: t('weekN', { n: 4 }) },
            ]}
            value={mode}
            onChange={setMode}
          />
          <Gap h={space.sm} />
          <Text variant="caption">{mode === 'all' ? t('fullMonthHint') : t('weekNHint', { n: Number(mode), days: ['1–7', '8–14', '15–21', '22–31'][Number(mode) - 1] })}</Text>
          <Gap h={space.md} />

          {!times.length ? (
            <Notice text={t('gridEmpty')} />
          ) : (
            <View style={{ flexDirection: 'row' }}>
              {/* Hours stay put; the days scroll sideways. */}
              <View style={{ width: TIME_W }}>
                <View style={{ height: 28 }} />
                {times.map((tm) => (
                  <View key={tm} style={{ height: CELL_H, margin: 2, justifyContent: 'center' }}>
                    <Text variant="small" style={{ fontWeight: '600', color: colors.ink }}>{tm}</Text>
                  </View>
                ))}
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View>
                  <View style={{ flexDirection: 'row', height: 28 }}>
                    {DAYS[lang].map((d) => (
                      <View key={d} style={{ width: CELL_W, marginHorizontal: 2, alignItems: 'center', justifyContent: 'center' }}>
                        <Text variant="caption" style={{ fontWeight: '600', color: colors.inkSoft }}>{d}</Text>
                      </View>
                    ))}
                  </View>
                  {times.map((tm) => (
                    <View key={tm} style={{ flexDirection: 'row' }}>
                      {[1, 2, 3, 4, 5, 6, 7].map((wd) => cell(wd, tm))}
                    </View>
                  ))}
                </View>
              </ScrollView>
            </View>
          )}

          <Gap h={space.lg} />
          <Text variant="caption">{t('gridDotHint')}</Text>
          <Gap h={space.sm} />
          <Notice text={t('gridNoNotify')} icon="bell-off" />
          {q.data.validUntil ? (
            <>
              <Gap h={space.sm} />
              <Text variant="caption">{t('gridValidUntil', { date: q.data.validUntil })}</Text>
            </>
          ) : null}
          <Gap h={space.md} />
          <Button title={t('save')} onPress={confirmSave} loading={save.isPending} disabled={!dirty} />
          <Gap h={space.xl} />
        </>
      )}

      <Modal visible={!!picking} transparent animationType="fade" onRequestClose={() => setPicking(null)}>
        <Pressable style={{ flex: 1, backgroundColor: colors.overlay, justifyContent: 'center', padding: space.xl }} onPress={() => setPicking(null)}>
          <Pressable style={{ backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, maxHeight: '80%' }}>
            {picking ? (
              <Text variant="heading">
                {DAYS[lang][Number(picking.split('|')[0]) - 1]} {picking.split('|')[1]} · {mode === 'all' ? t('fullMonth') : t('weekN', { n: Number(mode) })}
              </Text>
            ) : null}
            <Gap h={space.md} />
            {picking ? (
              <Segmented
                options={[{ value: 'avail', label: t('availableInstructors') }, { value: 'all', label: t('showAllInstructors') }]}
                value={showAll ? 'all' : 'avail'}
                onChange={(v) => setShowAll(v === 'all')}
              />
            ) : null}
            <Gap h={space.sm} />
            <ScrollView>
              {picking && !showAll && !(q.data?.instructors ?? []).some((i) => canTeach(i.id, picking)) ? <Text variant="small">{t('noneAvailable')}</Text> : null}
              {(q.data?.instructors ?? [])
                .filter((i) => picking && (showAll || canTeach(i.id, picking)))
                .map((i) => (
                  <PickRow key={i.id} label={i.name} sub={picking && !canTeach(i.id, picking) ? t('notAvailable') : undefined} color={tone(i.id)} onPress={() => choose(i.id)} />
                ))}
              <PickRow label={t('noInstructor')} color={colors.surface} onPress={() => choose(null)} />
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </Screen>
  );
}

function PickRow({ label, sub, color, onPress }: { label: string; sub?: string; color: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12, opacity: pressed ? 0.6 : 1 })}>
      <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: color, borderWidth: 1, borderColor: colors.line }} />
      <View style={{ flex: 1 }}>
        <Text variant="bodyMedium">{label}</Text>
        {sub ? <Text variant="caption" style={{ color: colors.warning }}>{sub}</Text> : null}
      </View>
      <Feather name="chevron-right" size={16} color={colors.muted} />
    </Pressable>
  );
}
