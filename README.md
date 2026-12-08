
# BSM(Bedrock Server Manager)

BSM は Node.js ベースの BDS (Bedrock Dedicated Server) 管理ツールです。サーバー設定の同期、ログ収集、バックアップ、自動通知、Webダッシュボード、WebSocketコンソールなどを提供します。

これによってマイクラ統合版サーバーの管理が三倍楽になります。(体感)

## ライセンス

 ### MIT LICENSE
 ### [ダッシュボードなどで使用しているフォント、アイコンのライセンスはこちら](/THIRD_PARTY_LICENSES.md)


## 概要
- server.properties の同期
- チャットログ・死亡ログの収集
- Discord への通知（設定時）
- 自動バックアップ（差分）
- Web ダッシュボードと RESTAPI
- WebSocket によるリアルタイムログ、ブロックイベント、CPU/メモリ、TPS/MSPTの配信とコマンド送信
- ディスコードからによるBDSの半自動アップデート

## ドキュメント
- config.js: [docs/config.md](docs/config.md)
- .env: [docs/env.md](docs/env.md)
- API: [docs/API.md](docs/API.md)
- WebSocket: [docs/Websocket.md](docs/Websocket.md)

## 必要条件
- Linux か Windowsの実行環境(Macは非対応)
- Node.js 22 以上

## セットアップ
1. 依存パッケージをインストール

```bash
npm install
```

## BetaAPI について

BSM はワールド起動時に **BetaAPI** の状態を自動判定・管理します。

### 初回起動時の挙動
- **ワールドが存在しない場合**: ワールド初期生成の後、自動再起動時に BetaAPI を有効にします
- **既存のワールドを配置した場合**: 
  - BetaAPI が無効な場合、自動的に `level.dat` を書き換えて BetaAPI を有効化
  - その後サーバーが自動再起動し、BetaAPI が有効な状態で起動します

> - 元の `level.dat` は `level.dat.old` としてバックアップされます

## 設定
- `config/config.js`：BSM の設定（WebUI, Discord, backup 等）
詳しくは[docs/config.md](docs/config.md) を参照してください。

- `.env`：BDS の `server.properties` に対応する一部の設定（`server-name`, `gamemode`, `level-name` など）
詳しくは[docs/env.md](docs/env.md) を参照してください。


（`config.js` / `.env`の設定サンプルはこのリポジトリ内に含まれています）

## 起動

```bash
npm start
```

デフォルトでは WebUI は `config.js` の `webUi.port`（デフォルト 3000）で起動します。
初回起動時はログに表示されるセットアップコードでオーナーアカウントを登録し、その後ログインして利用します。ViewerアカウントとAPI/WebSocket権限はオーナーが管理できます。

## Discord スラッシュコマンド

Discord Botを有効にしてBotトークンとギルドIDを設定すると、ギルドに以下のアプリケーションコマンドが登録されます。`/pl` はチャット通知チャンネルまたは管理者チャンネルで使用できます。その他はDiscordのAdministrator権限が必要で、管理者チャンネルで実行してください。

| コマンド | 用途 |
| --- | --- |
| `/pl` | オンラインプレイヤー一覧とTPS/MSPT |
| `/playerinfo gamertag:<名前>` | プレイヤー情報（`toAdmin.playerInfo.enabled` が有効な場合） |
| `/playerdeath gamertag:<名前> [limit:<件数>]` | 死亡ログ（既定10件、最大19件。`toAdmin.deathInfo.enabled` が有効な場合） |
| `/log [limit:<件数>]` | BDSログ（既定10件、最大30件） |
| `/blockevent [type] [player] [block]` | ブロックイベントを絞り込み。blockは自動補完対応 |
| `/backup backup type:<種類>` | 差分またはフルバックアップを実行 |
| `/backup restore target:<バックアップ>` | バックアップから復元（自動補完対応） |
| `/backup export target:<バックアップ>` | バックアップをZIPにエクスポート（自動補完対応） |
| `/backup list` | 本日のバックアップ一覧 |
| `/debug info` | BSM/BDSのバージョンと稼働状態、CPU/メモリ、TPS/MSPT、DBサイズとレコード件数・最終更新時刻、直近のバックアップ |
| `/debug walcheckpoint mode:<モード>` | SQLite WALチェックポイント（`PASSIVE`, `RESTART`, `TRUNCATE`） |
| `/debug update action:<操作>` | BDS更新確認、または確認ボタンを表示して更新開始 |
| `/debug forcerestart` | 確認ボタンを表示してBDSを強制再起動 |

各コマンドは `src/setGuildCommands.js` で定義されています。実行先チャンネルや機能の有効・無効は `config/config.js` のDiscord通知設定に従います。詳しくは[設定ドキュメント](docs/config.md)を参照してください。

## Minecraft内コマンド

既定アドオンを導入すると、`Game Directors` 権限で次のコマンドを実行できます。

| コマンド | 用途 |
| --- | --- |
| `/auieo:backup` | 差分バックアップを開始 |
| `/auieo:backup true` | フルバックアップを開始 |
| `/auieo:backuplist` | 本日のバックアップ一覧を表示 |
| `/auieo:addonreload` | 既定アドオンをコピーしてアドオンを再読み込み |

プレイヤー一覧にはTPS/MSPTも表示されます。Web APIのページングや検索パラメータは[APIドキュメント](docs/API.md)、WebSocketの追加イベントは[WebSocketドキュメント](docs/Websocket.md)を参照してください。


---

> デフォルトのWebダッシュボード及びdocs内のWebページに複数のSIL Open Font License 1.1ライセンスフォントを使用しています。ライセンス詳細はフォント名.LICENSEファイルを確認してください

> README.md、およびdocs 内のmdファイルには生成AIを使用しています
