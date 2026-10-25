import SwiftUI
import WidgetKit

struct Snapshot: Codable {
    var netWorth: String
    var emergency: String
    var budget: String
    var wishlist: String
    var recommendation: String
}

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Entry {
        Entry(date: Date(), snapshot: sample)
    }

    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(Entry(date: Date(), snapshot: load() ?? sample))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        let entry = Entry(date: Date(), snapshot: load() ?? sample)
        completion(Timeline(entries: [entry], policy: .after(Date().addingTimeInterval(15 * 60))))
    }

    private var sample: Snapshot {
        Snapshot(
            netWorth: "8640.55",
            emergency: "Emergency fund 2500/10000",
            budget: "Groceries 86.42/400.00",
            wishlist: "Wishlist item 1 300.00/300.00 · Buyable",
            recommendation: "Move surplus to Emergency fund"
        )
    }

    private func load() -> Snapshot? {
        let defaults = UserDefaults(suiteName: "group.app.financeos.mobile")
        guard let data = defaults?.data(forKey: "widgetSnapshot") else { return nil }
        return try? JSONDecoder().decode(Snapshot.self, from: data)
    }
}

struct Entry: TimelineEntry {
    let date: Date
    let snapshot: Snapshot
}

struct FinanceWidgetsEntryView: View {
    var entry: Provider.Entry
    @Environment(\.widgetFamily) var family

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Finance OS").font(.caption.weight(.semibold))
            Text("$\(entry.snapshot.netWorth)").font(.title2.bold())
            if family != .systemSmall {
                Text(entry.snapshot.emergency).font(.caption)
                Text(entry.snapshot.budget).font(.caption)
                Text(entry.snapshot.wishlist).font(.caption.weight(.semibold))
            }
            if family == .systemLarge {
                Text(entry.snapshot.recommendation).font(.caption)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .padding()
    }
}

@main
struct FinanceWidgets: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FinanceWidgets", provider: Provider()) { entry in
            FinanceWidgetsEntryView(entry: entry)
        }
        .configurationDisplayName("Finance OS")
        .description("Net worth, emergency fund, budget health, and wishlist buyability.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}
