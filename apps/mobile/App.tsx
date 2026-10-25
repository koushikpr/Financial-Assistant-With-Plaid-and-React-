import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Button, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { api, clearMobileSession, persistMobileSession } from './src/api';
import { AnalyticsScreen } from './src/screens/AnalyticsScreen';
import { BudgetHealthDonuts } from './src/BudgetHealthDonuts';
import { WidgetsHome } from './src/screens/WidgetsHome';

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

function Field({
  label,
  value,
  onChange,
  secure,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  secure?: boolean;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.muted}>{label}</Text>
      <TextInput style={styles.input} value={value} onChangeText={onChange} secureTextEntry={secure} />
    </View>
  );
}

function LoginScreen({ onAuthed }: { onAuthed: () => void }) {
  const [email, setEmail] = useState('demo@finance.local');
  const [password, setPassword] = useState('Demo1234!');
  const [error, setError] = useState('');

  return (
    <View style={styles.center}>
      <Text style={styles.title}>Finance OS</Text>
      <Field label="Email" value={email} onChange={setEmail} />
      <Field label="Password" value={password} onChange={setPassword} secure />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button
        title="Sign in"
        onPress={() => {
          api
            .login({ email, password })
            .then(async (result) => {
              const payload = result as { accessToken: string };
              await persistMobileSession(payload.accessToken);
              onAuthed();
            })
            .catch((err) => setError(err.message));
        }}
      />
    </View>
  );
}


function TransactionsScreen() {
  const [rows, setRows] = useState<any[]>([]);
  useEffect(() => {
    api.listTransactions().then((value) => setRows(value as any[])).catch(() => undefined);
  }, []);
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text style={styles.title}>Transactions</Text>
      {rows.map((row) => (
        <View key={row.id} style={styles.card}>
          <Text style={styles.heading}>{row.merchant}</Text>
          <Text>
            ${row.amount} · {row.category?.name ?? row.categorizationStatus}
          </Text>
        </View>
      ))}
    </ScrollView>
  );
}

function BudgetsScreen() {
  const [data, setData] = useState<any>(null);
  useEffect(() => {
    api.listBudgets().then(setData).catch(() => undefined);
  }, []);
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text style={styles.title}>Budgets</Text>
      <BudgetHealthDonuts items={data?.snapshots ?? []} />
    </ScrollView>
  );
}

function SavingsScreen() {
  const [goals, setGoals] = useState<any[]>([]);
  useEffect(() => {
    api.listGoals().then((value) => setGoals(value as any[])).catch(() => undefined);
  }, []);
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text style={styles.title}>Savings</Text>
      {goals.map((goal) => (
        <View key={goal.id} style={styles.card}>
          <Text style={styles.heading}>{goal.name}</Text>
          <Text>
            ${goal.currentAmount} of ${goal.targetAmount}
          </Text>
        </View>
      ))}
    </ScrollView>
  );
}

function MoreList({ navigation }: { navigation: any }) {
  return (
    <ScrollView contentContainerStyle={styles.page}>
      {[
        ['Goals', 'Savings goals'],
        ['Wishlist', 'Wishlist'],
        ['Subscriptions', 'Subscriptions'],
        ['Transfers', 'Transfers'],
        ['Assistant', 'AI Assistant'],
        ['Settings', 'Settings'],
      ].map(([route, label]) => (
        <Pressable key={route} style={styles.card} onPress={() => navigation.navigate(route)}>
          <Text style={styles.heading}>{label}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function SimpleList({ loader }: { loader: () => Promise<unknown> }) {
  const [rows, setRows] = useState<any>(null);
  useEffect(() => {
    loader().then(setRows).catch(() => undefined);
  }, [loader]);
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text>{JSON.stringify(rows, null, 2)}</Text>
    </ScrollView>
  );
}

function SettingsScreen({ onLogout }: { onLogout: () => void }) {
  const [rent, setRent] = useState('0.00');
  useEffect(() => {
    api.getSettings().then((value) => setRent((value as { rentAmount: string }).rentAmount));
  }, []);
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text style={styles.title}>Settings</Text>
      <Field label="Rent / fixed housing" value={rent} onChange={setRent} />
      <Button title="Save rent" onPress={() => void api.patchSettings({ rentAmount: rent })} />
      <Button
        title="Sign out"
        onPress={() => {
          void api.logout().finally(async () => {
            await clearMobileSession();
            onLogout();
          });
        }}
      />
    </ScrollView>
  );
}

function MoreStack({ onLogout }: { onLogout: () => void }) {
  return (
    <Stack.Navigator>
      <Stack.Screen name="MoreHome" component={MoreList} options={{ title: 'More' }} />
      <Stack.Screen name="Goals" component={SavingsScreen} />
      <Stack.Screen name="Wishlist">
        {() => <SimpleList loader={() => api.listWishlist()} />}
      </Stack.Screen>
      <Stack.Screen name="Subscriptions">
        {() => <SimpleList loader={() => api.listSubscriptions()} />}
      </Stack.Screen>
      <Stack.Screen name="Transfers">
        {() => <SimpleList loader={() => api.listTransfers()} />}
      </Stack.Screen>
      <Stack.Screen name="Assistant">
        {() => <SimpleList loader={() => api.monthlyReview()} />}
      </Stack.Screen>
      <Stack.Screen name="Settings">
        {() => <SettingsScreen onLogout={onLogout} />}
      </Stack.Screen>
    </Stack.Navigator>
  );
}

export function App() {
  const [ready, setReady] = useState(false);
  const [authed, setAuthed] = useState(false);

  useEffect(() => {
    api
      .me()
      .then(() => setAuthed(true))
      .catch(() => setAuthed(false))
      .finally(() => setReady(true));
  }, []);

  if (!ready) return <ActivityIndicator style={{ marginTop: 40 }} />;
  if (!authed) return <LoginScreen onAuthed={() => setAuthed(true)} />;

  return (
    <NavigationContainer>
      <StatusBar style="dark" />
      <Tab.Navigator screenOptions={{ headerTitleStyle: { fontWeight: '700' } }}>
        <Tab.Screen name="Widgets" component={WidgetsHome} />
        <Tab.Screen name="Analytics" component={AnalyticsScreen} />
        <Tab.Screen name="Activity" component={TransactionsScreen} />
        <Tab.Screen name="Budgets" component={BudgetsScreen} />
        <Tab.Screen name="More">{() => <MoreStack onLogout={() => setAuthed(false)} />}</Tab.Screen>
      </Tab.Navigator>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 12, backgroundColor: '#f4f7f6' },
  center: { flex: 1, justifyContent: 'center', padding: 24, gap: 12, backgroundColor: '#f4f7f6' },
  title: { fontSize: 28, fontWeight: '700' },
  heading: { fontSize: 16, fontWeight: '700' },
  metric: { fontSize: 28, fontWeight: '700' },
  muted: { color: '#5b6b66' },
  error: { color: '#b42318' },
  card: { backgroundColor: '#fff', padding: 14, borderRadius: 14, gap: 6 },
  input: { borderWidth: 1, borderColor: '#d7e2de', borderRadius: 10, padding: 10, backgroundColor: '#fff' },
});
