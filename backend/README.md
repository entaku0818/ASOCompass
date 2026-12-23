# Backend

Go (chi) で構築した REST API サーバー

## ディレクトリ構成

```
backend/
├── cmd/
│   ├── api/          # API サーバー
│   └── batch/        # バッチジョブ
├── internal/
│   ├── handler/      # HTTP ハンドラー
│   ├── service/      # ビジネスロジック
│   ├── repository/   # DB 操作
│   ├── scraper/      # データ取得
│   ├── model/        # データモデル
│   └── middleware/   # ミドルウェア
└── migrations/       # DB マイグレーション
```

## 開発コマンド

```bash
# API サーバー起動
make run

# テスト実行
make test

# ビルド
make build

# Docker イメージ作成
make docker-build
```

## 環境変数

| 変数名 | 説明 |
|--------|------|
| `DATABASE_URL` | PostgreSQL 接続文字列 |
| `JWT_SECRET` | JWT 署名鍵。**本番では必須**（未設定だと Cloud Run 上では起動失敗）。未設定時のフォールバック値は公開リポジトリに含まれるため、本番で使うと誰でもトークンを偽造できる |
| `PORT` | サーバーポート (default: 8080) |

## API エンドポイント

| メソッド | パス | 説明 |
|---------|------|------|
| GET | `/api/apps` | アプリ一覧取得 |
| POST | `/api/apps` | アプリ登録 |
| GET | `/api/apps/:id` | アプリ詳細取得 |
| GET | `/api/apps/:id/keywords` | キーワード一覧 |
| GET | `/api/apps/:id/rankings` | ランキング履歴 |
| GET | `/api/apps/:id/reviews` | レビュー一覧 |
| GET | `/api/public/keyword-explore?term=notes&country=us` | 監視登録なしの検索結果・関連ワード |
| POST | `/api/public/keyword-ideas` | 用途からのキーワード候補・ASO実験案 |

スポット探索は既存iTunes Search APIとApp Storeサジェストを使用し、DBへ監視対象を追加しません。
`rank` はiTunes Search APIの取得順です。端末上のApp Store順位と一致する保証はありません。
レスポンスの`source_url`、`fetched_at`で出典・取得時刻を確認できます。取得できない需要、成長率、競合スコアは`null`です。
サジェストだけが失敗した場合は検索結果を保持し、`suggestions_error`を返します。

AI提案のJSON bodyは`{"purpose":"会議メモを簡単に残したい","country":"jp"}`です。
既存の`ANTHROPIC_API_KEY`とClaude接続を共有します。未設定は503、上流取得失敗は502です。
AI候補・コピー・優先順位は実測値を伴わない仮説で、検索結果や既存ASA人気スコアで検証してください。
入力はキーワード100文字、用途1000文字まで。対応国は`jp/us/gb/de/fr/cn/kr`です。
探索60回/分・AI6回/分、同時実行4件・1件のインスタンス単位制限があり、超過時は429と`Retry-After`を返します。
この制限は複数インスタンスをまたぐ課金上限ではありません。

### 検索結果の保持期間

`search_results` は実行時刻から直近30×24時間を保持します。毎日の追跡キーワード更新（API / バッチ）の冒頭で、それより古い全キーワードの結果を1万件ずつ削除します。検索取得失敗時や更新対象がない場合も先に掃除します。境界時刻とそれ以降は保持し、`store_rankings` / `ranking_history` は対象外です。実行間隔内には最大約1日分の期限超過が残り得ます。失敗は処理エラーとして返します。

手動実行はバッチの `cleanup-search-results`。削除件数をログに記録します。通常のDELETEはDB内部の再利用可能領域を増やしますが、Neonの表示容量が即時縮小する保証はありません。
