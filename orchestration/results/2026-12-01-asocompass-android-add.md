# Android追加障害の結果

状態: 完了。本番macOS通常UIのURL入力→情報取得→保存→一覧→再読込を実測確認。

## 再現・切分け

- macOS本番アプリの通常「＋」→Android→正規URL `https://play.google.com/store/apps/details?id=com.spotify.music`→検索で、名前空・0.0評価の候補10件を表示。
- Cloud Run: 2026-12-01T14:08:20.044670Z / GET /api/scraper/search / platform=android / country=JP / limit=20 / HTTP 200。応答の成功とアプリ情報取得成功は別。
- 本番API先: https://aso-api-671942133800.asia-northeast1.run.app
- HTML取得: 正規Google Play詳細はHTTP 200、1,358,393 bytes。Google Play停止ではない。
- 原因: AddAppViewはURL/packageもsearchAppsへ送信。serviceのAndroid分岐は語句検索を使用。検索HTMLの候補は主にpackageのみで名前が空のまま。作成APIのName必須バリデーションに達する前に、不正候補を表示していた。
- 空候補の保存クリックは自動承認レビューが対象不確実として拒否。保存エラーコードは未取得であり400を実測扱いしない。空候補は未登録。
- Web通常追加は名前/package/platformの手入力フォーム、onboardingはURL抽出後app-info。今回の実画面再現はmacOS。Chrome接続ホストは利用不可、Playwright未使用。

## 最小修正

- 50401ca: 追加専用のSearchAppsForAdditionを追加。正規Play詳細URL/packageは指定アプリを直接取得。ホスト/HTTPS/path/packageを検証し任意URLを取得しない。
- 名称検索は最大20候補/同時3件で詳細取得し、名前空の候補を除く。全件情報取得不可は明示エラー。順位監視の検索は既存のまま。
- app-infoのAndroid分岐もURL/packageを正規化。iOS分岐は変更なし。macOSバイナリ更新不要。
- 既存dirty探索変更はこのコミットに含めず保全。並行作業b336484が後続でmainに反映され、今回の修正を含む。

## 検証

- HEAD 604e396＋今回3ファイルのみの /private/tmp/asocompass-android-clean で `go test ./...` 全成功。
- 同環境の実取得: URL/packageともSpotify com.spotify.music 1件、名称Spotifyは3件の名前付き候補、iOS Spotify検索も3件成功。
- pre-commit: Go全テスト、golangci-lint 0 issues、Frontend tsc/lint/Jest 8 suites・46 tests成功。既存のReact hook/act警告あり。
- 本番UI: 正規Play URL→「Spotify: 最新の音楽や人気のポッドキャストを再生 / Spotify AB / 4.5 (36,708,198)」1件→追加→Android com.spotify.musicを一覧/詳細に表示→Refresh後も保持。
- 本番package指定 com.spotify.music: 同一アプリ1件。名称Spotify: Spotify/Android TV/Creators等の名前・開発者付き候補を表示。
- 本番iOS通常追加画面: Spotify検索→「Spotify: 音楽とポッドキャスト / Spotify / 4.6 (5,214,799)」等を表示。重複保存はせず閉じた。既存iOS13件も一覧に保持。
- 検証で追加したSpotify Android 1件は保持（削除操作なし）。登録IDは本番POST応答に対応するが、報告では不要なユーザー識別情報を省略。

## 公開・本番HTTP証跡

- Backend CI [46664612177](https://github.com/entaku0818/ASOCompass/actions/runs/46664612177): success（test/lint/build）。
- Frontend CI [46664612247](https://github.com/entaku0818/ASOCompass/actions/runs/46664612247): success。
- 通常自動Deploy Backend [46665131095](https://github.com/entaku0818/ASOCompass/actions/runs/46665131095): success。
- 新本番revision: aso-api-00104-vfg（旧: aso-api-00103-9s9）。イメージdigest: sha256:1be54c9fc0864ebaf9b639095473ba6327298b7747d12fd070eed2e86678759a。
- 本番で検証したsource: b3364849cf0252008869e252f5cffe2860a21125（50401caを包含）、origin/main一致をls-remoteで照合。

Cloud Runリクエストログ（UTC、上記新revision、認証ヘッダ/Cookie/メールを収集せず、関係ないユーザーID/パスを省略）:

| 時刻（2026-12-01 UTC） | 操作 | HTTP | UIで確認した結果 |
|---|---|---|---|
| 14:18:39.865861 | GET /api/scraper/search、Play URL、android/JP/20 | 200 | 正しいSpotify 1件 |
| 14:18:47.448715 | POST /api/apps | 201 | Spotify Androidを追加 |
| 14:18:54.337289 | GET /api/apps（Refresh） | 200 | 保存したcom.spotify.musicを再取得・表示 |
| 14:19:07.574939 | GET /api/scraper/search、com.spotify.music、android/JP/20 | 200 | 同一1件 |
| 14:19:13.928596 | GET /api/scraper/search、Spotify、android/JP/20 | 200 | 名前/開発者付き候補 |
| 14:19:25.291430 | GET /api/scraper/search、Spotify、ios/JP/20 | 200 | 既存iOS検索成功 |

## 制約と引継ぎ

- Web通常UIはChrome接続ホストが利用不可のため未操作。現在開いていたmacOSで申告に一致する不具合を再現し、同じインストール済みアプリで修正後のE2Eを確認。macOSソース/配布物の変更なし。
- 通常取得の失敗をHTTP 400等と推測して記録しない。実測した修正前応答はHTTP 200＋名前空候補。保存前の空候補クリックは自動承認レビュー拒否につき中止し、修正後の正しく識別した候補でPOST 201を取得。
- 新有料サービス/キー/アクセス権の変更なし。
- memoは別repo書込不可のため、[依頼](../tasks/2026-12-01-asocompass-android-add.md)・本結果・[board](../board.md)を本repoに保存し、ハブへ指定memo/orchestration/への回収を依頼。
