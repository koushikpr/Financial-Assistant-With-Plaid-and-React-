import { colorForCategory, partitionBudgets } from '@finance-os/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from './theme';

type Item = {
  categoryId: string;
  categoryName: string;
  spent: string;
  limitAmount: string;
  remaining: string;
  percentUsed: number;
  status: string;
};

function money(value: string) {
  const n = Number(value);
  return `$${Number.isFinite(n) ? n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : value}`;
}

function Donut({ item }: { item: Item }) {
  const spentN = Number(item.spent);
  const limitN = Number(item.limitAmount);
  const used = limitN > 0 ? item.percentUsed : spentN > 0 ? 100 : 0;
  const color = used >= 100 && spentN > 0 ? colors.over : colorForCategory(item.categoryName);
  return (
    <View style={styles.card}>
      <View style={[styles.ring, { borderColor: color }]}>
        <Text style={styles.pct}>{Math.round(used)}%</Text>
        <Text style={styles.used}>used</Text>
      </View>
      <Text style={styles.name}>{item.categoryName}</Text>
      <Text style={styles.muted}>
        {limitN > 0 ? `${money(item.spent)} / ${money(item.limitAmount)}` : `${money(item.spent)} spent`}
      </Text>
    </View>
  );
}

export function BudgetHealthDonuts({ items }: { items: Item[] }) {
  const [open, setOpen] = useState(false);
  const [extraId, setExtraId] = useState('');
  const { featured, more } = partitionBudgets(items);
  const extra = more.find((item) => item.categoryId === extraId);
  const visible = extra ? [...featured, extra] : featured;

  if (featured.length === 0 && more.length === 0) {
    return <Text style={styles.muted}>Add Groceries, Rent, Bills & Utilities, or Amazon / Shopping budgets.</Text>;
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.grid}>
        {visible.map((item) => (
          <Donut key={item.categoryId} item={item} />
        ))}
      </View>
      {more.length > 0 && (
        <View style={styles.moreBox}>
          <Pressable style={styles.moreBtn} onPress={() => setOpen((value) => !value)} accessibilityRole="button">
            <Text style={styles.fadeText}>{open ? 'See less' : 'See more'}</Text>
            <Text style={[styles.chevron, open && styles.chevronOpen]}>⌄</Text>
          </Pressable>
          {open && (
            <View>
              <Pressable
                style={styles.moreRow}
                onPress={() => {
                  setExtraId('');
                  setOpen(false);
                }}
              >
                <Text style={styles.muted}>Featured only</Text>
              </Pressable>
              {more.map((item) => (
                <Pressable
                  key={item.categoryId}
                  style={styles.moreRow}
                  onPress={() => {
                    setExtraId(item.categoryId);
                    setOpen(false);
                  }}
                >
                  <Text style={styles.name}>{item.categoryName}</Text>
                  <Text style={styles.muted}>{money(item.spent)}</Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12, maxWidth: 340 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  card: { width: 150, alignItems: 'center', gap: 6 },
  ring: {
    width: 108,
    height: 108,
    borderRadius: 54,
    borderWidth: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  pct: { color: colors.ink, fontSize: 20, fontWeight: '700' },
  used: { color: colors.muted, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.4 },
  name: { color: colors.ink, fontWeight: '700', fontSize: 13 },
  muted: { color: colors.muted, fontSize: 12 },
  fadeText: { color: '#9aa8a3', fontSize: 15, fontWeight: '500', lineHeight: 20 },
  chevron: { color: '#9aa8a3', fontSize: 14, lineHeight: 16, marginTop: 4 },
  chevronOpen: { transform: [{ rotate: '180deg' }] },
  moreBox: { overflow: 'hidden' },
  moreBtn: {
    alignItems: 'center',
    paddingVertical: 8,
    backgroundColor: 'transparent',
  },
  moreRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
});
