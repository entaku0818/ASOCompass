import SwiftUI

/// A sibling of the row selection gesture: expanding never selects/deletes a keyword.
struct KeywordTopAppsView: View {
    let keyword: Keyword
    let app: ASOApp
    let results: [KeywordSearchApp]
    let isLoading: Bool
    let failed: Bool
    let retry: () -> Void
    @State private var expanded = false

    private var sorted: [KeywordSearchApp] { results.sorted { $0.rank < $1.rank } }

    var body: some View {
        Group {
            if isLoading {
                Text("上位アプリを読込中…").foregroundStyle(.secondary)
            } else if failed {
                Button("取得失敗・再試行", action: retry)
            } else if sorted.isEmpty {
                Text("上位アプリは未取得／保存結果なし").foregroundStyle(.secondary)
            } else {
                Button { expanded.toggle() } label: {
                    HStack(spacing: 5) {
                        ForEach(Array(sorted.prefix(5))) { result in
                            VStack(spacing: 2) {
                                KeywordResultIcon(result: result, platform: app.platform)
                                    .overlay(RoundedRectangle(cornerRadius: 6)
                                        .stroke(result.bundleID == app.bundleID ? Color.accentColor : .clear, lineWidth: 2))
                                Text("\(result.rank)位").font(.system(size: 9))
                            }
                            .help(label(result))
                        }
                        Text(sorted.count > 5 ? "+\(sorted.count - 5)" : "一覧")
                            .font(.system(size: 10))
                    }
                    .padding(.vertical, 4)
                    .frame(minHeight: 44)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("\(keyword.keyword)の取得済み\(sorted.count)件を表示")
                .help("順位順の上位5件。クリックで取得済み一覧")
                .popover(isPresented: $expanded) { detail }
            }
        }
        .font(.system(size: 10))
    }

    private func label(_ result: KeywordSearchApp) -> String {
        "\(result.rank)位 \(result.displayName)" + (result.bundleID == app.bundleID ? "（自分のアプリ）" : "")
    }

    private var detail: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("\(keyword.keyword) / \(keyword.country.uppercased()) / \(app.platform == "ios" ? "iOS" : "Android")")
                    .font(.headline)
                Spacer()
                Button("閉じる") { expanded = false }.keyboardShortcut(.cancelAction)
            }
            Text(app.platform == "ios" ? "iTunes Search APIの取得順" : "Google Play公開Webの取得順")
            Text("実機自然順位は未確認。保存済み\(sorted.count)件／取得上限50件\(sorted.count >= 50 ? "（上限到達）" : "")。ストア全件ではありません。")
            if let first = sorted.first { Text("取得: \(first.recordedAt)").textSelection(.enabled) }
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 8) {
                    ForEach(sorted) { result in
                        HStack(alignment: .top, spacing: 8) {
                            KeywordResultIcon(result: result, platform: app.platform)
                            VStack(alignment: .leading, spacing: 3) {
                                Text(label(result)).fixedSize(horizontal: false, vertical: true)
                                Text(result.developer.isEmpty ? "開発者未取得" : result.developer).foregroundStyle(.secondary)
                            }
                            Spacer(minLength: 0)
                        }
                    }
                }
            }
        }
        .font(.caption)
        .padding(16)
        .frame(width: 360, height: 420)
    }
}

private struct KeywordResultIcon: View {
    let result: KeywordSearchApp
    let platform: String
    @ObservedObject private var cache = AppIconStore.shared

    private var url: URL? {
        if let value = result.iconURL, !value.isEmpty { return URL(string: value) }
        return platform == "ios" ? cache.url(for: result.bundleID) : nil
    }

    var body: some View {
        AsyncImage(url: url) { phase in
            if let image = phase.image {
                image.resizable().scaledToFill()
            } else {
                ZStack {
                    Color.secondary.opacity(0.12)
                    Text(String(result.displayName.prefix(1))).foregroundStyle(.secondary)
                }
            }
        }
        .frame(width: 26, height: 26)
        .clipShape(RoundedRectangle(cornerRadius: 6))
        .accessibilityHidden(true)
        // Deliberately do not call AppIconStore.resolve: cached URLs only, no N+1 lookup.
    }
}
