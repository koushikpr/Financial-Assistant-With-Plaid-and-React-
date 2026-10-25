import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api } from '../api';
import { BudgetHealthDonuts } from '../BudgetHealthDonuts';
import { colors } from '../theme';

type Widgets = {
  month: string;
  availableMoney: string;
  leftoverSpend: string;
  plannedSavings: string;
  netWorth: { assets: string; liabilities: string; netWorth: string };
  emergencyFund: { name: string; allocated: string; target: string; percent: number; remaining: string } | null;
  indiaNetWorth?: { usdAmount: string; inrAmount: string; count: number };
  avgMonthlyExpenses?: string;
  netWorthAfterTax?: string;
  taxReserve?: {
    ytdTax: string;
    setAside: string;
    remaining: string;
    surplus: string;
    percent: number;
    funded: boolean;
    accountNames: string[];
  };
  spendingDelta: { current: string; previous: string; change: string; percentChange: number | null };
  incomeDelta: { current: string; previous: string; change: string; percentChange: number | null };
  budgetHealth: Array<{
    categoryId: string;
    categoryName: string;
    spent: string;
    limitAmount: string;
    remaining: string;
    percentUsed: number;
    status: string;
    projectedMonthEnd: string;
  }>;
  recommendations: Array<{ id: string; title: string; why: string; impact: string; action: string }>;
  wishlistCards: Array<{
    id: string;
    name: string;
    price: string;
    affordable: boolean;
    impact: string;
  }>;
  accounts: Array<{
    id: string;
    name: string;
    type: string;
    institutionName: string | null;
    available: string;
    current: string;
    isLiability: boolean;
    labeledItem: { itemName: string; label: string; buyable: boolean; funded: string; price: string } | null;
    coverages: Array<{ itemName: string; label: string; buyable: boolean }>;
  }>;
};

function money(value: string) {
  const n = Number(value);
  return `$${Number.isFinite(n) ? n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : value}`;
}

export function WidgetsHome() {
  const [data, setData] = useState<Widgets | null>(null);
  const [error, setError] = useState('');
  const [showAllRecs, setShowAllRecs] = useState(false);

  useEffect(() => {
    api
      .getWidgets()
      .then((value) => setData(value as Widgets))
      .catch((err) => setError(err.message));
  }, []);

  if (error) return <Text style={styles.error}>{error}</Text>;
  if (!data) return <ActivityIndicator style={{ marginTop: 40 }} color={colors.accent} />;

  return (
    <ScrollView contentContainerStyle={styles.page} accessibilityLabel="Widgets">
      <Text style={styles.kicker}>Widgets</Text>
      <Text style={styles.title}>Your money at a glance</Text>
      <Text style={styles.muted}>Period {data.month} · Chase-style snapshot</Text>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}>
        <Stat
          label="US net worth"
          value={money(data.netWorth.netWorth)}
          detail={`US banks ${money(data.netWorth.assets)} · Cards ${money(data.netWorth.liabilities)}`}
        />
        <Stat
          label="Net worth after tax"
          value={money(data.netWorthAfterTax ?? data.netWorth.netWorth)}
          detail={
            data.taxReserve
              ? `YTD tax ${money(data.taxReserve.ytdTax)}`
              : 'After estimated YTD tax'
          }
        />
        <Stat
          label="Indian Net Worth"
          value={money(data.indiaNetWorth?.usdAmount ?? '0')}
          detail={`${data.indiaNetWorth?.count ?? 0} sends`}
        />
        <Stat
          label="YTD tax"
          value={data.taxReserve ? money(data.taxReserve.ytdTax) : '—'}
          detail={
            data.taxReserve
              ? `Set aside ${money(data.taxReserve.setAside)}`
              : 'Wells Fargo is tax set-aside'
          }
        />
        <Stat
          label="Avg Monthly Expenses"
          value={money(data.avgMonthlyExpenses ?? '0')}
          detail={`This month ${money(data.spendingDelta.current)}`}
        />
      </ScrollView>

      <View style={styles.split}>
        <View style={styles.widget}>
          <Text style={styles.widgetTitle}>Budget health</Text>
          <BudgetHealthDonuts items={data.budgetHealth} />
        </View>

        <View style={styles.widget}>
          <Text style={styles.widgetTitle}>Smart recommendations</Text>
          <View style={styles.recList}>
            {data.recommendations.length === 0 ? (
              <Text style={styles.muted}>Nothing needs attention.</Text>
            ) : (
              (showAllRecs ? data.recommendations : data.recommendations.slice(0, 2)).map((item) => (
                <View key={item.id} style={styles.recCard}>
                  <Text style={styles.heading}>{item.title}</Text>
                  <Text style={styles.body}>{item.why}</Text>
                  <Text style={styles.muted}>{item.impact}</Text>
                  <Text style={styles.action}>{item.action}</Text>
                </View>
              ))
            )}
          </View>
          {data.recommendations.length > 2 && (
            <Pressable style={styles.seeMore} onPress={() => setShowAllRecs((value) => !value)}>
              <Text style={styles.seeMoreText}>{showAllRecs ? 'See less' : 'See more'}</Text>
              <Text style={[styles.seeMoreChevron, showAllRecs && styles.seeMoreChevronOpen]}>⌄</Text>
            </Pressable>
          )}
        </View>
      </View>

      <View style={styles.widget}>
        <Text style={styles.widgetTitle}>Wishlist</Text>
        {data.wishlistCards.length === 0 && <Text style={styles.muted}>Add items to see buyability.</Text>}
        {data.wishlistCards.map((item, index) => (
          <View key={item.id} style={styles.listRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.heading}>
                {index + 1}. {item.name}
              </Text>
              <Text style={styles.muted}>{item.impact}</Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.heading}>{money(item.price)}</Text>
              <Text style={{ color: item.affordable ? colors.healthy : colors.watch, fontWeight: '700' }}>
                {item.affordable ? 'Buyable' : 'Wait'}
              </Text>
            </View>
          </View>
        ))}
      </View>

      <View style={styles.widget}>
        <Text style={styles.widgetTitle}>Accounts</Text>
        {data.accounts.map((account) => (
          <View key={account.id} style={styles.accountCard}>
            <Text style={styles.muted}>
              {account.institutionName ?? 'Manual'} · {account.type}
            </Text>
            <Text style={styles.heading}>{account.name}</Text>
            <Text style={styles.metric}>{money(account.isLiability ? account.current : account.available)}</Text>
            {account.labeledItem && (
              <Text style={{ color: account.labeledItem.buyable ? colors.healthy : colors.watch, fontWeight: '700' }}>
                {account.labeledItem.itemName} {account.labeledItem.label}
              </Text>
            )}
            {account.coverages.slice(0, 3).map((item) => (
              <Text key={item.itemName} style={styles.muted}>
                {item.itemName} · {item.label}
              </Text>
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

function Stat({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.muted}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.muted}>{detail}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 14, backgroundColor: colors.bg, paddingBottom: 40 },
  kicker: { color: colors.accent, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase', fontSize: 12 },
  title: { fontSize: 28, fontWeight: '700', color: colors.ink },
  muted: { color: colors.muted, fontSize: 13 },
  error: { color: colors.over, padding: 16 },
  rail: { gap: 10, paddingRight: 8 },
  split: { gap: 12 },
  widget: { backgroundColor: colors.surface, borderRadius: 18, padding: 14, gap: 10 },
  widgetTitle: { fontSize: 16, fontWeight: '700', color: colors.ink },
  heading: { fontSize: 15, fontWeight: '700', color: colors.ink },
  body: { color: colors.ink, fontSize: 14 },
  metric: { fontSize: 26, fontWeight: '700', color: colors.ink },
  action: { color: colors.accent, fontWeight: '700' },
  stat: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    padding: 14,
    width: 200,
    gap: 4,
  },
  statValue: { fontSize: 22, fontWeight: '700', color: colors.ink },
  tabs: { gap: 8 },
  tab: { backgroundColor: colors.accentSoft, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 99 },
  tabOn: { backgroundColor: colors.accent },
  tabText: { color: colors.accent, fontWeight: '700' },
  tabTextOn: { color: '#fff' },
  bar: { height: 8, backgroundColor: '#e7eeeb', borderRadius: 99, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 99 },
  recList: { gap: 10 },
  recCard: { width: '100%', backgroundColor: colors.accentSoft, borderRadius: 14, padding: 12, gap: 6 },
  seeMore: { alignItems: 'center', paddingVertical: 8, gap: 4, marginTop: 'auto' },
  seeMoreText: { color: '#9aa8a3', fontSize: 15, fontWeight: '500', lineHeight: 20 },
  seeMoreChevron: { color: '#9aa8a3', fontSize: 14, lineHeight: 16 },
  seeMoreChevronOpen: { transform: [{ rotate: '180deg' }] },
  listRow: { flexDirection: 'row', gap: 10, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  accountCard: { gap: 4, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
