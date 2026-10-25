import { formatShare, monthLabel, monthsBack, type SpendingPlanner } from '@finance-os/shared';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { api } from '../api';
import { colors } from '../theme';

type Tx = {
  id: string;
  merchant: string;
  amount: string;
  transactionDate: string;
  account?: { name: string } | null;
};

function usd(value: string) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return `$${value}`;
  return amount.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

function BarChart({
  series,
  average,
  includeIncome,
  onSelect,
}: {
  series: SpendingPlanner['series'];
  average: string;
  includeIncome: boolean;
  onSelect: (key: string) => void;
}) {
  const max = Math.max(
    ...series.flatMap((item) => [Number(item.spent), includeIncome ? Number(item.income) : 0]),
    Number(average),
    1,
  );
  const selected = series.find((item) => item.selected);

  return (
    <View>
      <View style={styles.plot}>
        <View style={[styles.avgLine, { bottom: `${(Number(average) / max) * 100}%` }]} />
        {series.map((item) => (
          <Pressable
            key={item.key}
            style={styles.barCol}
            onPress={() => onSelect(item.key)}
            accessibilityRole="button"
            accessibilityLabel={`${item.label} ${usd(item.spent)}`}
          >
            <View style={styles.barPair}>
              {includeIncome && (
                <View style={[styles.incomeBar, { height: `${Math.max((Number(item.income) / max) * 100, 2)}%` }]} />
              )}
              <View
                style={[
                  styles.spentBar,
                  includeIncome && styles.spentBarNarrow,
                  item.selected && styles.spentBarOn,
                  { height: `${Math.max((Number(item.spent) / max) * 100, 2)}%` },
                ]}
              />
            </View>
            <Text style={[styles.barLabel, item.selected && styles.barLabelOn]}>{item.label}</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.legend}>
        <Text style={styles.muted}>Spending {usd(selected?.spent ?? '0')}</Text>
        {includeIncome && <Text style={styles.muted}>Income {usd(selected?.income ?? '0')}</Text>}
        <Text style={styles.muted}>Average {usd(average)}</Text>
      </View>
    </View>
  );
}

export function AnalyticsScreen() {
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [range, setRange] = useState<SpendingPlanner['range']>('monthly');
  const [includeIncome, setIncludeIncome] = useState(false);
  const [planner, setPlanner] = useState<SpendingPlanner | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [txs, setTxs] = useState<Tx[]>([]);
  const [txLoading, setTxLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .getSpending({ month, range })
      .then((value) => setPlanner(value as SpendingPlanner))
      .catch((err) => setError(err.message));
  }, [month, range]);

  useEffect(() => {
    if (!selected) {
      setTxs([]);
      return;
    }
    setTxLoading(true);
    api
      .listTransactions({ month, range, category: selected, type: 'expense' })
      .then((value) => setTxs(value as Tx[]))
      .catch(() => setTxs([]))
      .finally(() => setTxLoading(false));
  }, [selected, month, range]);

  if (error) return <Text style={styles.error}>{error}</Text>;
  if (!planner) return <ActivityIndicator style={{ marginTop: 40 }} color={colors.accent} />;

  const spentLabel = range === 'monthly' ? 'Spent so far' : 'Gross spending';

  function toggleCategory(name: string) {
    setSelected((current) => (current === name ? null : name));
  }

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text style={styles.title}>Spending planner</Text>
      <Text style={styles.muted}>Tap a category to see its transactions</Text>

      <View style={styles.rangeTabs}>
        {(['monthly', 'quarterly', 'yearly'] as const).map((item) => (
          <Pressable key={item} onPress={() => setRange(item)} style={styles.rangeTab}>
            <Text style={range === item ? styles.rangeOn : styles.rangeOff}>
              {item.charAt(0).toUpperCase() + item.slice(1)}
            </Text>
          </Pressable>
        ))}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.monthRail}>
        {monthsBack(new Date().toISOString().slice(0, 7), 12).map((key) => (
          <Pressable key={key} onPress={() => setMonth(key)} style={month === key ? styles.chipOn : styles.chip}>
            <Text style={month === key ? styles.chipOnText : styles.chipText}>{monthLabel(key)}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <View style={styles.stats}>
        <View style={styles.stat}>
          <Text style={styles.label}>Gross income</Text>
          <Text style={styles.metric}>{usd(planner.income)}</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.label}>{spentLabel}</Text>
          <Text style={styles.metric}>{usd(planner.spent)}</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.label}>Net</Text>
          <Text style={styles.metric}>{usd(planner.net)}</Text>
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.row}>
          <View>
            <Text style={styles.heading}>{planner.title}</Text>
            <Text style={styles.hero}>{usd(planner.spent)}</Text>
            <Text style={styles.muted}>{spentLabel}</Text>
          </View>
          <View style={styles.toggle}>
            <Text style={styles.muted}>Income</Text>
            <Switch value={includeIncome} onValueChange={setIncludeIncome} />
          </View>
        </View>
        <BarChart
          series={planner.series}
          average={planner.averageSpending}
          includeIncome={includeIncome}
          onSelect={setMonth}
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.heading}>Spending by category</Text>
        {planner.categories.length === 0 && <Text style={styles.muted}>No expenses this period.</Text>}
        {planner.categories.map((row) => {
          const open = selected === row.name;
          return (
            <View key={row.name}>
              <Pressable
                onPress={() => toggleCategory(row.name)}
                style={[styles.catRow, open && styles.catRowOn]}
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
              >
                <View style={styles.catName}>
                  <View style={[styles.swatch, { backgroundColor: row.color }]} />
                  <Text style={styles.catTitle}>{row.name}</Text>
                </View>
                <Text style={styles.catAmt}>{usd(row.amount)}</Text>
                <Text style={styles.muted}>{formatShare(row.percent)}</Text>
              </Pressable>
              {open && (
                <View style={styles.drawer}>
                  {txLoading && <ActivityIndicator color={colors.accent} />}
                  {!txLoading && txs.length === 0 && <Text style={styles.muted}>No transactions.</Text>}
                  {txs.map((tx) => (
                    <View key={tx.id} style={styles.txRow}>
                      <View>
                        <Text style={styles.catTitle}>{tx.merchant}</Text>
                        <Text style={styles.muted}>
                          {tx.transactionDate.slice(0, 10)}
                          {tx.account?.name ? ` · ${tx.account.name}` : ''}
                        </Text>
                      </View>
                      <Text style={styles.catAmt}>{usd(tx.amount)}</Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 12, backgroundColor: colors.bg, paddingBottom: 36 },
  title: { fontSize: 28, fontWeight: '700' },
  muted: { color: colors.muted },
  error: { color: colors.over, margin: 16 },
  label: { color: colors.muted, fontSize: 13 },
  metric: { fontSize: 20, fontWeight: '700' },
  heading: { fontWeight: '700', fontSize: 18 },
  hero: { fontSize: 32, fontWeight: '700' },
  card: { backgroundColor: colors.surface, borderRadius: 16, padding: 14, gap: 10 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  toggle: { alignItems: 'flex-end', gap: 4 },
  rangeTabs: { flexDirection: 'row', gap: 16, borderBottomWidth: 1, borderBottomColor: colors.border },
  rangeTab: { paddingBottom: 8 },
  rangeOn: { color: colors.accent, fontWeight: '700' },
  rangeOff: { color: colors.muted, fontWeight: '600' },
  monthRail: { gap: 8, paddingVertical: 4 },
  chip: { backgroundColor: colors.surface, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 8 },
  chipOn: { backgroundColor: colors.accent, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 8 },
  chipText: { color: colors.ink, fontWeight: '600' },
  chipOnText: { color: '#fff', fontWeight: '700' },
  stats: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, backgroundColor: colors.surface, borderRadius: 14, padding: 12, gap: 4 },
  plot: {
    height: 200,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingBottom: 22,
    position: 'relative',
  },
  avgLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderTopWidth: 2,
    borderStyle: 'dashed',
    borderColor: '#9aada7',
  },
  barCol: { flex: 1, height: '100%', justifyContent: 'flex-end', alignItems: 'center' },
  barPair: { flex: 1, width: '100%', flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 3 },
  spentBar: { width: 14, borderTopLeftRadius: 5, borderTopRightRadius: 5, backgroundColor: '#7eb8ae', minHeight: 3 },
  spentBarNarrow: { width: 10 },
  spentBarOn: { backgroundColor: colors.accent },
  incomeBar: {
    width: 10,
    backgroundColor: '#3b82a0',
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    minHeight: 3,
  },
  barLabel: { position: 'absolute', bottom: 0, fontSize: 10, color: colors.muted },
  barLabelOn: { color: colors.ink, fontWeight: '700' },
  legend: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  catRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, paddingHorizontal: 6, borderRadius: 10 },
  catRowOn: { backgroundColor: colors.accentSoft },
  catName: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  catTitle: { fontWeight: '600' },
  swatch: { width: 10, height: 10, borderRadius: 99 },
  catAmt: { fontWeight: '700', width: 90, textAlign: 'right' },
  drawer: { paddingHorizontal: 8, paddingBottom: 8, gap: 8 },
  txRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 },
});
