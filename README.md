# ASO Compass

App Store Optimization ツール - キーワードランキング追跡、レビュー監視、競合分析

## 技術構成

| 層 | 技術 | デプロイ先 |
|---|---|---|
| Frontend | Next.js | Firebase Hosting |
| API | Go (chi) | Cloud Run |
| DB | PostgreSQL | Cloud SQL |
| 定期実行 | - | Cloud Scheduler |

## クイックスタート

```bash
# ローカル環境起動
docker-compose up -d

# Backend
cd backend && go run cmd/api/main.go

# Frontend
cd frontend && npm run dev
```

## キーワードのスポット探索

Web の `/popular-keywords` からキーワードと国を指定して、監視登録なしで検索結果を確認できます。関連ワードの再検索、アプリ説明・ストアへの移動、アプリ名からの再探索に対応します。既存の監視・ASA人気スコア・国別チャートは引き続き利用できます。

- 検索順位は **iTunes Search API の取得順**です。端末の App Store 検索順位と同一とは限りません。取得時刻と元データのURLを表示します。
- 検索結果件数やサジェスト順は検索需要を表しません。需要、成長率、競合難易度の未取得値は「未取得」と表示します。ASAキャッシュがある場合も、人気スコアと需要成長は区別します。
- ASO判断には、用途・困りごとと任意の現行タイトル/サブタイトル/keywords/スクショ説明を入力し、検索結果を「判断材料に追加」してレポートをコピーします。コピーした観測情報をCodex等へ渡して判断できます。この導線はAI APIを呼ばず、追加AI API料金は発生しません。既存インフラや貼り付け先の利用枠は別です。本番ストアへの書き込みは行いません。
- 判断材料はこの画面を開いている間だけ保持します。最大5検索、各検索の上位10アプリ・説明文先頭1000文字までをまとめ、省略の有無を明記します。出典、国、取得時刻、完全一致ASAの元時刻と未取得項目を保持します。コピーが使えない環境ではプレビューから手動コピーできます。
- 公開API: `GET /api/public/keyword-explore?term=家計簿&country=jp`、`POST /api/public/keyword-ideas`（JSON: `purpose`, `country`）。対応国: `jp`, `us`, `gb`, `de`, `fr`, `cn`, `kr`。
- 検索は50件まで。既存の任意AI生成APIは保持していますが、判断材料収集画面からは利用しません。既存キャプション等のClaude接続は変更していません。

ローカルでWebを確認する場合は `NEXT_PUBLIC_API_URL=http://localhost:8080` と `NEXT_PUBLIC_DB_MANAGER_URL=http://localhost:8080/health` を設定してください。後者は既定の本番DB起動先を呼ばないための指定です。

## 国別の発見候補（ホット未検証）

`/popular-keywords` の最初の探索画面に、国別の実App Storeサジェスト候補を表示します。アプリ選択や監視登録は不要です。用途テーマは編集上の調査の入口であり、人気ランキングではありません。候補の順番・検索件数・iTunes順位を需要や成長の根拠には使いません。

- 候補には国、テーマ、出典URL、応答受信時刻、元更新時刻不明、単発観測・比較期間なし、ターゲット仮説を表示します。「ホット未検証」であり、検索回数・伸びは未取得です。
- 既存ASAキャッシュがある場合だけ別枠で人気参考スコアと元取得時刻を表示します。7日以上前の値や時刻不明を明示します。空・エラーを需要ゼロとは扱いません。
- 候補から競合を検索し「判断材料に追加」すると、発見時の根拠も既存のコピー用JSONに保持します。関連語の再検索は新しい検索として扱い、元候補の根拠を誤って引き継ぎません。
- 正規のApple Ads人気度/時系列APIには認証が必要で、未設定の現状では人気や伸びを自動取得できません。広告フォーム・キー・有料契約はこの導線から操作しません。

## 狙い目を探す：競争の観測根拠

選んだ語の既存iTunes検索だけを使い、上位最大10件の評価件数の中央値/範囲/有効母数、タイトルの検索語照合一致/不一致数、取得できた初回公開日・現行版公開日を表示します。初回公開日は更新日ではありません。タイトル照合は正規化した検索語の文字列照合で、意味的な用途適合ではありません。空白のない複合語はそのまま1語と扱います。

競争の代理指標であり、少ない評価件数やタイトル不一致から低競争・高需要・勝率を推定しません。自アプリとの相性は未確認です。定型ルールによる条件付きのターゲット/用途絞り/タイトル/スクショ案と確認指標を、国・取得時刻・母数・出典・照合方法ごと既存の証拠コピーに含めます。候補全件への大量検索やAI APIは呼びません。

## macOS アプリのローカル検証

macOS アプリのビルド／テストは **CI では実行していません**。GitHub Actions の macOS ランナー
(`macos-latest`) は課金が高いため廃止し、ローカル確認に統一しています
(CI に残しているのは Linux 上で動く SwiftLint のみ)。macOS アプリは Linux ランナーでは
ビルドできないため、`macos/` 配下を変更したら **コミット前に必ずローカルで以下を実行**してください。

```bash
cd macos/ASOCompass

# ビルド
xcodebuild build \
  -project ASOCompass.xcodeproj \
  -scheme ASOCompass \
  -destination 'platform=macOS' \
  CODE_SIGNING_ALLOWED=NO

# テスト
xcodebuild test \
  -project ASOCompass.xcodeproj \
  -scheme ASOCompass \
  -destination 'platform=macOS' \
  CODE_SIGNING_ALLOWED=NO
```

SwiftLint もローカルで確認できます (CI と同じチェック)。

```bash
cd macos && swiftlint lint
```

## ディレクトリ構成

```
.
├── backend/          # Go API サーバー (詳細: backend/README.md)
├── frontend/         # Next.js フロントエンド (詳細: frontend/README.md)
├── docs/             # デプロイ設定ガイド
│   ├── gcp-setup.md      # GCP (Cloud Run, Cloud SQL)
│   └── firebase-setup.md # Firebase Hosting
└── scripts/          # 開発用スクリプト
```

## ドキュメント

- [開発計画](./docs/development-plan.md) - フェーズ別開発ロードマップ
- [Backend README](./backend/README.md) - API 開発・起動方法
- [Frontend README](./frontend/README.md) - UI 開発・起動方法
- [GCP セットアップ](./docs/gcp-setup.md) - Cloud Run, Cloud SQL 設定
- [Firebase セットアップ](./docs/firebase-setup.md) - Firebase Hosting 設定

## Google Play（Android）のスポット探索

`/popular-keywords` の「狙い目を探す」でストアをGoogle Playに切り替え、国と語を指定できます。既存Androidアプリ登録・監視は保持しています。Google Play公開Web検索のリンク取得順を表示し、実機の広告を除く自然順位とは区別します。出典・国・取得時刻・ストアを競合根拠とコピー用レポートへ保持します。

`GET /api/public/keyword-explore?term=読み上げ&country=jp&platform=android`（省略時は従来どおりios）。検索は最大50件、詳細掲載の取得は先頭最大10件・同時最大3件に限定。評価件数が取得できたアプリのみ中央値の母数に含めます。Google Playの公開ページ構造変更・取得制限では一部情報や関連語が欠測になります。日付・需要・人気度・成長率は未取得で、iOSのASA値は適用しません。Androidの発見候補一覧は未対応のためiOS候補を混在させません。Androidレビュー本文収集は既存処理が未実装です。

追加AI・有料データAPI・ストア書込みはありません。Google Play Developer APIは自アプリの配信管理用で、今回の公開競合検索は公式検索APIではなく公開Webページ取得です。

## アプリを簡単に追加

macOSの「＋」ではApp Store / Google PlayのURLを貼り付けて「探す」を押すと、ストアを自動判別し指定アプリを取得します。アプリ名・IDでの検索も利用できます。入力・国・ストアを変えると前の候補を破棄し、取得中の古い応答を表示しません。既存登録は「追加済み」、保存中は二重追加を無効にします。

Webダッシュボードの「アプリを追加」ではストアURLから名前・ID・ストアを取得し、確認後に追加できます。取得できないときの手入力も保持しています。App Storeの数値IDはlookupの`id`、Bundle IDは`bundleId`で取得します。新しい有料APIやストアへの掲載変更は行いません。

macOSのローカル利用には署名付きビルドを使用してください。署名なしビルドは既存サンドボックスの設定領域を利用しません。認証テストは専用UserDefaultsへ隔離し、実アプリの認証情報を変更しません。

## キーワード別の上位アプリ

Web（ダッシュボード・アプリ詳細）とmacOSの監視語に、保存済みの取得順で上位5件のアイコンを表示します。クリックで取得済み一覧を開き、自アプリ・国・OS・取得時刻・上限50件を確認できます。実機自然順位や全ストア件数ではありません。一括読出APIを使い、表示のための個別ストア検索は行いません。

アイコン保存にはmigration 019と適用後の通常バッチ取得が必要です。過去データ・画像欠損は代替表示（macOSのiOSは既存の解決済み画像キャッシュも使用）。マイグレーション未適用でも旧データの読出と既存バッチは動作します。[実装・検証・反映状況](docs/top-apps-2026-12-12.md)を参照してください。
