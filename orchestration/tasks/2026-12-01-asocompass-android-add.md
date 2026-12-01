# ASOCompass Androidアプリ追加障害

- 依頼日: 2026-12-01 JST / ハブからの緊急依頼
- 対象: /Users/entaku/repository/ASO-tool
- ゴール: 通常追加UIでAndroid入力→情報取得→保存→一覧→再読込を本番で検証する。
- 許可範囲: 原因切分け、最小修正、main検証・commit/push、既存自動デプロイ追跡。本番通常UIで検証用アプリを追加。既存登録の削除禁止。課金/キー追加/認証弱体化禁止。
- プラットフォーム: 現在起動中のmacOS ASOCompassで再現。Web側コードも確認。
- 保全: 初期main 604e396 / origin一致。既存探索機能dirtyを保全し、今回の修正は3ファイルを明示指定。初期patchは /private/tmp/asocompass-android-initial.patch。
- 受入: 正規Google Play URL/package/名称検索、既存iOS回帰、実HTTP証跡、本番通常UIで保存・再読込、SHA/CI/deploy記録。
- 報告先: memo/orchestration/ の同名task/resultおよびboard。別repo書込制限につき本repoのorchestration/へ記録しハブへ回収依頼。
- 結果: [結果報告](../results/2026-12-01-asocompass-android-add.md)
