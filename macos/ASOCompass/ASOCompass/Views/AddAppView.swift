//  AddAppView.swift

import SwiftUI

struct AddAppView: View {
    @EnvironmentObject var appState: AppState
    @Environment(\.dismiss) var dismiss

    var existingApps: [ASOApp] = []
    var onCreated: (ASOApp) -> Void

    @State private var query = ""
    @State private var platform = "ios"
    @State private var country = "JP"
    @State private var results: [AppStoreSearchResult] = []
    @State private var isSearching = false
    @State private var isAdding: String? = nil  // bundleID being added
    @State private var errorMessage: String?
    @State private var searched = false
    @State private var requestID = UUID()
    @State private var searchTask: Task<Void, Never>?
    @FocusState private var searchFocused: Bool

    private let countries = ["JP", "US", "GB", "AU", "CA", "KR", "DE", "FR"]

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            // Header
            VStack(alignment: .leading, spacing: 12) {
                Text("アプリを追加").font(.title2.bold())

                HStack(spacing: 8) {
                    // Search field
                    HStack(spacing: 6) {
                        Image(systemName: "magnifyingglass")
                            .foregroundStyle(.secondary)
                            .font(.system(size: 13))
                        TextField("ストアURLを貼り付け、またはアプリ名で検索", text: $query)
                            .textFieldStyle(.plain)
                            .focused($searchFocused)
                            .onSubmit { search() }
                    }
                    .padding(.horizontal, 10)
                    .padding(.vertical, 7)
                    .background(Color.primary.opacity(0.06))
                    .clipShape(RoundedRectangle(cornerRadius: 8))

                    Picker("", selection: $platform) {
                        Text("iOS").tag("ios")
                        Text("Android").tag("android")
                    }
                    .pickerStyle(.segmented)
                    .frame(width: 110)
                    .disabled(query.contains("://") || query.hasPrefix("apps.apple.com/") || query.hasPrefix("play.google.com/"))
                    .labelsHidden()

                    Picker("", selection: $country) {
                        ForEach(countries, id: \.self) { Text($0).tag($0) }
                    }
                    .frame(width: 70)
                    .labelsHidden()

                    Button(action: search) {
                        if isSearching {
                            ProgressView().controlSize(.small).frame(width: 28, height: 28)
                        } else {
                            Text("探す").frame(width: 44)
                        }
                    }
                    .buttonStyle(.borderedProminent)
                    .disabled(query.trimmingCharacters(in: .whitespaces).isEmpty || isSearching)
                    .keyboardShortcut(.defaultAction)
                }

                Text("URLならiOS・Androidを自動判別。アプリ名の場合はストアを選んで検索できます。")
                    .font(.caption).foregroundStyle(.secondary)
                if let err = errorMessage {
                    Text(err).font(.caption).foregroundStyle(.red)
                }
            }
            .disabled(isAdding != nil)
            .padding(20)

            Divider()

            // Results
            if results.isEmpty {
                Spacer()
                Group {
                    if isSearching {
                        ProgressView("ストアから情報を取得中…")
                    } else if !searched {
                        Label("ストアのアプリURLを貼り付けて「探す」", systemImage: "magnifyingglass")
                    } else {
                        Label("候補がありません。国を変えるかストアURLをお試しください", systemImage: "questionmark.circle")
                    }
                }
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .frame(maxWidth: .infinity)
                Spacer()
            } else {
                ScrollView {
                    LazyVStack(spacing: 0) {
                        ForEach(results) { result in
                            AppSearchRow(
                                result: result,
                                isAdding: isAdding == result.appInfo.bundleID,
                                isDisabled: isAdding != nil,
                                isRegistered: existingApps.contains { $0.bundleID == result.appInfo.bundleID && $0.platform == platform }
                            ) {
                                addApp(result)
                            }
                            Divider().padding(.leading, 68)
                        }
                    }
                }
            }

            Divider()
            HStack {
                Spacer()
                Button("閉じる") { dismiss() }.disabled(isAdding != nil)
                    .keyboardShortcut(.cancelAction)
            }
            .padding(16)
        }
        .frame(width: 600, height: 520)
        .onAppear { searchFocused = true }
        .onDisappear { invalidateSearch() }
        .onChange(of: query) { _, value in
            invalidateSearch()
            if let input = try? AppLookupInput.resolve(value, platform: platform), value.contains("apps.apple.com/") || value.contains("play.google.com/") {
                platform = input.platform
            }
        }
        .onChange(of: platform) { _, _ in invalidateSearch() }
        .onChange(of: country) { _, _ in invalidateSearch() }
        .interactiveDismissDisabled(isAdding != nil)
    }

    private func invalidateSearch() {
        requestID = UUID()
        searchTask?.cancel()
        results = []
        searched = false
        isSearching = false
        errorMessage = nil
    }

    private func search() {
        guard isAdding == nil else { return }
        do {
            let input = try AppLookupInput.resolve(query, platform: platform)
            guard !input.value.isEmpty else { return }
            invalidateSearch()
            searchTask = Task { @MainActor in
                let id = UUID()
                requestID = id
                isSearching = true
                do {
                    let found: [AppStoreSearchResult]
                    if input.isDirect {
                        let info = try await APIClient.shared.fetchAppInfo(token: appState.token, bundleID: input.value, platform: input.platform, country: country)
                        found = [AppStoreSearchResult(rank: 1, appInfo: info)]
                    } else {
                        found = try await APIClient.shared.searchApps(token: appState.token, keyword: input.value, platform: input.platform, country: country)
                    }
                    guard !Task.isCancelled, requestID == id else { return }
                    results = found.filter { !$0.appInfo.name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
                    searched = true
                    isSearching = false
                } catch {
                    guard !Task.isCancelled, requestID == id else { return }
                    errorMessage = error.localizedDescription
                    searched = true
                    isSearching = false
                }
            }
        } catch { errorMessage = error.localizedDescription }
    }

    private func addApp(_ result: AppStoreSearchResult) {
        guard isAdding == nil else { return }
        let selectedPlatform = platform
        isAdding = result.appInfo.bundleID
        errorMessage = nil
        Task {
            do {
                let app = try await APIClient.shared.createApp(
                    token: appState.token,
                    name: result.appInfo.name,
                    bundleID: result.appInfo.bundleID,
                    platform: selectedPlatform,
                    storeURL: result.appInfo.storeURL
                )
                await MainActor.run { onCreated(app); dismiss() }
            } catch {
                await MainActor.run { errorMessage = error.localizedDescription; isAdding = nil }
            }
        }
    }
}

private struct AppSearchRow: View {
    let result: AppStoreSearchResult
    let isAdding: Bool
    let isDisabled: Bool
    let isRegistered: Bool
    let onAdd: () -> Void

    var body: some View {
        HStack(spacing: 12) {
            // Rank
            Text("\(result.rank)")
                .font(.system(size: 11, weight: .medium))
                .foregroundStyle(.tertiary)
                .frame(width: 20, alignment: .trailing)

            // Icon
            AsyncImage(url: URL(string: result.appInfo.iconURL)) { image in
                image.resizable().scaledToFill()
            } placeholder: {
                RoundedRectangle(cornerRadius: 10)
                    .fill(Color.primary.opacity(0.08))
            }
            .frame(width: 44, height: 44)
            .clipShape(RoundedRectangle(cornerRadius: 10))

            // Info
            VStack(alignment: .leading, spacing: 3) {
                Text(result.appInfo.name)
                    .font(.system(size: 13, weight: .semibold))
                    .lineLimit(1)
                Text(result.appInfo.developer)
                    .font(.system(size: 11))
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
                HStack(spacing: 4) {
                    Image(systemName: "star.fill")
                        .font(.system(size: 9))
                        .foregroundStyle(.yellow)
                    Text(String(format: "%.1f", result.appInfo.rating))
                        .font(.system(size: 10))
                        .foregroundStyle(.secondary)
                    Text("(\(result.appInfo.ratingCount.formatted()))")
                        .font(.system(size: 10))
                        .foregroundStyle(.tertiary)
                }
            }

            Spacer()

            // Add button
            Button(action: onAdd) {
                if isAdding {
                    ProgressView().controlSize(.small).frame(width: 44)
                } else {
                    Text(isRegistered ? "追加済み" : "追加")
                }
            }
            .buttonStyle(.bordered)
            .disabled(isDisabled || isRegistered)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
    }
}
