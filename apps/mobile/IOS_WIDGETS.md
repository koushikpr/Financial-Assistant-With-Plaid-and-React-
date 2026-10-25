# iOS widgets and TestFlight build

The Expo app already has an in-app **Widgets** tab (budget-health tabs, recommendations rail, wishlist, multi-account buyable labels, Chase-style net worth / emergency stats).

Home-screen WidgetKit is a native extension. The Swift source lives in `targets/widget/FinanceWidgets.swift`.

## Why a native target

iOS widgets cannot render React Native views. They read a small JSON snapshot from an App Group (`group.app.financeos.mobile`) and refresh about every 15 minutes.

1. `npx expo prebuild --platform ios`
2. In Xcode, add a **Widget Extension** target named `FinanceWidgets` (bundle `app.financeos.mobile.widgets`).
3. Replace the generated Swift with `targets/widget/FinanceWidgets.swift`.
4. Enable the App Group on both the app and the widget.
5. After login, write `toIosWidgetPayload()` from `src/widgetSnapshot.ts` into `UserDefaults(suiteName: "group.app.financeos.mobile")` via a tiny native module or `expo-widgets` when you add one.

Until that module exists, the widget shows the sample snapshot in the Swift file (same shape as `/analytics/widgets`).

## iOS build

```bash
cd apps/mobile
npx eas login
npx eas build --platform ios --profile preview
```

Use a physical iPhone or TestFlight to add the widget: long-press Home Screen → Add Widget → Finance OS.
