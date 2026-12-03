# API ドキュメント

Web API は `config/config.js` の `webUi.port`（既定値 `3000`）で公開されます。全体に 1 分あたり最大 200 リクエストのレート制限があり、`webUi.basicAuth.enable` が有効なら Basic 認証が必要です。

## エンドポイント一覧

| メソッド | パス | 説明 |
| --- | --- | --- |
| `GET` | `/api/logs` | サーバーログ |
| `GET` | `/api/onlinelist` | オンラインプレイヤー |
| `GET` | `/api/player/:playername/info` | 接続中プレイヤーの詳細 |
| `GET` | `/api/player/:playername/deaths` | プレイヤーの死亡ログ |
| `GET` | `/api/player/:playername/lastlogout` | 最終ログアウト情報 |
| `GET` | `/api/player/:playername/isbanned` | BAN状態 |
| `POST` | `/api/ban/ban` | BAN登録 |
| `GET` | `/api/ban/list` | BAN一覧 |
| `POST` | `/api/ban/pardon` | BAN解除 |
| `POST` | `/api/backup/backup` | バックアップ開始 |
| `POST` | `/api/backup/restore` | バックアップ復元開始 |
| `POST` | `/api/backup/export` | バックアップ書き出し開始 |
| `GET` | `/api/backup/list` | バックアップ一覧 |
| `GET` | `/api/blockevents` | ブロックイベントログ |
| `POST` | `/api/debug/walcheckpoint` | SQLite WALチェックポイント |
| `POST` | `/api/debug/server/forcerestart` | 強制再起動確認トークン発行 |
| `POST` | `/api/debug/server/forcerestart/confirm` | 強制再起動実行 |
| `GET` | `/api/debug/server/checkupdate` | BDS更新確認 |
| `POST` | `/api/debug/server/update` | BDS更新確認トークン発行 |
| `POST` | `/api/debug/server/update/confirm` | BDS更新開始 |
| `GET` | `/api/debug/info` | BSM・DBデバッグ情報 |
| `GET` | `/api/jobs/:jobid` | 非同期ジョブ状態 |
| `GET` | `/api/getwstoken` | WebSocket接続トークン発行 |
| `POST` | `/api/bds/send` | BDSアドオンからの内部イベント受信（ループバック限定） |
| `GET` | `/temp/ExportBackup/:file` | エクスポート済みZIP取得 |

JSONを送る `POST` リクエストには `Content-Type: application/json` を指定します。

## ログとプレイヤー

### `GET /api/logs?limit=250`

`limit` は取得件数です。省略時は `250`、1〜1999以外の値も `250` に戻ります。新しいログから順に返します。各レコードにはDB由来の `id`, `time`, `type`, `player`, `message`, `metadata` などが含まれ、`type` は名前に変換されます。チャットログには `message` と表示用の `data` が追加されます。

### `GET /api/onlinelist`

オンラインプレイヤーの配列を返します。各要素には `name`, `xuid`, `joined`（参加時刻、UNIXミリ秒）が含まれます。

### `GET /api/player/:playername/info`

接続中プレイヤーの情報をBDSから取得します。成功時の応答には要求情報 `playername`, `jobID`, `type`, `iserr` と、`data`（`dimension`, `location`, `hp`, `gamemode`, `mainhand`）が含まれます。BDS応答待ちは最大15秒です。

- `404`: プレイヤーがオンラインでない、または情報が見つからない
- `400`: 入力検証エラー
- `504`: BDS応答タイムアウト

### `GET /api/player/:playername/deaths?limit=10`

死亡ログを新しい順で返します。`limit` の既定値は `10`。1〜499以外は `10` に戻ります。各要素には `time`, `type`, `player`, `message`, `metadata` が含まれ、`metadata` には死亡理由・座標・ディメンションが入ります。対象ログがなければ `404` です。

### `GET /api/player/:playername/lastlogout`

最終ログアウト情報を返します。応答は `{ "success": true, "playername": "Player1", "logoutTime": 0, "location": {"x":"0","y":"0","z":"0"}, "dimension":"minecraft:overworld" }` の形式です。記録がなければ `{ "success": false, "playername": "Player1" }` を返します。

### `GET /api/player/:playername/isbanned`

プレイヤーのBAN情報を返します。応答形式は `src/apis/banAPI.js` の `isBanned()` が返す値です。

## BAN管理

### `POST /api/ban/ban`

```json
{"playername":"Player1","reason":"rule violation","expiredtime":24,"author":"admin"}
```

`playername`, `reason`, `author` を指定します。`expiredtime` は任意のBAN期間（時間）です。成功時は `{"success":true}`、入力エラー時は `400` を返します。

### `GET /api/ban/list`

BAN一覧を返します。

### `POST /api/ban/pardon`

```json
{"playername":"Player1"}
```

対象プレイヤーのBANを解除し、解除結果を返します。

## バックアップ

### `POST /api/backup/backup`

```json
{"fullbackup":true}
```

`fullbackup` が `true` ならフルバックアップ、それ以外は差分バックアップです。処理開始時に `202 Accepted` と `{"jobID":"..."}` を返します。

### `POST /api/backup/restore`

```json
{"target":1766250000000}
```

`target` に復元対象バックアップの識別値を指定します。開始時に `202` と `jobID` を返します。復元中はBDSが停止・再起動します。

### `POST /api/backup/export`

`{"target":1766250000000}` のように対象を指定します。開始時に `202` と `jobID` を返します。ジョブ完了後、結果の `path` から `/temp/ExportBackup/:file` にアクセスしてZIPを取得できます。

### `GET /api/backup/list?includeAllBackups=true`

バックアップ一覧を返します。既定では本日の一覧を含む通常の一覧です。`includeAllBackups` クエリを指定すると全件を含めます。

## ブロックイベント

### `GET /api/blockevents`

| クエリ | 説明 |
| --- | --- |
| `limit` | 取得件数。既定値 `500`、1〜2999以外は `500`。 |
| `block` | ブロックID。複数指定可（`?block=minecraft:stone&block=minecraft:dirt`）。 |
| `player` | プレイヤー名。複数指定可。 |
| `actiontype` | 数値のイベント種別。複数指定可。`0` 設置、`1` 破壊、`2` 爆発破壊。 |
| `period[from]`, `period[to]` | UNIXミリ秒の開始・終了時刻。両方を指定。 |

結果は `time` の降順です。各要素は `time`, `actiontype`, `player`, `typeid`, `dimension`, `x`, `y`, `z` を持ちます。複数値の同一フィールド内は OR、異なるフィールド間は AND 条件です。

例: `/api/blockevents?actiontype=0&actiontype=1&player=Player1&limit=100`

## デバッグ操作

### `POST /api/debug/walcheckpoint`

```json
{"mode":"PASSIVE"}
```

`mode` は `PASSIVE`（省略時の既定値）、`RESTART`, `TRUNCATE` のいずれかです。結果に `busy`, `log`, `checkpointed` が含まれます。

### 再起動・更新の確認トークン

強制再起動は `POST /api/debug/server/forcerestart`、更新は `POST /api/debug/server/update` で開始確認トークンを発行します。応答の `token` を次の確認用エンドポイントへJSONで渡してください。

```json
{"token":"発行されたトークン"}
```

- 再起動実行: `POST /api/debug/server/forcerestart/confirm`
- 更新開始: `POST /api/debug/server/update/confirm`（開始時 `202` と `jobID`）

トークンは発行後5分で失効し、確認に一度使うと無効になります。無効または期限切れは `401`、トークン未指定は `400` です。

### `GET /api/debug/server/checkupdate`

```json
{"updatable":true,"version":"現在のバージョン","latestVersion":"最新バージョン"}
```

### `GET /api/debug/info`

サーバー情報（`BDSVer`, `BSMVer`, `cpu`, `memory`, `uptime`, `tickInfo`）に、`database`（DBサイズ、最終更新時刻、テーブル別件数）と `latestBackup` を加えたオブジェクトを返します。

## ジョブ状態とエクスポート

### `GET /api/jobs/:jobid`

非同期ジョブの現在値を返します。オブジェクトの主なフィールドは `jobType`, `id`, `ended`, `isfailed`, `result`, `updateAt` です。進行中は `message` が設定される場合があります。存在しないIDは `undefined` 相当の応答になります。

### `GET /temp/ExportBackup/:file`

完了したエクスポートジョブに紐づくファイルだけを返します。無効なファイル名や存在しないファイルは `400` です。

## WebSocketトークン

### `GET /api/getwstoken`

```json
{"token":"ワンタイムトークン"}
```

トークンは発行から60秒で失効し、WebSocket接続に1回使用すると無効になります。接続方法とイベント形式は[WebSocketドキュメント](Websocket.md)を参照してください。
