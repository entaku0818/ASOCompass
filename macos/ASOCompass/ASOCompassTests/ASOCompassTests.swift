//  ASOCompassTests.swift

import Testing
import Foundation
@testable import ASOCompass

// MARK: - AppState Tests

// 認証テストは実アプリの認証情報に触れない専用ストアを使う。
@Suite("AppState", .serialized)
struct AppStateTests {

    @Test("初期状態: token がなければ非アクティブ")
    func initialState() {
        let defaults = UserDefaults(suiteName: "ASOCompassTests.\(UUID().uuidString)")!
        let state = AppState(credentials: CredentialStore(defaults: defaults))
        #expect(state.isActivated == false)
        #expect(state.token == "")
    }

    @Test("activate: 全フィールドが設定される")
    func activate() {
        let defaults = UserDefaults(suiteName: "ASOCompassTests.\(UUID().uuidString)")!
        let state = AppState(credentials: CredentialStore(defaults: defaults))
        state.activate(token: "tok123", email: "user@example.com", key: "ASOT-AAAA-BBBB-CCCC")

        #expect(state.isActivated == true)
        #expect(state.token == "tok123")
        #expect(state.email == "user@example.com")
        #expect(state.licenseKey == "ASOT-AAAA-BBBB-CCCC")

        state.deactivate()
    }

    @Test("activate: UserDefaults に永続化される")
    func activatePersists() {
        let defaults = UserDefaults(suiteName: "ASOCompassTests.\(UUID().uuidString)")!
        let state = AppState(credentials: CredentialStore(defaults: defaults))
        state.activate(token: "tok123", email: "user@example.com", key: "ASOT-AAAA-BBBB-CCCC")

        #expect(defaults.string(forKey: "jwt_token") == "tok123")
        #expect(defaults.string(forKey: "user_email") == "user@example.com")
        #expect(defaults.string(forKey: "license_key") == "ASOT-AAAA-BBBB-CCCC")

        state.deactivate()
    }

    @Test("deactivate: 全フィールドがクリアされる")
    func deactivate() {
        let defaults = UserDefaults(suiteName: "ASOCompassTests.\(UUID().uuidString)")!
        let state = AppState(credentials: CredentialStore(defaults: defaults))
        state.activate(token: "tok123", email: "user@example.com", key: "ASOT-AAAA-BBBB-CCCC")
        state.deactivate()

        #expect(state.isActivated == false)
        #expect(state.token == "")
        #expect(state.email == "")
        #expect(state.licenseKey == "")
        #expect(defaults.string(forKey: "jwt_token") == nil)
    }
}

// MARK: - ASOModels Decoding Tests

@Suite("ASOModels デコード")
struct ASOModelsTests {

    @Test("ASOApp のデコード")
    func decodeASOApp() throws {
        let json = """
        {"id":"app-1","name":"MyApp","bundle_id":"com.example.app","platform":"ios",
         "store_url":"https://apps.apple.com/app/id123","created_at":"2024-01-01T00:00:00Z"}
        """.data(using: .utf8)!

        let app = try JSONDecoder().decode(ASOApp.self, from: json)
        #expect(app.id == "app-1")
        #expect(app.name == "MyApp")
        #expect(app.bundleID == "com.example.app")
        #expect(app.platform == "ios")
    }

    @Test("Keyword: popularity_score あり")
    func decodeKeywordWithScore() throws {
        let json = """
        {"id":"kw-1","app_id":"app-1","keyword":"アプリ 無料","country":"JP",
         "popularity_score":4,"created_at":"2024-01-01T00:00:00Z"}
        """.data(using: .utf8)!

        let kw = try JSONDecoder().decode(Keyword.self, from: json)
        #expect(kw.keyword == "アプリ 無料")
        #expect(kw.popularityScore == 4)
    }

    @Test("Keyword: popularity_score なし")
    func decodeKeywordWithoutScore() throws {
        let json = """
        {"id":"kw-2","app_id":"app-1","keyword":"test","country":"US",
         "created_at":"2024-01-01T00:00:00Z"}
        """.data(using: .utf8)!

        let kw = try JSONDecoder().decode(Keyword.self, from: json)
        #expect(kw.popularityScore == nil)
    }

    @Test("RankingHistory: rank あり")
    func decodeRankingWithRank() throws {
        let json = """
        {"id":"r-1","keyword_id":"kw-1","rank":5,"recorded_at":"2024-06-01T12:00:00Z"}
        """.data(using: .utf8)!

        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        let r = try decoder.decode(RankingHistory.self, from: json)
        #expect(r.rank == 5)
        #expect(r.keywordID == "kw-1")
    }

    @Test("RankingHistory: rank null")
    func decodeRankingNullRank() throws {
        let json = """
        {"id":"r-2","keyword_id":"kw-1","rank":null,"recorded_at":"2024-06-01T12:00:00Z"}
        """.data(using: .utf8)!

        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        let r = try decoder.decode(RankingHistory.self, from: json)
        #expect(r.rank == nil)
    }

    @Test("ActivateLicenseResponse のデコード")
    func decodeActivateLicenseResponse() throws {
        let json = """
        {"token":"eyJ...","key":"ASOT-AAAA-BBBB-CCCC",
         "user":{"id":"u-1","email":"user@example.com","name":"Test User","plan":"free"}}
        """.data(using: .utf8)!

        let resp = try JSONDecoder().decode(ActivateLicenseResponse.self, from: json)
        #expect(resp.token == "eyJ...")
        #expect(resp.key == "ASOT-AAAA-BBBB-CCCC")
        #expect(resp.user.email == "user@example.com")
    }

    @Test("KeywordGap: our_rank あり")
    func decodeKeywordGapWithRank() throws {
        let json = """
        {"keyword_id":"kw-1","keyword":"fitness","country":"JP",
         "competitor_name":"Rival","competitor_rank":8,"our_rank":45}
        """.data(using: .utf8)!

        let g = try JSONDecoder().decode(KeywordGap.self, from: json)
        #expect(g.keyword == "fitness")
        #expect(g.competitorRank == 8)
        #expect(g.ourRank == 45)
    }

    @Test("KeywordGap: our_rank null")
    func decodeKeywordGapNullRank() throws {
        let json = """
        {"keyword_id":"kw-2","keyword":"running","country":"US",
         "competitor_name":"Rival","competitor_rank":3,"our_rank":null}
        """.data(using: .utf8)!

        let g = try JSONDecoder().decode(KeywordGap.self, from: json)
        #expect(g.ourRank == nil)
    }

    @Test("AppMetadataVersion のデコード")
    func decodeAppMetadataVersion() throws {
        let json = """
        {"id":"m-1","app_id":"app-1","locale":"ja","version_tag":"draft",
         "title":"テストアプリ","subtitle":null,"description":null,
         "keywords":"test,app","promotional_text":null,
         "created_at":"2024-01-01T00:00:00Z","updated_at":"2024-01-02T00:00:00Z"}
        """.data(using: .utf8)!

        let m = try JSONDecoder().decode(AppMetadataVersion.self, from: json)
        #expect(m.locale == "ja")
        #expect(m.versionTag == "draft")
        #expect(m.title == "テストアプリ")
        #expect(m.subtitle == nil)
        #expect(m.keywords == "test,app")
    }
}

@Suite("Store input")
struct StoreInputTests {
    @Test("Store URLs detect platform and strip tracking query")
    func storeURLs() throws {
        let ios = try AppLookupInput.resolve("https://apps.apple.com/jp/app/example/id6443528409?pt=123", platform: "android")
        #expect(ios.platform == "ios")
        #expect(ios.value == "6443528409")
        #expect(ios.isDirect)
        let android = try AppLookupInput.resolve("https://play.google.com/store/apps/details?id=com.spotify.music&hl=ja", platform: "ios")
        #expect(android.platform == "android")
        #expect(android.value == "com.spotify.music")
    }
    @Test("Names remain searches, misleading hosts rejected")
    func namesAndHosts() throws {
        #expect(try !AppLookupInput.resolve("録音", platform: "ios").isDirect)
        #expect(throws: AppLookupInput.LookupError.self) {
            try AppLookupInput.resolve("https://apps.apple.com.evil.example/id123", platform: "ios")
        }
    }
}

@Suite("Saved keyword search observations")
struct KeywordSearchObservationTests {
    @Test("旧レスポンスの欠損アイコンを許容し実順位とアプリIDを保持")
    func decodesWithoutArtwork() throws {
        let json = """
        [{"keyword_id":"jp-word","results":[{"id":"r","rank":18,"app_name":"","bundle_id":"com.example.app","developer":"","recorded_at":"2026-12-11T12:00:00Z"}]}]
        """
        let snapshots = try JSONDecoder().decode([KeywordSearchSnapshot].self, from: Data(json.utf8))
        #expect(snapshots[0].keywordID == "jp-word")
        #expect(snapshots[0].results[0].rank == 18)
        #expect(snapshots[0].results[0].displayName == "com.example.app")
        #expect(snapshots[0].results[0].iconURL == nil)
    }
}
