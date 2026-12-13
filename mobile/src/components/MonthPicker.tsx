import Feather from '@expo/vector-icons/Feather';
import { useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet } from 'react-native';
import { Text } from '@/components/ui';
import { recentMonths } from '@/lib/finance';
import { monthTitle } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { colors, radius, shadow, space } from '@/theme';

/** A month dropdown: "Dhjetor 2026 ▾", opening the last two years. */
export function MonthPicker({ value, onChange }: { value: string; onChange: (m: string) => void }) {
  const { t, lang } = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={t('pickMonth')} onPress={() => setOpen(true)} style={styles.trigger}>
        <Text variant="bodyMedium">{monthTitle(`${value}-01`, lang)}</Text>
        <Feather name="chevron-down" size={18} color={colors.ink} />
      </Pressable>
      <Modal transparent visible={open} animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={styles.card} onPress={() => {}}>
            <Text variant="heading" style={{ marginBottom: space.sm }}>{t('pickMonth')}</Text>
            <FlatList
              data={recentMonths()}
              keyExtractor={(m) => m}
              renderItem={({ item }) => (
                <Pressable
                  onPress={() => {
                    onChange(item);
                    setOpen(false);
                  }}
                  style={[styles.row, item === value && { backgroundColor: colors.wineSoft }]}
                >
                  <Text variant={item === value ? 'bodyMedium' : 'body'}>{monthTitle(`${item}-01`, lang)}</Text>
                  {item === value ? <Feather name="check" size={18} color={colors.wine} /> : null}
                </Pressable>
              )}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, alignSelf: 'flex-start' },
  backdrop: { flex: 1, backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  card: { width: '100%', maxWidth: 360, maxHeight: '75%', backgroundColor: colors.surface, borderRadius: radius.xl, padding: space.lg, ...shadow },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, paddingHorizontal: space.md, borderRadius: radius.md },
});
