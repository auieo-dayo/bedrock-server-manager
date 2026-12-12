# API ドキュメント

Web API は `config/config.js` の `webUi.port`（既定値 `3000`）で公開されます。
`/api/startup`、`/api/login`、`/api/bds/send` を除くAPIはログインセッションが必要です。権限が足りない場合は `403` を返します。`webUi.basicAuth.enable` が有効な環境では、該当する保護対象ルートにBasic認証も適用されます。

## 認証と初回セットアップ

### 初回オーナー登録 `POST /api/startup`

ユーザーがまだ存在しないときだけ、サーバー起動ログに表示されるセットアップコードを使ってオーナーを作成できます。

```json
{"code":"起動ログに表示されたコード","username":"ownername","password":"12文字以上のパスワード"}
```

登録成功時は `201`。セットアップコード不正は `401`、オーナー登録済みなら `403`、ユーザー名またはパスワードが短すぎる場合は `400`、重複ユーザー名は `409` です。ユーザー名は8文字以上、パスワードは12文字以上必要です。

### ログイン `POST /api/login`

```json
{"username":"ownername","password":"your-password"}
```

成功すると `204` を返し、30日有効のHttpOnly `session` Cookieを設定します。以降のAPIリクエストではCookieを送信してください。ログイン失敗は `401` です。

### セッションとアカウント

| メソッド | パス | 説明 |
| --- | --- | --- |
| `POST` | `/api/logout` | 現在のセッションを終了 |
| `PATCH` | `/api/changepassword` | パスワード変更。本文は `password`, `newpassword`。新パスワードは12文字以上。変更すると全セッションが無効になります。 |
| `PATCH` | `/api/changeusername` | ユーザー名変更。本文は `username`（8文字以上）。 |
| `GET` | `/api/my` | ログイン中の自分の情報と権限名 |
| `GET` | `/api/loggedindevices` | 自分の有効なセッション（接続情報を含む） |

### ユーザー管理（オーナー専用）

`/api/user` 以下は `owner` ロールだけが利用できます。オーナーは個別権限の割り当てに関係なくすべての操作権限を持ちます。作成される `viewer` ユーザーには、指定した権限だけが付与されます。

| メソッド | パス | 説明 |
| --- | --- | --- |
| `POST` | `/api/user` | Viewer作成。本文は `username` と権限名の配列 `permissions`。生成された初期パスワードを応答で一度返します。 |
| `GET` | `/api/user/list` | ユーザー一覧（パスワードハッシュは含まれません） |
| `GET` | `/api/user/:id` | ユーザー詳細 |
| `PATCH` | `/api/user/:id` | 権限変更。本文は `{"permissions":["VIEW_LOGS"]}` の形式。 |
| `DELETE` | `/api/user/:id` | Viewer削除とそのユーザーの全セッション終了 |

## 権限

Viewerの権限は `/api/user` で名前を指定して割り当てます。通常のAPIは各エンドポイントに対応した権限を必要とします。

| 権限名 | 操作 |
| --- | --- |
| `VIEW_SERVER_INFO` | サーバー情報、更新確認、WebSocketのCPU/メモリ・TPS/MSPT配信 |
| `VIEW_LOGS` | `/api/logs` |
| `VIEW_CONSOLE` | WebSocketのコンソール、チャット、入退室、死亡、サーバーイベント |
| `VIEW_PLAYERS` | プレイヤー一覧・情報・死亡・ログアウト・BAN状態 |
| `VIEW_BANS`, `BAN_PLAYER`, `PARDON_PLAYER` | BAN一覧、BAN登録、BAN解除 |
| `VIEW_BACKUPS`, `CREATE_BACKUP`, `RESTORE_BACKUP`, `EXPORT_BACKUP`, `LOCK_BACKUP` | バックアップ閲覧、作成、復元、エクスポート、保護設定 |
| `VIEW_BLOCKEVENTS` | ブロックイベントとWebSocketの`blockLog` |
| `VIEW_JOBS` | ジョブ一覧・詳細とWebSocketのジョブ通知 |
| `SEND_COMMAND` | WebSocketからBDSコマンド送信 |
| `RESTART_SERVER`, `FORCE_RESTART`, `UPDATE_SERVER` | 通常再起動、強制再起動、BDS更新 |
| `DB_MAINTENANCE` | SQLite WALチェックポイント |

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
| `POST` | `/api/backup` | バックアップ開始 |
| `POST` | `/api/backup/restore` | バックアップ復元開始 |
| `GET` | `/api/backup/:backupid` | バックアップ詳細 |
| `PATCH` | `/api/backup/:backupid` | バックアップを保護・保護解除 |
| `POST` | `/api/backup/export` | バックアップ書き出し開始 |
| `GET` | `/api/backup/list` | バックアップ一覧 |
| `GET` | `/api/blockevents` | ブロックイベントログ |
| `POST` | `/api/debug/walcheckpoint` | SQLite WALチェックポイント |
| `POST` | `/api/debug/server/forcerestart` | 強制再起動確認トークン発行 |
| `POST` | `/api/debug/server/forcerestart/confirm` | 強制再起動実行 |
| `POST` | `/api/debug/server/restart` | 通常再起動の開始 |
| `GET` | `/api/debug/server/checkupdate` | BDS更新確認 |
| `POST` | `/api/debug/server/update` | BDS更新確認トークン発行 |
| `POST` | `/api/debug/server/update/confirm` | BDS更新開始 |
| `GET` | `/api/debug/info` | BSM・DBデバッグ情報 |
| `GET` | `/api/jobs/list` | 保存済みジョブ一覧 |
| `GET` | `/api/jobs/:jobid` | ジョブ詳細 |
| `GET` | `/api/getwstoken` | WebSocket接続トークン発行 |
| `POST` | `/api/bds/send` | BDSアドオンからの内部イベント受信（ループバック限定） |
| `GET` | `/temp/ExportBackup/:file` | エクスポート済みZIP取得 |

JSONを送る `POST` リクエストには `Content-Type: application/json` を指定します。

## ログとプレイヤー

### `GET /api/logs`

1ページあたり300件を返します。`page` は1始まりで、省略時または1未満・数値でない場合は1です。既定では新しい順です。

| クエリ | 説明 |
| --- | --- |
| `page` | ページ番号（1始まり、300件/ページ） |
| `only` | イベント種別を1つ指定: `BDS`, `chat`, `server`, `death`, `cmd`, `PlayerJoin`, `PlayerLeave` |
| `ignore` | 除外するイベント種別を指定します。複数指定可。パラメータ名はこの綴りです。 |
| `order` | `ASC` または `DESC`（既定値）。 |
| `findtype`, `findvalue` | `findtype` は `player`, `id`, `message` のいずれか。`findvalue` を部分一致検索します。 |

応答は `{ "success": true, "page": 1, "total": 900, "maxPage": 3, "data": [...] }` です。`data` の各要素はSQLiteのイベント行で、`id`, `time`, 数値の `type`, `player`, `message`, `metadata` を含みます。`metadata` はJSON文字列です。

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

### `POST /api/backup`

```json
{"fullbackup":true}
```

`fullbackup` が `true` ならフルバックアップ、それ以外は差分バックアップです。また、`reason`で理由を追加することもできます。
処理開始時に `202 Accepted` と `{"jobID":"..."}` を返します。

### `POST /api/backup/restore`

```json
{"target":"019b4d20-7a00-7000-8000-000000000001"}
```

`target` に `/api/backup/list` で取得したバックアップIDを指定します。開始時に `202` と `jobID` を返します。復元中はBDSが停止・再起動します。

### `GET /api/backup/:backupid`

バックアップIDに対応するSQLiteのレコードを返します。レコードには `id`, `time`, `isfull`, `islocked`, `isprotected`, `isdeleted`, `deletedat`, `worldname`, `reason`, `tags`, `author`, `metadata`, `version` が含まれます。存在しないIDは `404` です。

### `PATCH /api/backup/:backupid`

バックアップをロックまたはロック解除します。本文は `{"lock":true}` または `{"lock":false}` です。ロックされたバックアップと、その復元に必要なバックアップチェーンは自動削除から保護されます。削除済みバックアップは変更できません。

### `POST /api/backup/export`

`{"target":"019b4d20-7a00-7000-8000-000000000001"}` のように対象バックアップIDを指定します。開始時に `202` と `jobID` を返します。ジョブ完了後、結果の `path` から `/temp/ExportBackup/:file` にアクセスしてZIPを取得できます。

### `GET /api/backup/list`

1ページあたり300件のバックアップレコードを返します。`page` は1始まりで、既定値は1。応答はログAPIと同じ `{success,page,total,maxPage,data}` 形式です。

| クエリ | 説明 |
| --- | --- |
| `page` | ページ番号（1始まり、300件/ページ） |
| `only` | `full`, `locked`, `protected`, `deleted` のいずれかで絞り込み |
| `ignore` | `full`, `locked`, `deleted` を除外。複数指定可。この綴りのパラメータ名です。 |
| `order` | `ASC` または `DESC`（既定値）。 |
| `sort` | `time` または `deletedat`。`deletedat` は `only=deleted` のときに適用されます。 |
| `findtype`, `findvalue` | `findtype` は `reason` または `id`。`findvalue` を部分一致検索します。 |

### `GET /api/backup/list` の例

```text
/api/backup/list?page=2&only=full&order=ASC
```

## ブロックイベント

### `GET /api/blockevents`

1ページあたり300件を返します。`page` は1始まりで、既定値は1。既定の並び順は新しい順です。

| クエリ | 説明 |
| --- | --- |
| `page` | ページ番号（1始まり、300件/ページ） |
| `only` | `PlaceBlock`, `BreakBlock`, `ExplodeBlock` のいずれかで絞り込み |
| `ignore` | 上記イベント種別を除外。複数指定可。この綴りのパラメータ名です。 |
| `order` | `ASC` または `DESC`（既定値）。 |
| `findtype`, `findvalue` | `findtype` は `typeid`, `id`, `player` のいずれか。`findvalue` を部分一致検索します。 |
| `dimension` | ディメンションIDとの完全一致 |
| `x`, `y`, `z` | 指定した座標と一致するイベントに絞り込み。軸ごとに指定できます。 |

応答形式は `{success,page,total,maxPage,data}` です。`data` の各要素は `id`, `actiontype`, `player`, `time`, `typeid`, `dimension`, `x`, `y`, `z` を持ちます。`actiontype` は `0` 設置、`1` 破壊、`2` 爆発破壊です。

例: `/api/blockevents?page=1&only=BreakBlock&dimension=minecraft:overworld&x=123&z=456`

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

サーバー、リソース、DB、直近バックアップの情報を返します。レスポンスの構成は次の通りです。

| フィールド | 内容 |
| --- | --- |
| `BDSVer`, `BSMVer` | BDSとBSMのバージョン |
| `cpu` | CPU使用率（`percent`）とCPUモデル（`cpumodel`） |
| `memory` | 空き・総メモリ（GB）と使用率（`free`, `total`, `percent`） |
| `uptime` | BSMプロセスの稼働秒数 |
| `tickInfo` | `tps` と `mspt` |
| `database.size` | DB本体とWALのサイズ（バイト） |
| `database.lastUpdate` | `events`, `blockevents`, `backups`, `jobs` の最終更新時刻。時刻はUNIXミリ秒で、BSM起動後まだ更新がない項目は `null` |
| `database.recodeCount` | `events`, `blockevents`, `backups`, `jobs` の各レコード件数 |
| `latestBackup` | このBSM起動中に開始した直近バックアップの開始時刻（UNIXミリ秒）と、フルバックアップかどうか |

## ジョブ状態とエクスポート


### `GET /api/jobs/list`

1ページ300件のジョブ一覧を返します。既定では作成日時の降順です。応答は `{success,page,total,maxPage,data}` 形式です。

| クエリ | 説明 |
| --- | --- |
| `page` | ページ番号（1始まり、300件/ページ、既定値1） |
| `only` | 状態: `Running`, `Ended`, `Failed`, `Interrupted` |
| `ignore` | 除外する状態を指定します。複数指定可。パラメータ名はこの綴りです。 |
| `order` | `ASC` または `DESC`（既定値）。 |
| `sort` | `createat` または `lastupdateat`（既定値 `createat`）。 |
| `findtype`, `findvalue` | `findtype` は `id` または `type`。`findvalue` を部分一致検索します。 |

状態は数値で、`0` = Running、`1` = Ended、`2` = Failed、`3` = Interrupted です。ジョブ種別（`type`）は `Backup`, `Restore`, `ExportBackup`, `GetPlayerInfo`, `Update`, `Restart` です。

### `GET /api/jobs/:jobid`

指定したIDのジョブレコードを返します。フィールドは `id`, `type`, `state`, `result`, `message`, `createat`, `lastupdateat` です。

```json
{
  "id": "019b4d20-7a00-7000-8000-000000000001",
  "type": "Backup",
  "state": 1,
  "result": {"fullBackup": false, "reason": "FromWebAPI"},
  "message": "PreparationsComplete",
  "createat": 1796550000000,
  "lastupdateat": 1796550005000
}
```

### `GET /temp/ExportBackup/:file`

完了したエクスポートジョブに紐づくファイルだけを返します。無効なファイル名や存在しないファイルは `400` です。

## WebSocketトークン

### `GET /api/getwstoken`

```json
{"token":"ワンタイムトークン"}
```

トークンは発行から60秒で失効し、WebSocket接続に1回使用すると無効になります。接続方法とイベント形式は[WebSocketドキュメント](Websocket.md)を参照してください。
