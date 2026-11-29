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
