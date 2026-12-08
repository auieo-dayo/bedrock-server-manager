# WebSocket ドキュメント

## 接続

1. セッションCookieをつきで `GET /api/getwstoken` を呼び出し、接続トークンを取得します。トークン発行には `VIEW_BLOCKEVENTS`、`VIEW_SERVER_INFO`、`VIEW_JOBS`、`VIEW_CONSOLE` のいずれかが必要です。
2. 取得後60秒以内に、次のURLへWebSocket接続します。

```text
ws://localhost:3000/ws?token=<token>
```

HTTPSで公開している場合は `wss://` を使用します。トークンは1回だけ使用でき、接続時に消費されます。トークンがない接続は `401`、無効または使用済みのトークンは `403` で拒否されます。WebSocket upgrade はIPごとに60秒あたり最大10回です。

## サーバーからのイベント

イベントはJSONで送られます。ログイベントの基本形は次の通りです。

```json
{"type":"chat","data":"Player1:hello"}
```

ログイベントには `BDS`, `chat`, `death`, `PlayerJoin`, `PlayerLeave`, `server` などがあります。`data` はイベントに応じた文字列です。

ブロックイベントは `blockLog` で通知されます。`action` は `0`（設置）、`1`（破壊）、`2`（爆発による破壊）です。`data` にはイベント情報が入り、爆発時は `blocks` 配列に対象ブロックが含まれます。

```json
{
  "type": "blockLog",
  "action": 0,
  "data": {
    "type": "blockEvent",
    "typeid": "minecraft:stone",
    "dim": "minecraft:overworld",
    "source": "Player1",
    "location": {"x": 1, "y": 64, "z": 2}
  }
}
```

ジョブの進捗通知:

```json
{"type":"middleJob","jobid":"job-id","isfailed":false,"message":"Restoring..."}
```

ジョブの終了通知:

```json
{"type":"endJob","jobid":"job-id","isfailed":false,"result":{"path":"/temp/ExportBackup/file.zip"}}
```

`result` はジョブ種別ごとの結果です。失敗時は `isfailed` が `true` になります。
ジョブイベントの受信には `VIEW_JOBS` が必要です。`jobid` を使って [`GET /api/jobs/:jobid`](API.md) で詳細を取得でき、一覧は [`GET /api/jobs/list`](API.md) で参照できます。

CPU・メモリ情報は `type: "liveInfo"` として約3秒ごとに配信され、`VIEW_SERVER_INFO` が必要です。CPU使用率の `cpuPercent` とメモリの各値は文字列です。TPS・MSPTは `type: "tickInfo"` としてBDSアドオンから約1秒ごと（20 tickごと）に配信され、こちらも `VIEW_SERVER_INFO` が必要です。TPSとMSPTの値は文字列です。

```json
{
  "type": "liveInfo",
  "cpuPercent": "12",
  "memory": {"percent":"53","free":"7.50","total":"16.00"}
}
```

```json
{"type":"tickInfo","tps":"20.00","mspt":"50.00"}
```

## クライアントからのコマンド送信

クライアントからBDSコマンドを送るには、次のJSONを送信します。

```json
{"type":"cmd","data":"say hello"}
```

サーバーは `data` を文字列に変換してBDSへ送ります。成功・失敗の応答メッセージは個別には返されません。
コマンド送信には `SEND_COMMAND` が必要です。イベント受信も権限で絞られ、ブロックログは `VIEW_BLOCKEVENTS`、コンソール系ログは `VIEW_CONSOLE`、サーバー情報は `VIEW_SERVER_INFO` が必要です。

## 接続例

```javascript
const tokenResponse = await fetch("http://localhost:3000/api/getwstoken");
const { token } = await tokenResponse.json();

const ws = new WebSocket(`ws://localhost:3000/ws?token=${encodeURIComponent(token)}`);
ws.addEventListener("message", (event) => {
  const message = JSON.parse(event.data);
  console.log(message);
});

// BDSへコマンド送信
ws.send(JSON.stringify({ type: "cmd", data: "say hello" }));
```

トークンAPIの詳細は[APIドキュメント](API.md#websocketトークン)を参照してください。
