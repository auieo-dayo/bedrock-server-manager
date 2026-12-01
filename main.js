// Bedrock Server Manager
import path from "path"
import WebSocket , {WebSocketServer} from "ws"
import dotenv from "dotenv"
dotenv.config({path:`.env`});
import PropertiesReader from "properties-reader";
import fs from "fs-extra"
import chalk from "chalk"
import * as discord from "discord.js"
import {v4} from "uuid"
import os from "os"


import wslimit from "./src/wslatelimit.js"
import wstoken from "./src/wstoken.js";
const wst = new wstoken(60000)
import config from "./src/config.js";
import playerstore from "./src/playerList.js"
import BanManager from "./src/ban.js"
import discordCommands from "./src/discord/commands.js"
import { setCommands } from "./src/discord/setGuildCommands.js"
import {formatDate,msToYMDHMS} from "./src/formatDate.js"
import BDS from "./src/BDS.js"
import Backup from "./src/backup.js"
import * as Logger from "./src/logger.js"
import betaApi from "./src/enableBetaApi.js"
import jobmanager from "./src/jobManagaer.js";
import fetchbds from "./src/fetchBDS.js";
import serverUdpPorts from "./src/sup-parse.js"
import BsmAPI from "./src/apis.js"

// project-root

const root = import.meta.dirname

// JobManager
const JobManager = new jobmanager()

// BDS PlayerStore

const onlinePlayer = new playerstore()

// BDS BanManager
const bm = new BanManager(root);




// BDS Paths

const BDS_path = path.join(root,"bds")
const BDS_file =
  process.platform === "win32"
    ? path.join(BDS_path, "bedrock_server.exe")
    : path.join(BDS_path, "bedrock_server")


let worldname = process.env["level-name"]
let servername = process.env["server-name"]

// BackupManager
const backup_path = path.join(root,"backup",servername,worldname)
const backup = new Backup(root,BDS_path,backup_path,worldname,JobManager,config)

// time

const dbpath = path.join(root,"datas","app.db")
await fs.ensureDir(path.dirname(dbpath))
const logm = new Logger.Logger(dbpath,config)

const BSMVer = (await fs.readJSON("package.json")).version
// StartupText
console.log(chalk.bgBlue(`BSM By auieo-dayo\nVersion:${BSMVer}`))
logm.Server(`BSM by auieo-dayo | Ver:${BSMVer}`,true)

// OSチェック
const runningOS = os.platform()
if (!["win32","linux"].includes(runningOS)) {
  console.error(chalk.bgRed("動作対象外のOSです"))
  process.exit(1)
}

const fetchBDS = new fetchbds(root,BDS_path)

// BDS Check
if (!await fs.pathExists(BDS_file)) {
  console.log(chalk.green("BDSの存在を確認できませんでした。DLします。"))
  logm.Server("[fetchBDS] - BDSが見つからないので取得しています")
  await fetchBDS.fetchBDS(config.update.Minecraft.isPreview,fetchBDS.getRunningOS(),await fetchBDS.getLatestVersion())
  logm.Server("[fetchBDS] - 完了しました")
}


// BDS properties Path

const properties_path = path.join(BDS_path,"server.properties")
const env_list = [
  "server-name",
  "gamemode",
  "difficulty",
  "allow-cheats",
  "max-players",
  "server-port",
  "server-portv6",
  "level-seed",
  "level-name",
  "allow-list",
  "transport",
  "server-udp-ports"
]
// BDS properties edit
async function syncEnv() {
  const properties = PropertiesReader({sourceFile:properties_path});
  for (const item of env_list) {
    if (typeof process.env[item] == "undefined") continue;
    properties.set(item,process.env[item])
  }
  properties.set("content-log-console-output-enabled","true")
  await properties.save(properties_path);
}
await syncEnv()

// serverUdpPortsの表示
if (process.env["transport"] === "nethernet") {
  const sup = serverUdpPorts(process.env["server-udp-ports"])
  let tex = "[Server-UDP-Ports-Settings-Checker] - "
  if (!sup.iserr) {
    tex += sup.IP ? `${sup.IP}向けに`:""
    tex += `内部ポート:${sup.localport.start}から${sup.localport.end}を`
    tex += sup.publictport.start && sup.publictport.end ? `外部ポート:${sup.publictport.start}から${sup.publictport.end}向けに公開する前提の設定です`:"公開する前提の設定です"
    console.log(chalk.green(tex))
  } else {
    tex += `server-udp-portsが設定されていないか設定値が不正です。他プレイヤーがサーバーに参加できない可能性があります。`
    console.log(chalk.bgRed(tex))
  }
}

// default_server_addon module config
const DSD_modules = [
    "@minecraft/server",
    "@minecraft/server-ui",
    "@minecraft/server-admin",
    "@minecraft/server-net"
]
const DSD_modules_path = path.join(BDS_path,"config","default","permissions.json")
async function setModuleConfig() {
const nowDSD_modules = await fs.readJSON(DSD_modules_path)
DSD_modules.map((item)=>{
  if (!nowDSD_modules.allowed_modules.includes(item)) {
    nowDSD_modules.allowed_modules.push(item)
  }
})
await fs.writeJSON(DSD_modules_path,nowDSD_modules)
}
await setModuleConfig()


// WebServer
import express from "express";
const app = express();
import http from "http"
const server = http.createServer(app);

import basicAuth from "express-basic-auth"

const PORT = config.webUi.port;

import rateLimit from "express-rate-limit";

app.set('trust proxy', config.webUi.trustProxy);




// CORS
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*'); // 全オリジン許可
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204); // プリフライト対応
  }
  next();
});

// JSON
app.use(express.json());

// BDS Send Basic

// Passwordの生成
const BDSsendPass = v4();


app.use('/api/bds/',(req,res,next)=>{
  if (!["127.0.0.1","::1","::ffff:127.0.0.1"].includes(req.socket?.remoteAddress)) return res.sendStatus(404);
  next()
})
app.use('/api/bds/', basicAuth({
  users: { "BDS_Send" : `${BDSsendPass}` },
  challenge: false,           // 認証ダイアログを出す
  realm: 'BDS-Send-Path-Login'         // ダイアログに表示される領域名
}));
app.post('/api/bds/send',async (req,res,next)=>{
  try {
    const body = req.body
    if (typeof body.type != "string") {
      return res.status(400).type("json").send({"status":false})
    }

    switch(body.type) {
      case "chat":{
        const {msg,sender} = body
        chatmng.sendtoDis(sender,msg)
        res.status(200).type("json").send({"status":true})
        break;
      }
      case "death":{
        const {source,reason,location,dim} = body
        DeathtoDis(source,reason)
        logm.Death(source,reason,location,dim)

        res.status(200).type("json").send({"status":true})
        break;
      }
      case "backup":{
        const {source,isfull,isEntity} = body
        const list = await backup.waitForPreparationsComplete(bds)
        if (isfull) {
          await backup.backup(list,true,true,onlinePlayer,bds)
          if (isEntity && source) bds.sendCommand(`tellraw ${source} {"rawtext":[{"text":"§cFull Backup Success"}]}`)
        } else {
          await backup.backup(list,false,true,onlinePlayer,bds)
          if (isEntity && source) bds.sendCommand(`tellraw ${source} {"rawtext":[{"text":"§cBackup Success"}]}`)
        }
        res.status(200).type("json").send({"status":true})
        break;
      }
      case "playerinfo": {
        JobManager.emit("endJob",body.jobID,false,body)
        res.status(200).type("json").send({"status":true})
        break;
      }
      case "blockEvent": {
        if (![0,1,2].includes(body.action)) return res.status(400).type("json").send({"status":false});

        const {dim,source,location,action} = body
        const typeid = body.typeid

        if (action === 0) logm.PlaceBlock(source,typeid,dim,location)
        if (action === 1) logm.BreakBlock(source,typeid,dim,location)
        if (action === 2) logm.ExplodeBlock(source,dim,location,body.blocks)
        res.status(200).type("json").send({"status":true})
        break;
      }
      default:{
        res.status(400).type("json").send({"status":false})
        break;
      }
    }
    
  } catch(err) {
    next(err)
  }
})




// Websocket Server

const wss = new WebSocketServer({ noServer: true, path: "/ws" });

if (config.console.bsmSystemLogToConsole) console.log(chalk.bgBlue(`WebSocket Ready`))

const wsl = new wslimit(60000,10)
server.on("upgrade", (req, socket, head) => {
  if (!wsl.limit(req,socket)) return

  const url = new URL(req.url, `http://${req.headers.host}`);

  const token = url.searchParams.get("token");
  if (!token) {
    socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
    return socket.destroy();
  }
  
  const res = wst.use(token)
  if (!res.passed) {
    socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
    return socket.destroy();
  }

  wss.handleUpgrade(req, socket, head, ws => {
    wss.emit("connection", ws, req);
  });
});



wss.on('connection', (ws) => {

ws.on('message', (message) => {
    try {
      const msg = JSON.parse(message)
      if (msg.type == "cmd") {
        bds.sendCommand(`${String(msg.data)}`)
      }
    } catch(e) {
      console.error(chalk.red(e.message))
    }
  });
});

// 一瞬BDS
/**
 * @type {BDS}
 */
let bds = new BDS(BDS_path,BDS_file,logm,wss,false); 


// またWebServer
// ここから普通にダッシュボードとかのAPI

const BSMAPI = new BsmAPI(logm,onlinePlayer,JobManager,bds,bm,backup,BSMVer,config,fetchBDS,{syncEnv,setModuleConfig,addon_copy}) 

// lateLimit
const limit = rateLimit({
  windowMs: 60 * 1000, // 1分
  max: 200, // 最大200リクエスト
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/',limit)

//  Basic
if (config.webUi.basicAuth.enable) {
  app.use('/', basicAuth({
    users: { [config.webUi.basicAuth.username ?? "admin"] : config.webUi.basicAuth.password ?? "admin" },
    challenge: true,           // 認証ダイアログを出す
    realm: 'BSM-DashBoard-Login'         // ダイアログに表示される領域名
  }));
} else console.log(chalk.bgGreen("[WEB] DISABLED BASICAUTH"))

app.get('/api/getwstoken',(req,res,next)=>{
  try {
    const token = wst.gettoken()
    return res.type("json").send(JSON.stringify({token},null,2)) 
  }catch(err) {
    next(err)
  }
})

const apisRouter = express.Router();

// ログ
apisRouter.get('/logs',(req,res,next)=>{
  try {
    let limit = Number(req.query.limit)
    if (!Number.isSafeInteger(limit) || limit <= 0 || limit >= 2000) limit = 250 
    const logs = BSMAPI.getLog(limit);
    res.type("application/json").send(logs)
  }catch(e) {
    next(e);
  }
})

// オンラインリスト
apisRouter.get('/onlinelist',(req,res,next)=>{
  try {
    const onlineList = BSMAPI.getOnlineList()
    res.type("application/json").send(onlineList)
  } catch(e) {
    next(e);
  }
})

// プレイヤー詳細情報取得
apisRouter.get('/player/:playername/info',async(req,res,next)=>{
  try {
    const playername = req.params.playername

    const playerInfo = await BSMAPI.getPlayerInfo(playername)
    // プレイヤーがいないなら404を返す
    if (playerInfo.iserr) {
      return res.status(404).send("Player is not found.")
    }

    res.type("application/json").status(200).send(playerInfo)
  } catch(e) {
    if (e.message === "Get PlayerInfo Timeout.") {
      res.status(504).send("BDS Timeout Error.")
    } else if (e.message === "PlayerInfo API Validation Error") {
      res.status(400).send("Validation Error")
    } else next(e);
  }
})

// 死亡ログ
apisRouter.get('/player/:playername/deaths',(req,res,next)=>{
  try {
    const playername = req.params.playername

    let limit = Number(req.query.limit)
    if (!Number.isSafeInteger(limit) || limit <= 0 || limit >= 500) limit = 10

    const deathInfo = BSMAPI.getPlayerDeathInfo(playername,limit)

    if (!deathInfo[0]) {
      return res.status(404).send("Player death log is not found.")
    }
    
    res.type("application/json").send(deathInfo)

  } catch(e) {
    if (e.message === "LastLogoutInfo API Validation Error") {
      res.status(400).send("Validation Error")
    } else next(e);
  }
})

// ログアウトログ
apisRouter.get('/player/:playername/lastlogout',(req,res,next)=>{
  try {
    const playername = req.params.playername

    const lastLogout = BSMAPI.getLastLogoutInfo(playername)

    if (!lastLogout.success) {
      return res.status(404).send("Player logout log is not found.")
    }
    res.type("application/json").send(lastLogout)
    
  } catch(e) {
    if (e.message === "LastLogoutInfo API Validation Error") {
      res.status(400).send("Validation Error")
    }
    next(e);
  }
})

// BAN系だけど流れ的にAPIの方
apisRouter.get('/player/:playername/isbanned',(req,res,next)=>{
  try {
    const playername = req.params.playername
    // プレイヤー名が空の場合に処理せず返す
    if (!playername) {
      return res.status(404).send("Player is not found.");
    }

    const isBanned = BSMAPI.ban.isBanned(playername)

    res.type("application/json").send(isBanned)
  }catch(e){
    if (e.message === "IsBanned API Validation Error") {
      res.status(400).send("Validation Error")
    } else next(e);
  }
})

// BAN系
const banRouter = express.Router()

// BAN
banRouter.post('/ban',(req,res,next)=>{
  try {
    const {playername,reason,expiredtime,author} = req.body

    BSMAPI.ban.ban(playername,reason,{isdiscord:false,author},expiredtime)

    res.type("application/json").send({success:true})

  } catch(e) {
    if (e.message === "BAN API Validation Error") {
      res.status(400).send("Validation Error")
    } else next(e);
  }
})

// BanList
banRouter.get('/list',(req,res,next)=>{
  try {
    const list = BSMAPI.ban.list()
    res.type("application/json").send(list)
  }catch(e) {
    next(e)
  }
})

// Pardon
banRouter.post('/pardon',(req,res,next)=>{
  try {
    const playername = req.body.playername
    const pardonResponse = BSMAPI.ban.pardon(playername)
    res.type("application/json").send(pardonResponse)
  }catch(e) {
    if (e.message === "Pardon API Validation Error") {
      res.status(400).send("Validation Error")
    } else next(e);
  }
})

apisRouter.use("/ban",banRouter)

// バックアップ系
const backupRouter = express.Router()

// Backup
backupRouter.post('/backup',(req,res,next)=>{
  try {
    let isFull = req.body.fullbackup
    if (typeof isFull !== "boolean") isFull = false;
    const {jobID} = BSMAPI.backup.backup(isFull)
    res.type("application/json").status(202).send({jobID})
  }catch(e) {
    next(e)
  }
})

// Restore
backupRouter.post('/restore',(req,res,next)=>{
  try {
    const target = req.body.target
    const {jobID} = BSMAPI.backup.restore(target)
    res.type("application/json").status(202).send({jobID})
  } catch(e) {
    if (e.message === "BackupRestore API Validation Error") {
      res.status(400).send("Validation Error")
    } else next(e);
  }
})

// Export
backupRouter.post('/export',(req,res,next)=>{
  try {
    const target = req.body.target
    const exportRes = BSMAPI.backup.export(target)
    res.type("application/json").status(202).send({jobID:exportRes.jobID})
  }catch(e) {
    if (e.message === "BackupExport API Validation Error") {
      res.status(400).send("Validation Error")
    } else next(e);
  }
})

// List
backupRouter.get('/list',async(req,res,next)=>{
  try {
    let isInculudeAllBackups = false
    if (req.query.includeAllBackups) isInculudeAllBackups = true;
    const list = await BSMAPI.backup.list(isInculudeAllBackups)
    res.type("application/json").send(list)
  }catch(e) {
    if (e.message === "BackupExport API Validation Error") {
      res.status(400).send("Validation Error")
    } else next(e);
  }
})

apisRouter.use("/backup",backupRouter)

// ブロックイベント
apisRouter.get('/blockevents',(req,res,next)=>{
  try {
    let limit = Number(req.query.limit)
    if (!Number.isSafeInteger(limit) || limit <= 0 || limit >= 3000) limit = 500
    
    // ?period[from]=<UNIXTimeStamp>&period[to]=<UNIXTimeStamp>
    // ?block=minecraft:stone&block:minecraft:dirt
    // ?actiontype=0&actiontype=1
    const filter = {
      block:[],
      actiontype:[],
      period: {from:null,to:null},
      player:[]
    }
    // periodのfromとtoを軽く確認してから入れる
    if (typeof req.query.period?.from === "string" &&
       typeof req.query.period?.to === "string" &&
       req.query.period?.from.trim() !== "" &&
       req.query.period?.to.trim() !== "" &&
       Number.isSafeInteger(Number(req.query.period?.from)) &&
       Number.isSafeInteger(Number(req.query.period?.to)) ) {
        filter.period.from = Number(req.query.period.from)
        filter.period.to = Number(req.query.period.to)
    }
    // block
    if (Array.isArray(req.query.block)) {
      filter.block = req.query.block.filter((v)=>typeof v === "string")
    } else if (typeof req.query.block === "string") {
      filter.block.push(req.query.block)
    }
    // player
    if (Array.isArray(req.query.player)) {
      filter.player = req.query.player.filter((v)=>typeof v === "string")
    } else if (typeof req.query.player === "string") {
      filter.player.push(req.query.player)
    }
    // actiontype
    [req.query.actiontype].flat().forEach((v) => {
      if (
        (typeof v === "number" || (typeof v === "string" && v.trim() !== "")) &&
        Number.isSafeInteger(Number(v))
      ) {
        filter.actiontype.push(Number(v));
      }
    });

    const blockevents = BSMAPI.getBlockEventLog(filter,limit)
    res.type("application/json").send(blockevents)
  }catch(e) {
    if (e.message === "BlockEvent API Validation Error") {
      res.status(400).send("Validation Error")
    } else next(e);
  }
})

// デバッグ系処理
const debugRouter = express.Router()

// WalCheckPoint
debugRouter.post("/walcheckpoint",(req,res,next)=>{
  try {
    // "PASSIVE" | "RESTART" | "TRUNCATE" | undefined
    const checkpointRes = BSMAPI.db.WALCheckPoint(req.body?.mode)
    res.type("application/json").send(checkpointRes)
  } catch(e) {
    if (e.message === "DB WALCheckPoint API Validation Error") {
      res.status(400).send("Validation Error")
    } else next(e);
  }
})

// ServerForceRestat
const forceRestartToken = new Map()
debugRouter.post('/server/forcerestart',(req,res,next)=>{
  try {
    const token = v4()
    const expired = Date.now()+1000*60*5
    forceRestartToken.set(token,expired)
    res.type("application/json").send({token,message:"Reply to /api/debug/server/forcerestart/confirm",expired})
  }catch(e) {
    next(e)
  }
})
// ServerRestat Comfim
debugRouter.post('/server/forcerestart/confirm',(req,res,next)=>{
  try {
    const token = req.body.token
    if (!token) return res.status(400).send("Validation Error");

    const info = forceRestartToken.get(token)
    if (!info || Date.now() > info?.expired) return res.sendStatus(401);
    forceRestartToken.delete(token)
    
    BSMAPI.BDS.forceRestart()

    res.type("application/json").send({message:"success"})
    

  }catch(e) {
    next(e)
  }
})

// CheckUpdate
debugRouter.get('/server/checkupdate',async(req,res,next)=>{
  try {
    const updateInfo = await BSMAPI.BDS.CheckUpdate()
    res.type("application/json").send(updateInfo)
  }catch(e) {
    next(e)
  }
})

// BDS Update
const BDSUpdateToken = new Map()
debugRouter.post('/server/update',(req,res,next)=>{
  try {
    const token = v4()
    const expired = Date.now()+1000*60*5
    BDSUpdateToken.set(token,expired)
    res.type("application/json").send({token,message:"Reply to /api/debug/server/update/confirm",expired})
  }catch(e) {
    next(e)
  }
})

// BDS Update confirm
debugRouter.post('/server/update/confirm',async(req,res,next)=>{
  try {
    const token = req.body.token
    if (!token) return res.status(400).send("Validation Error");

    const info = BDSUpdateToken.get(token)
    if (!info || Date.now() > info?.expired) return res.sendStatus(401);
    BDSUpdateToken.delete(token)
    
    const { jobID } = BSMAPI.BDS.update()

    res.type("application/json").status(202).send({jobID})
    

  }catch(e) {
    next(e)
  }
})

// DebugInfo
debugRouter.get('/info',async(req,res,next)=>{
  try {
    const info = await BSMAPI.getInfo()
    const DBsize = await BSMAPI.db.getSize()
    const lastDBUpdate = BSMAPI.db.getLastUpdate()
    const DBRecodeCount = BSMAPI.db.getRecordCount()
    

    const result = {...info,database:{size:DBsize,lastUpdate:lastDBUpdate,recodeCount:DBRecodeCount},backup:latestbackup}
    res.type("application/json").status(200).send(result)
    
  }catch(e) {
    next(e)
  }
})

apisRouter.use("/debug",debugRouter)

app.use("/api",apisRouter)



app.get("/temp/ExportBackup/:file",async(req,res,next)=>{
  try {
    if (!req.params.file) return res.sendStatus(400);
    const jobs = [...JobManager.jobs.values()]
    const job = jobs.find((v)=>(v.jobType==="BackupExport"&&v.result.path === `/temp/ExportBackup/${req.params.file}`))
    if (!job) return res.sendStatus(400);
    const p = path.join(root,"temp","BackupExport",req.params.file)
    if (!await fs.exists(p)) return res.sendStatus(400);

    res.sendFile(p)

  }catch(e){next(e)}
})
app.get("/api/jobs/:jobid",(req,res,next)=>{
  try {
    const jobid = req.params.jobid
    const job = JobManager.getJob(jobid)
    return res.send(job)
  }catch(e){next(e)}
})


app.use(express.static(path.join(root,"www")))

app.use((err, req, res,next) => {
  console.error(chalk.red('[WEB ERROR]'), err);
  if (res.headersSent) return next(err);
    res.status(500).json({
      error: 'internal_error',
      message: err.message
    });
});



const start = async () => {
  server.listen(PORT,"0.0.0.0",() => {
    if (config.console.bsmSystemLogToConsole) console.log(chalk.bgBlue(`WebServer&WebSocket Ready(http://localhost:${PORT})`))
  });
};

start();

function WSbroadcast(json) {
  wss.clients.forEach ((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify(json));
    }
  });
}

// JobBroadCast

JobManager.on("endJob",(jobid,isfailed,result)=>{
  WSbroadcast({type:"endJob",jobid,isfailed,result})
})
JobManager.on("middleJob",(jobid,isfailed,__result,message)=>{
  WSbroadcast({type:"middleJob",jobid,isfailed,message})
})

// Discord

const client = new discord.Client({
    intents: [
      discord.GatewayIntentBits.Guilds, // サーバーに関するイベント
      discord.GatewayIntentBits.GuildMessages, // メッセージ関連
      discord.GatewayIntentBits.MessageContent, // メッセージの内容を取得（超重要！）
    ]
  });

async function sendLongMessage(channel, text, limit = 2000) {
try {
  for (let i = 0; i < text.length; i += limit) {
    await channel.send(text.slice(i, i + limit));
  }
}catch(e){
  console.log(`[SLM-Error]${e.message}`)
}
}


/**
 * @type {{
 *   chat: import("discord.js").TextChannel,
 *   serverStatus: import("discord.js").TextChannel
 *   admin: import("discord.js").TextChannel
 * }}
 */
const channels = {
  "chat": null,
  "serverStatus": null,
  "admin": null
}

async function LLtoDis(name,type) {
  if (!channels.chat) return
  if (!client.isReady()) return
  if (!config.Discord.notifications.chat.enabled) return
  let hex
  if (type === "logout") {
    type = "ログアウトしました"
    hex = 0xD20000
  } else if (type === "join") {
    type = "ログインしました"
    hex = 0x00bd0f
  }
  const embed = new discord.EmbedBuilder()
  .setTitle(`${name}が${type}`)
  .setDescription(`[${servername}]${worldname}`)
  .setColor(hex)
  .setTimestamp(new Date())
  await channels.chat.send({ embeds: [embed] });
}

async function DeathtoDis(name,data) {
  WSbroadcast({ type: "death", data: `${name}(${data})`})
  if (config.console.deathLogToConsole) console.log(chalk.magenta(`${name}(${data})`))
  if (!client.isReady()) return
  if (!channels.chat) return
  if (!config.Discord.notifications.chat.playerDeath) return
  const embed = new discord.EmbedBuilder()
  .setTitle(`${name}(${data})`)
  .setDescription(`[${servername}]${worldname}`)
  .setColor(0xad0000)
  .setTimestamp(new Date())
  await channels.chat.send({ embeds: [embed] });
}


const parseMessageFromMC = (msg="")=>msg.replaceAll("<@","<@ ")
  .replaceAll("<&","<& ")
  .replaceAll("@everyone","@ everyone")
  .replaceAll("@here","@ here")
  .replaceAll("discord.gg/","discord .gg")

const chatmng = {
  "sendtoMC": async(name,message) => {
    if (config.console.chatLogToConsole) console.log(chalk.yellow(`[D]${name}:${message}`))
    const returnText = `§3[D]${name}§r:${message}`
    logm.Chat(name,true,message)
    WSbroadcast({ type: "chat", data: `[D]${name}:${message}`})
    const base64 = Buffer.from(returnText.replace(/\n/g,"\\n")).toString('base64');
    if (onlinePlayer.getAll().length != 0) bds.sendCommand(`send "${JSON.stringify({type:"chat","data":base64}).replaceAll("\"","'").replaceAll("\\","\\\\'")}"`,true)
  },
  "sendtoDis": async(name,message) => {
    if (config.console.chatLogToConsole) console.log(chalk.yellow(`${name}:${message}`))
    const returnText = `\`${name}\`:${parseMessageFromMC(message)}`

    WSbroadcast({ type: "chat", data: `${name}:${message}`})
    logm.Chat(name,false,message)

    if (!config.Discord.notifications.chat.enabled) return
    if (!client.isReady()) return
    sendLongMessage(channels.chat,returnText)
  }
}
const sendStartEmbed= async()=>{
  const serverStartEmbed = new discord.EmbedBuilder()
  .setTitle("サーバーがスタートしました。")
  .setDescription(`[${servername}]${worldname}`)
  .setColor(0x6ff542)
  .setTimestamp(new Date())
  await channels.serverStatus.send({embeds:[serverStartEmbed]})
}
let discordstarted = false
client.once(discord.Events.ClientReady, async () => {
    if (config.console.bsmSystemLogToConsole) console.log(chalk.bgBlue(`[Discord]Login success: ${client.user.tag}`));
    
    // Channel取得
    try {
        if (config.Discord.notifications.chat.enabled) {
          channels.chat = await client.channels.fetch(`${config.Discord.notifications.chat.channelId}`,{force: true,allowUnknownGuild: true});
        }

        if (config.Discord.notifications.toAdmin.enabled) {
          channels.admin = await client.channels.fetch(`${config.Discord.notifications.toAdmin.channelId}`,{force: true,allowUnknownGuild: true});
        }

        await setCommands(client,config.Discord.guildId)

        if (config.Discord.notifications.serverStatus.enabled) {
          channels.serverStatus = await client.channels.fetch(`${config.Discord.notifications.serverStatus.channelId}`,{force: true,allowUnknownGuild: true});
          await sendStartEmbed()
          discordstarted = true
        }

    } catch (error) {
        console.error(chalk.red(`${error}`));
    }
});



const deprecatePrefix = async (message,slashcommand)=> {
  await message.reply({content:`このプレフィックスコマンドは**非推奨になりました**\n\nスラッシュコマンド: ${slashcommand} をお使いください`,flags:discord.MessageFlags.SuppressNotifications})
}
// Discordチャットイベント
client.on(discord.Events.MessageCreate, message => {
  if (message.channelId == config.Discord.notifications.chat.channelId) {
    if (message.author.bot) return;
    // helpなら
    if (message.content == "?help") {
      const commands = {
        "help": {
          "enabled": true,
          "prefix": ["?help"],
          "description": "このヘルプを表示します。"
        },
        "playerlist": {
          "enabled": true,
          "prefix": ["?pl","?playerlist"],
          "description": "プレイヤーリストを表示します。"          
        }
      }
      const md = Object.entries(commands)
          .filter(([_, cmd]) => cmd.enabled)
          .map(([name, cmd]) =>
            `\`${name}\`**${cmd.prefix.join(" | ")}**\n${cmd.description}`
          )
          .join("\n\n")
      return message.reply(`# Helps\n${md}`)
    }
    // PlayerListなら
    if (message.content == "?playerlist" || message.content == "?pl") return discordCommands.chat.pl(onlinePlayer,message);

    // チャットを送信
    chatmng.sendtoMC(message.author.displayName,message.content)


    // 管理者用ディスコチャンネルなら
    } else if (message.channelId == config.Discord.notifications.toAdmin.channelId && config.Discord.notifications.toAdmin.enabled) {
      // helpなら
      if (message.content == "?help") {
        const commands = {
          "help": {
            "enabled": true,
            "prefix": ["?help"],
            "description": "このヘルプを表示します。"
          },
          "playerinfo": {
            "enabled": config.Discord.notifications.toAdmin.playerInfo.enabled,
            "prefix": config.Discord.notifications.toAdmin.playerInfo.prefix,
            "description": "簡単なプレイヤーの情報を取得します。"          
          },
          "deathinfo": {
            "enabled": config.Discord.notifications.toAdmin.deathInfo.enabled,
            "prefix": config.Discord.notifications.toAdmin.deathInfo.prefix,
            "description": "最新十件で死亡場所等を取得します"
          },
          "BAN": {
            "enabled": config.Discord.notifications.toAdmin.ban.enabled,
            "prefix": config.Discord.notifications.toAdmin.ban.prefix,
            "description":"BAN系の操作(list,isbanned,ban,pardon)"
          }
        }
       const md = Object.entries(commands)
            .filter(([_, cmd]) => cmd.enabled)
            .map(([name, cmd]) =>
              `\`${name}\`**${cmd.prefix.join(" | ")}**\n${cmd.description}`
            )
            .join("\n\n")
        message.reply(`# Helps\n${md}`)
      }
      
      // playerinfo プレフィックスで始まっていたら
      if (config.Discord.notifications.toAdmin.playerInfo.enabled && config.Discord.notifications.toAdmin.playerInfo.prefix.some(pre => message.content.startsWith(pre))) {
        const prefix = config.Discord.notifications.toAdmin.playerInfo.prefix.find(pre =>
          message.content.startsWith(`${pre} `)
        )
        if (prefix) {
          const content = message.content.slice(prefix.length+1)
          discordCommands.admin.p(bds,message,content)
          deprecatePrefix(message,"/p")
        }
     } 

      // deathinfo プレフィックスで始まっていたら
      if (config.Discord.notifications.toAdmin.deathInfo.enabled && config.Discord.notifications.toAdmin.deathInfo.prefix.some(pre => message.content.startsWith(pre))) {
        const prefix = config.Discord.notifications.toAdmin.deathInfo.prefix.find(pre =>
          message.content.startsWith(`${pre} `)
        )
        if (prefix){ 
          const content = message.content.slice(prefix.length+1)
          discordCommands.admin.d(content,message,channels.admin,logm)
          deprecatePrefix(message,"/d")
        }
      }

      // BAN プレフィックスで始まっていたら
      if (config.Discord.notifications.toAdmin.ban.enabled && config.Discord.notifications.toAdmin.ban.prefix.some(pre => message.content.startsWith(pre))) {
        const prefix = config.Discord.notifications.toAdmin.ban.prefix.find(pre =>
          message.content.startsWith(`${pre} `) 
        )
        if (prefix){ 
          const content = message.content.slice(prefix.length+1).trim().split(/\s+/);
          if (!content[0]) {
            return sendLongMessage(channels.admin,"# list,isbanned,ban,pardonを指定してください")
          }
          switch(content[0]) {
            case "list": {
              discordCommands.admin.ban.list(bm,message)
              deprecatePrefix(message,"/ban list")
              break;
            }
            case "isbanned": {
              discordCommands.admin.ban.isbanned(bm,content[1],message)
              deprecatePrefix(message,"/ban isbanned")
              break;
            }
            case "ban": {
              discordCommands.admin.ban.ban(content[1],content[2],bm,onlinePlayer,bds,message,{author:message.author,isdiscord:true})
              deprecatePrefix(message,"/ban ban")
              break;
            }
            case "pardon": {
              discordCommands.admin.ban.pardon(content[1],bm,message)
              deprecatePrefix(message,"/ban pardon")
              break;
            }
            case "help": {
              message.reply({content:"# BanHelp\nlist\nisbanned `<playername>`\nban `<playername>` `<reason>`\npardon `<playername>`"})
              deprecatePrefix(message,"/ban")
              break
            }
          }
        }
      }
    }

});

/**
 * @type {{ data: {value:number, name:string}[], last: number }}
 */
const backupCache = {data:[],last:0}
async function getBackupCache() {
  const diff =  Date.now() - backupCache.last
  if (1000*30 <= diff) {
    const list = await backup.getlist(null,true)
    backupCache.data = list.data.fullbackuplist.map((v)=>{
      const Bdate = new Date(`${v.date.yyyy}/${v.date.MM}/${v.date.dd} ${v.date.hh}:${v.date.mm}:${v.date.ss}`)
      const j = {value:String(Bdate.getTime()),name:v.fullpathja}
      return j
    })
    backupCache.last = Date.now()  
  }
  return backupCache.data
  
}

const Blocks = {list:new Set(),last:0}
function getBlocks() {
  const diff =  Date.now() - Blocks.last
  if (1000*60*60*24 <= diff) {
    const res = logm.db.prepare(`SELECT DISTINCT typeid FROM blockevents`).all()
    Blocks.list = new Set(res.map(v=>v.typeid))
    Blocks.last = Date.now()
  }
  return Blocks.list
}

// Discordイベント
client.on(discord.Events.InteractionCreate,async (interaction)=>{
  const { channel } = interaction
  // 対象サーバー以外ならスキップ
  if(config.Discord.guildId !== channel.guildId) return
  // AutoCompleteの設定
  if (interaction.isAutocomplete()) {
    const focused = interaction.options.getFocused(true);
    const commandName = interaction.commandName
    // BlockEventsのAutoComplete
    if (focused.name == "block" && commandName == "block") {
      if (!config.blockLog.enabled) {
        return await interaction.respond([])
      }
      const q = focused.value.toLowerCase()
      /**
       * @type {string[]}
       */
      const blocks = [...getBlocks()]
      const starts = blocks.filter(v =>{
        return v.toLowerCase().startsWith(q) || v.toLowerCase().replace("minecraft:","").startsWith(q)
      })
      const includes = blocks.filter(v => {
        const lower = v.toLowerCase()
        const clean = lower.replace("minecraft:", "")

        return (
          !lower.startsWith(q) &&
          !clean.startsWith(q) &&
          (
            lower.includes(q) ||
            clean.includes(q)
          )
        )
      })

      const result = [...starts, ...includes].slice(0,25).map((v)=>{return {name:v,value:v}})
            
      return await interaction.respond(result)
    }
    // BackupのAutoComplete
    if (focused.name == "target" && commandName == "backup") {
      const cachelist = await getBackupCache()
      let blist = [...cachelist].sort((a,b)=>Number(b.value) - Number(a.value))
      if (focused.value) {
        blist = blist.filter((v)=>`${v.value}`.startsWith(focused.value))
      }
      blist = blist.slice(0,25)
      return await interaction.respond(blist)
    }
  }

  // ボタンの場合
  if (interaction.isButton()) {
    const buttonid = interaction.customId
    const [key,timeout,userid] = buttonid.split("_")
1
    // BDSのアップデートなら
    if (key === "bdsUpdate") {
      await interaction.update({components:[]})
      // 本人以外なら
      if (userid !== interaction.user.id) {
        await interaction.followUp({content:"本人以外は実行できません。"});
        return
      }
      // アップデート中なら
      if (fetchBDS.updating) {
        await interaction.followUp({content:"アップデート中です"});
        return
      }
      
      if (timeout < Date.now()) return;
      
      const msg = await interaction.followUp({content:"アップデート中です...(BDSの終了待機中)"})

      const onClose = async() =>{
        msg.edit({content:"アップデート中です...(コピー,展開中)"})
        bds.off("close",onClose)
        await fetchBDS.fetchBDS(config.update.Minecraft.isPreview,fetchBDS.getRunningOS(),await fetchBDS.getLatestVersion())
        msg.edit({content:"アップデート中です...(その他初期化処理)"})
        await syncEnv()
        await setModuleConfig()
        await addon_copy()
        msg.edit({content:"アップデートが完了しました"})
        bds.restart()
      }
      bds.on("close",onClose)
      bds.exit()
    }

    // ForceRestartなら
    // forceRestart_${Date.now() + 1000*60*5}_${interaction.user.id}
    if (key === "forceRestart") {
      await interaction.update({components:[]})
      // 本人以外なら
      if (userid !== interaction.user.id) {
        await interaction.followUp({content:"本人以外は実行できません。"});
        return
      }
      // タイムアウト
      if (timeout < Date.now()) return;

      await interaction.followUp({content:"強制再起動を開始しました。"})

      bds.bds.once("close",()=>{
        bds.restart()
      })
      bds.forceExit("SIGKILL")
      
    }
  }

  // コマンド以外ならreturn

  if (!interaction.isCommand()) return;
  const { commandName } = interaction;  
  // PlayerListの場合
  if (commandName == "pl" && [config.Discord.notifications.chat.channelId,config.Discord.notifications.toAdmin.channelId].includes(channel.id)) return await discordCommands.chat.pl(onlinePlayer,interaction);

  // 以降はAdminチャンネル用コマンドだからここでチェック
  if (channel.id !== config.Discord.notifications.toAdmin.channelId) return


  // PlayerInfo
  if (commandName == "p" && config.Discord.notifications.toAdmin.playerInfo.enabled) {
    const gamertag = interaction.options.getString("gamertag")
    return await discordCommands.admin.p(bds,interaction,gamertag)
  }
  // DeathInfo
  if (commandName == "d" && config.Discord.notifications.toAdmin.deathInfo.enabled) {
    const gamertag = interaction.options.getString("gamertag")
    await discordCommands.admin.d(gamertag,interaction,channel,logm)
  }
  // Backup系
  if (commandName === "backup") {
    const sub = interaction.options.getSubcommand();
    if (sub === "backup") {
      const isfull = interaction.options.getBoolean("isfull")? true : false
      await interaction.deferReply({content:`${isfull ? "フル":"差分"}バックアップ中...`})
      discordCommands.admin.backup.backup(isfull,backup,interaction,bds,onlinePlayer)
    }else if (sub == "restore") {
      const target = interaction.options.getString("target")
      await interaction.deferReply({content:`復元中...`})
      discordCommands.admin.backup.restore(backup,target,interaction,bds)
    }else if (sub == "list") {
      await interaction.deferReply({content:`取得中...`})
      await discordCommands.admin.backup.list(backup,interaction)
    }
  }
  // Ban系
  if (commandName === "ban") {

    const sub = interaction.options.getSubcommand();
    
    if (sub === "list") return await discordCommands.admin.ban.list(bm,interaction)
    const gamertag = interaction.options.getString("gamertag")
    
    if (sub === "ban") {
      const reason = interaction.options.getString("reason")
      const expired = interaction.options.getNumber("expired")
      let expiredtime = Date.now()
      if (expired) expiredtime+=expired*60*60*1000
      return await discordCommands.admin.ban.ban(gamertag,reason,bm,onlinePlayer,bds,interaction,{author:interaction.user.username,isdiscord:true},expired ? expiredtime : null)
    }

    switch(sub) {
      case "isbanned": return await discordCommands.admin.ban.isbanned(bm,gamertag,interaction)
      case "pardon": return await discordCommands.admin.ban.pardon(gamertag,bm,interaction)
    }
  }
  // Block系
  if (commandName === "block") {

    if (!config.blockLog.enabled) {
      return await interaction.reply({content:"ブロックログの収集が有効になっていません"})
    }

    const type = interaction.options.getString("type")
    const player = interaction.options.getString("player")
    const minutes = interaction.options.getInteger("minutes")
    const block = interaction.options.getString("block")
    const dontskiptnt = interaction.options.getBoolean("dontskiptnt")

    return await discordCommands.admin.block(interaction,type,player,block,minutes,logm,dontskiptnt)
  }
  // debug
  if (commandName == "debug") {
    const option = interaction.options.getString("option")
    // Info(デフォルト)
    if (!option || option === "Info") return await discordCommands.admin.debug.default(interaction,logm);
    if (option === "WalCheckPoint") return await discordCommands.admin.debug.walcheckpoint(logm,interaction);
    if (option === "Status") return await discordCommands.admin.debug.status(interaction,bds.isProcessAlive().alive,BSMVer,bds.BDSver,latestbackup.time,latestbackup.isfull)
    if (option === "forceRestart") return await discordCommands.admin.debug.forceRestart(interaction);
  }
  // Update系コマンド
  if (commandName === "update") {
    const option = interaction.options.getString("option")
    switch (option) {
      case "startupdate": {
        if (!config.update.Minecraft.enabled) return interaction.reply({content:"更新処理は無効になっています"}) 
        await interaction.deferReply()
        const latestVersionList = await fetchBDS.getLatestVersion()
        const latestVersion = latestVersionList[fetchBDS.getRunningOS()][`${config.update.Minecraft.isPreview?"Preview":"Release"}`].version
        const embed = new discord.EmbedBuilder()
        embed.setTimestamp(new Date())

        const button = new discord.ButtonBuilder()
          .setCustomId(`bdsUpdate_${Date.now() + 1000*60*5}_${interaction.user.id}`)
          .setLabel("アップデート")
          .setStyle(discord.ButtonStyle.Primary);
        
          if (bds.BDSver !== latestVersion) {
          embed.setTitle("更新しますか？")
          embed.setDescription(`動作中:**${bds.BDSver}**\n更新可:**${latestVersion}**`)
          const row = new discord.ActionRowBuilder()
              .addComponents(button);
          await interaction.editReply({embeds:[embed],components:[row]})
        } else {
          embed.setTitle("アップデートがありません")
          await interaction.editReply({embeds:[embed]})
        }
        break;
      }
      case "checkupdate": {
        await interaction.deferReply()
        const latestVersionList = await fetchBDS.getLatestVersion()
        const latestVersion = latestVersionList[fetchBDS.getRunningOS()][`${config.update.Minecraft.isPreview?"Preview":"Release"}`].version
        const embed = new discord.EmbedBuilder()
        embed.setTimestamp(new Date())
        if (bds.BDSver !== latestVersion) {
          embed.setTitle("アップデートがあります")
          embed.setDescription(`動作中:**${bds.BDSver}**\n更新可:**${latestVersion}**`)
        } else {
          embed.setTitle("アップデートがありません")
        }
        await interaction.editReply({embeds:[embed]})
        break;
      }
    }
  }
})




// Backup



const latestbackup = {isfull:false,time:0}
backup.on("start",(isfull)=>{
  latestbackup.isfull = isfull
  latestbackup.time = Date.now()
  console.log(`Starting ${isfull ? "Full" : "Diff"} Backup...`)
  logm.Server(`${isfull ? "Full" : "Diff"} Backup Start`)
})

backup.on("stop",()=>{
    const log = `BackupSuccessful(${latestbackup.isfull ? "FULL" : "diff"})(${((Date.now() - latestbackup.time)/1000).toFixed(2)} Seconds)`;
    if (config.console.backupLogToConsole) console.log(chalk.bgBlue(log));
    logm.Server(log)
})

// Restore

backup.on("restoreStart",(date)=>{
  const datetext = `${date.getFullYear()}/${date.getMonth()+1}/${date.getDate()} - ${date.getHours()}:${date.getMinutes()}:${date.getSeconds()}`
  logm.Server(`Restore Start(Target:${datetext})`)
})

backup.on("restoreEnd",()=>{
  logm.Server(`Restore End`)
})

// 一度エクスポート済みのバックアップを削除
await backup.exportedBackupRemove()


// 自動0時フルバックアップ

function scheduleNextMidnightFullBackup() {
  if (!config.backup.enabled) return
  function nextTime() {
    const next = new Date()
    next.setHours(0,0,0,0)
    next.setDate(next.getDate() + 1)
    return next - new Date()
  }
  setTimeout(async() => {
    try { 
      if (config.console.backupLogToConsole) console.log(chalk.bgMagenta("Starting daily FULL backup..."));
      const list = await backup.waitForPreparationsComplete(bds)
      await backup.backup(list,true, true,onlinePlayer,bds); // notskip=true, full=true
      // backupの消去
      await backup.removeOld()
      // ブロックログの消去もついでにやっちゃう
      logm.BlockLogRemoveOld()
    } catch(e){
      console.error(chalk.red(`[DAYLY-FULL-BACKUP-ERROR]${e}`))
    } finally {
      scheduleNextMidnightFullBackup()
    }
  }, nextTime());
}

scheduleNextMidnightFullBackup();






// addon

async function addon_copy() {
try {
    const addon_path = path.join(root,"default_server_addon")
    const dev_addon = path.join("bds","development_behavior_packs","default_server_addon")
    await fs.ensureDir(dev_addon)
    await fs.copy(addon_path,dev_addon)
    const manifest = JSON.parse(await fs.readFile(path.join(addon_path,"manifest.json")))
    const addon_uuid = manifest.header.uuid
    const worldpath = path.join(BDS_path,"worlds",worldname)
    await fs.ensureDir(worldpath)
    const bp_packlist_path = path.join(worldpath,"world_behavior_packs.json")
    await fs.ensureFile(bp_packlist_path)
    let bp_packlist_rawjson = await fs.readFile(bp_packlist_path)
    if (bp_packlist_rawjson == "") bp_packlist_rawjson = "[]"
    const bp_packlist = JSON.parse(bp_packlist_rawjson)
    let search_flag = false
    let search_index = NaN
    bp_packlist.forEach((element,index) => {
        if (element.pack_id == addon_uuid) {
            search_flag = true
            search_index = index
        }
    });
    if (search_flag) bp_packlist[search_index].version = manifest.header.version
    if (!search_flag) bp_packlist.push({"pack_id":addon_uuid,"version":manifest.header.version})
    await fs.writeFile(path.join(bp_packlist_path),JSON.stringify(bp_packlist,null,2))
    if (config.console.bsmSystemLogToConsole) console.log(chalk.bgBlue("defaultAdd-on copy success"))
    logm.Server(`defaultAdd-on copy success`)
    
    WSbroadcast({"type":"server","datatype":"str","data":"defaultAdd-on copy success"})

}catch(e) {
  console.error(chalk.red(e.message))
}
};




// 起動する前にワールドチェック

const BetaApiEnable = {
  restart: false,
  enabled: false,
  run: async()=>{
    if (BetaApiEnable.enabled) return
    console.log(chalk.green("[EnableBetaAPI] - BetaApiがオンか確認中..."))
    const leveldat = path.join(BDS_path,"worlds",worldname,"level.dat")
    
    // ワールド生成前の場合、再起後に確認するように設定
    if (!await fs.exists(leveldat)) {
      console.log(chalk.green("[EnableBetaAPI] - ワールド生成前のため自動再起動と再実行を予定しました..."))
      BetaApiEnable.restart = true
      return
    }
    const originBuf = await fs.readFile(leveldat)

    // 確認
    const res = await betaApi.checkBetaApi(originBuf)
    if (res.isBetaApiEnabled) {
      BetaApiEnable.enabled = true
      BetaApiEnable.restart = false
      console.log(chalk.green("[EnableBetaAPI] - BetaAPIはオンになっています")) 
    } else {
      console.log(chalk.green("[EnableBetaAPI] - BetaAPIはオフになっています")) 
      const enableBuf = await betaApi.enableBetaApi(originBuf)
      console.log(chalk.green("[EnableBetaAPI] - BetaAPIを自動でオンします")) 
      await fs.cp(leveldat,path.join(path.dirname(leveldat),"level.dat.old"))
      await fs.rm(leveldat)
      await fs.writeFile(leveldat,enableBuf)
      BetaApiEnable.restart = false
    }
  }
}




// スタート

await BetaApiEnable.run()
// Addon Sync
await addon_copy()
bds.restart()

// Backup
const startIntervalBackup = ()=>{
  if (config.backup.enabled) {
    setInterval(async() => {
      const list = await backup.waitForPreparationsComplete(bds)
      await backup.backup(list,false,false,onlinePlayer,bds);
    }, 1000 * 60 * config.backup.interval);
  }
  bds.off("started",startIntervalBackup)
}
bds.on("started",startIntervalBackup)





// アドオンにPWを伝える

bds.on("started",()=>{
  if (BetaApiEnable.restart) {
    bds.exit()
    bds.restart()
    return
  }
  if (discordstarted) sendStartEmbed()
  if (config.Discord.enabled) client.login(config.Discord.TOKEN);
  bds.sendCommand(`send "${JSON.stringify({type:"syncConf","data":{pass:BDSsendPass,port:config.webUi.port}}).replaceAll("\"","'").replaceAll("\\","\\\\'")}"`,true)
  // 初回バックアップ
  backup.waitForPreparationsComplete(bds).then((list)=>{
    backup.backup(list,false,true,onlinePlayer,bds)
  })
})
// BDS Spawn
bds.on("spawn",(json)=>{
  logm.PlayerJoin(json.name)
  WSbroadcast({"type":"PlayerJoin","data":json.name})
  onlinePlayer.join({...json,joined:Date.now()})
  LLtoDis(json.name,"join")
  if (bm.isbanned(json.name,true)) {
    const baninfo = bm.getinfo(json.name)
    const BanStart = new Date(baninfo.time)
    const BanStartText = formatDate(BanStart)
    const BanEnd = baninfo.expiredtime ? new Date(baninfo.expiredtime) : null
    const BanEndText = BanEnd ? msToYMDHMS(BanStart,BanEnd) : "無期限"
    const NowtoBanEndText = BanEnd ? msToYMDHMS(new Date(),BanEnd) : "無期限" 

    setTimeout(()=>{
      bds.sendCommand(`kick "${json.name}" "あなたは「§l${baninfo.reason}§r」により§l${BanStartText}§rから§l${BanEndText}§rの間BANされています。解除まで:§l${NowtoBanEndText}§r"`,true) 
    },1000*4)
    if (config.Discord.notifications.toAdmin.ban.enabled && channels.admin) channels.admin.send({content:`BAN者[${json.name}]を自動キックしました`})
  }
  if (config.console.joinPlayerLogToConsole) console.log(chalk.bgBlue(`PlayerJoin:${json.name}`))
})

// BDS Leave
bds.on("leave",async(json)=>{
  WSbroadcast({"type":"PlayerLeave","data":json.name})

  onlinePlayer.leave(json.name)
  LLtoDis(json.name,"logout")
  if (!bm.isbanned(json.name) && config.backup.leavePlayerBackup) {
    const list = await backup.waitForPreparationsComplete(bds)
    backup.backup(list,false,false,onlinePlayer,bds,"playerleave")
  }
  if (config.console.leavePlayerLogToConsole) console.log(chalk.bgBlue(`PlayerLeave:${json.name}`))
})

// SKIPLIST

const LineSkipList = [
  /^\[.* INFO\] Saving\.\.\./,
  /^\[.* INFO\] Changes to the world are resumed\./,
  /^\[.* INFO\] Running AutoCompaction\.\.\./
]

// BDS line
bds.on('line', (line) => {
// [BSM-ADDON-ALEART]
  if(/^\[.* INFO\] \[Scripting\] \[BSM-ADDON-ALEART\].*/.test(line)) return {skip:true}
  
  if (/^\[.* INFO\] \[Scripting\] \{"type":".*","cmd":".*","source":".*","data":".*","isEntity":.*\}/.test(line)) {
    const json = JSON.parse(line.match(/\{"type":".*","cmd":".*","source":".*","data":".*","isEntity":.*\}/)[0])


    if (json.type == "servercommand" && json.cmd == "reloadaddon") {
      const {source,isEntity} = json;
      (async()=>{
        await addon_copy()
        bds.sendCommand("reload")
        if (!isEntity) return {skip:true}
        bds.sendCommand(`tellraw ${source} {"rawtext":[{"text":"§cDefaultAddonCopy & AddonReload Success"}]}`)
      })()
    }

    if (json.type == "servercommand" && json.cmd == "backuplist") {
      const {source,isEntity} = json;
      (async()=>{
        const json = await backup.getlist(source)
        if (!isEntity) return {skip:true}
        bds.sendCommand(`send "${JSON.stringify(json).replaceAll("\"","'").replaceAll("\\","\\\\'")}"`,true)
      })()
    }

    if (json.type == "Logger" && json.cmd == "playerLeave") {
      const {source} = json;
      const dim = json.data
      const playername = source.replace(/\(.* .* .*\)/,"")
      const [x, y, z] = source.replace(playername,"").replace("(","").replace(")","").split(" ").map(Number)
      logm.PlayerLeave(playername,{x,y,z},dim)
      return {skip:true}
    }

    if (json.type == "Request" && json.cmd == "SyncConfRequest") {
      bds.sendCommand(`send "${JSON.stringify({type:"syncConf","data":{pass:BDSsendPass,port:config.webUi.port}}).replaceAll("\"","'").replaceAll("\\","\\\\'")}"`,true)
      return {skip:true}
    }
  }

  if (LineSkipList.some(v=>v.test(line))) return {skip:true}
});

let stop = false
// Ctrl+C

process.on('SIGINT', async() => {
  if (!bds.started) process.exit(0)
  console.log(chalk.green("stopping BDS..."))
  if (backup && backup.isbackuping) {
    console.log(chalk.green("Wait for backup ended..."))
    await backup.waitForBackupEnd()
  }
  stop = true
  bds.exit()
});

process.on('SIGTERM', async() => {
  if (!bds.started) process.exit(0)
  console.log(chalk.green("stopping BDS..."))
  if (backup && backup.isbackuping) {
    console.log(chalk.green("Wait for backup ended..."))
    await backup.waitForBackupEnd()
  }
  stop = true
  bds.exit()
});

// Exit
process.on("exit",()=>{
  stop = true
  bds.exit()
})

// エラーハンドリングしてない例外処理

function OnError(err) {
  console.error(chalk.red('UNHANDLED REJECTION:'), err);
  logm.Server(`ERROR - ${err.name} | ${err.message}`);
  (async()=>{
    try {
      if (config.Discord.enabled && channels.admin &&config.Discord.notifications.serverStatus.enabled&&client.isReady()) {
        const serverErrEmbed = new discord.EmbedBuilder()
        .setTitle(`サーバーで例外エラーが発生しました${err.name}(${err.message})`)
        .setDescription(`[${servername}]${worldname}`)
        .setColor(0xf54242)
        .setTimestamp(new Date())
        await channels.admin.send({embeds:[serverErrEmbed]})
      }
    }catch(e) {
        console.error(chalk.red("例外通知失敗:", e.message));
    }
  })();

 fs.ensureDirSync(path.join(root,"error"))
  const content = err.stack || JSON.stringify(err, null, 2)
 fs.writeFileSync(path.join(root,"error",`${Date.now()}-ERROR.err`),content)
}

process.on('unhandledRejection', err => {
  OnError(err)
});
process.on('uncaughtException',err => {
  OnError(err)
})


// BDS Close

bds.on('close', async(code,iserr,sig) => {
  console.log(chalk.green(`BDS終了(${code})`));

  if (!stop && !BetaApiEnable.enabled && BetaApiEnable.restart && !iserr) {
    BetaApiEnable.run().then(()=>bds.restart())
  }

  if (config.Discord.enabled && config.Discord.notifications.toAdmin.enabled && client.isReady()) {
    if (code !== 0) await channels.admin.send({"content":`BDSが終了コード:\`${code}\`で異常終了しました。`});
    if (sig) await channels.admin.send({"content":`BDSがシグナル:\`${sig}\`で終了しました。`});
  }


  if (config.Discord.enabled && channels.serverStatus &&config.Discord.notifications.serverStatus.enabled&&client.isReady()) {
    const serverStopEmbed = new discord.EmbedBuilder()
    .setTitle("サーバーが停止しました。")
    .setDescription(`[${servername}]${worldname}`)
    .setColor(0xf54242)
    .setTimestamp(new Date())
    await channels.serverStatus.send({embeds:[serverStopEmbed]})
    
    if (stop)  await client.destroy();
  }
  onlinePlayer.fullSync([])
  if (stop || iserr) process.exit(0);
});