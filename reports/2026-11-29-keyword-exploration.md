# ASOCompass キーワード探索 リード報告

- Issue: https://github.com/entaku0818/ASOCompass/issues/43
- Branch: `feat/keyword-spot-exploration`（base `302c854159d0ac6e4d3faec452b2fa770281531b`）
- 実装コミット: API `80102cc`、Web `4cc51c0`
- 着手時の作業ツリーはclean。専用Herdrスペースのcwdがこのrepoであることを確認。既存変更の破棄なし。

## 実装

既存Web `/popular-keywords` の初期タブをキーワード＋国のスポット探索に変更。macOSは登録アプリ監視が主画面のため今回は変更なし。既存の監視・サジェスト・ASAキャッシュ・国別チャートは保持した。

新しい公開GET APIは既存iTunes scraperとApp Storeサジェストを利用。取得順、アプリ説明、評価数、出典URL、取得時刻を返す。関連ワード、アプリ詳細、アプリ名からの再検索で掘り下げられる。検索順位はAPIの観測順であり、端末App Store順位との同一保証はない。

用途・困りごとからの候補、ターゲット、タイトル/サブタイトル/keywords/screenshots具体案、優先順位、確認指標は既存Claude接続を共有。すべて未検証の仮説として表示する。需要/成長率/競合難易度は生成せずnull/未取得。ASAは国と語が一致する既存データのみ人気スコアと元の更新時刻を表示する。需要成長は取得できていない。

## 検証

- Backend: `go test ./... -race`、`go build -o /private/tmp/asocompass-api ./cmd/api`、`go vet ./...`、`golangci-lint run ./...` 成功（lint 0 issues）。共有Caption接続の回帰テスト、入力検証、外部失敗、null、AI未設定、クォータ、生成結果形式を追加検証。
- Frontend: `npm run lint`、`npm run type-check`、`npm test -- --runInBand`、`npm run build` 成功。Jest 2 suites/19 tests。lintには変更前からのhooks/img警告あり。新規コンポーネントに警告なし。
- repoのpre-commitチェック（Go test/lint、Web type/lint/test）もAPI・Web両コミットで成功。
- 実API: ローカルの通常APIサーバーからAppleへ実接続。日本「家計簿」44件、米国「budget planner」47件、関連「家計簿 レシート」45件を取得（2026-11-29 12:52〜12:55 JST）。順位、名称、関連語、取得時刻を確認。値は変動する。
- Chromeの通常UI: 公開画面→日本検索→関連ワード再検索→アプリ詳細→アプリ名で再探索、国変更時の旧結果消去、米国検索、AI未設定の案内を確認。最終確認はproduction buildを利用。Chrome拡張ホストが利用不可のためnative Chrome computer-useを使用。Playwright不使用。
- 検索確認後、ローカルDBのapps/keywords/tracked_keywordsは全て0件。スポット探索が監視登録しないことを確認。その後、独立ローカル検証DBで認証登録・アプリ登録・キーワード登録・一覧・ranks取得が各201/200で成功し、既存監視APIの継続動作を確認。
- 不正国は400、AIキー未設定は503を実APIでも確認。

## 未確認・制約

- 実Claudeの成功応答はローカルに`ANTHROPIC_API_KEY`がないため未確認。モックtransportで既存接続・モデル・出力形式を検証。通常UIで実AI提案の成功表示を検証したとは扱わない。
- ASAの実データはローカル検証DBにない。完全一致と元時刻の表示はテストで検証、実UIでは未取得表示を確認。
- 国/カテゴリ急上昇、需要成長率は後続。AI生成理由は観測された関連性の証明ではない。候補クリック後の実検索を根拠として利用する。
- 公開AIは1インスタンスあたり6回/分、同時1。検索は60回/分、同時4。複数Cloud Runインスタンスをまたぐ課金上限ではない。
- 新規ローカルDBに既存migrationを適用した際、016で`asc_report_requests.app_id`（UUID）と`apps.id`（VARCHAR）の型不一致を確認。今回の検索には依存せず、無関係な既存スキーマの修正はしていない。016以外を適用した独立DBで検証した。
- macOSは未変更のためビルド未実施。本番deploy・ストア書き込み・新規サービス契約なし。
- memo orchestrationはこのセッションの書込許可範囲外。権限を迂回せず、このリード報告とPRをハブへの返却成果物とする。
