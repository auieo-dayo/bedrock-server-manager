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
import crypto from "node:crypto";


import wslimit from "./src/wslatelimit.js"
import wstoken from "./src/wstoken.js";
const wst = new wstoken(60000)
import config from "./src/config.js";
import playerstore from "./src/playerList.js"
import BanManager from "./src/ban.js"
import { setCommands } from "./src/setGuildCommands.js"
import {formatDate,msToYMDHMS} from "./src/formatDate.js"
import BDS from "./src/BDS.js"
import Backup from "./src/backup.js"
import * as Logger from "./src/logger.js"
import betaApi from "./src/enableBetaApi.js"
import jobmanager from "./src/jobManagaer.js";
import fetchbds from "./src/fetchBDS.js";
import serverUdpPorts from "./src/sup-parse.js"
import BsmAPI from "./src/apis.js"
import { UserManager } from "./src/web/UserManager.js";
import { SessionManager } from "./src/web/SessionManager.js";
import { PermissionManager } from "./src/web/permissionManager.js";


/**@import {BackupContent} "./src/backup.js" */
/**@import {UserContent} "./src/web/UserManager.js" */
/**@import { JobContent, ParsedJobContent } "./src/jobManagaer.js" */

/**@typedef {Omit<UserContent, 'passwordhash'> & { passwordhash: undefined,sessionhash:string,token:string }} ERequestUserContent */


// project-root

const root = import.meta.dirname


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


const dbpath = path.join(root,"datas","app.db")
await fs.ensureDir(path.dirname(dbpath))
const logm = new Logger.Logger(dbpath,config)

const permissionManager = new PermissionManager()
const sessionManager = new SessionManager(logm)
const userManager = new UserManager(logm,permissionManager)

// DUMMY
const DUMMY_HASH = await userManager.hashPassword(crypto.randomBytes(16).toString("hex"));


// JobManager
const JobManager = new jobmanager(logm)


// BackupManager
const backup_path = path.join(root,"backup",servername,worldname)
const backup = new Backup(root,BDS_path,backup_path,worldname,JobManager,config,logm)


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


// BackupV1からV2への互換移行作業
if (await backup.existV1Backups()) {
  console.log(chalk.green("Backup(V1)が検出されたためV2に互換移行します。"))
}
await backup.v1BackupToV2()

// オーナーがいない場合
const notAssignedOwner = {flag:false,code:null}
if (userManager.isNotAssignedOwner()) {
  notAssignedOwner.flag = true
  notAssignedOwner.code = crypto.randomBytes(16).toString("base64url");
  console.log(chalk.bgRedBright(`オーナーアカウントが存在しません。\nセットアップコード:${notAssignedOwner.code}`))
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
import cookieParser from "cookie-parser";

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
// cookie
app.use(cookieParser())

// BDS Send Basic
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
        res.status(200).type("json").send({"status":true})

        const onEndBackup = (id,isfailed)=>{
          if (id !== jobID) return;
          JobManager.off("endJob",onEndBackup)
          if (isEntity && source) bds.sendCommand(`tellraw ${source} {"rawtext":[{"text":"§c${isfull?"Full":"Diff"} Backup ${isfailed?"Failed":"Success"}"}]}`)
        }
        JobManager.on("endJob",onEndBackup)
        const {jobID} = BSMAPI.backup.backup(isfull?true:false,false,"MinecraftCommand",{source:"Minecraft",name:isEntity?source:"unknown"},["FromMC"])

        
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
        WSbroadcast({type:"blockLog",action,data:{...body,action:undefined}})
        res.status(200).type("json").send({"status":true})
        break;
      }
      case "tickInfo": {
        const { tps, mspt } = body
        bds.setTickInfo(mspt,tps)
        WSbroadcast({type:"tickInfo",tps,mspt})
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
    wss.emit("connection", ws, req, res.user);
  });
});

const wsClients = new Map()
wss.on('connection', (ws,__req,__user) => {
  /**@type {ERequestUserContent} */
  const user = __user
  wsClients.set(ws,user)

  ws.on('message', (message) => {
    try {
      const msg = JSON.parse(message)
      if (msg.type == "cmd" && permissionManager.can(user,"SEND_COMMAND").isAllowed) {
        bds.sendCommand(`${String(msg.data)}`)
      }
    } catch(e) {
      console.error(chalk.red(e.message))
    }
  });
});
const wsTypeToPerm = {
  blockLog: "VIEW_BLOCKEVENTS",
  tickInfo: "VIEW_SERVER_INFO",
  liveInfo: "VIEW_SERVER_INFO",
  endJob: "VIEW_JOBS",
  middleJob: "VIEW_JOBS",
  death: "VIEW_CONSOLE",
  chat: "VIEW_CONSOLE",
  server: "VIEW_CONSOLE",
  PlayerJoin: "VIEW_CONSOLE",
  PlayerLeave: "VIEW_CONSOLE",
  BDS: "VIEW_CONSOLE",
  cmd: "VIEW_CONSOLE"
}
function WSbroadcast(json) {
  const sendJSON = JSON.stringify(json)
  for (const wsC of wsClients.entries()) {
    /**@type {WebSocket} */
    const ws = wsC[0]
    /**@type {ERequestUserContent} */
    const user = wsC[1]
    if (ws.readyState === WebSocket.OPEN) {
      const perm = wsTypeToPerm[json.type]
      if (permissionManager.can(user,perm).isAllowed) ws.send(sendJSON);
    } else if (ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
      wsClients.delete(ws)
    }
  }
}



// 一瞬BDS
/**
 * @type {BDS}
 */
let bds = new BDS(BDS_path,BDS_file,logm,WSbroadcast,false); 
backup.BDSManager = bds

// またWebServer

// lateLimit
const limit = rateLimit({
  windowMs: 60 * 1000, // 1分
  max: 200, // 最大200リクエスト
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/',limit)

// 静的ファイル
app.use(express.static(path.join(root,"www")))


// ログイン系
// オーナーがいないときの設定用API
app.post("/api/startup", async (req, res, next) => {
  if (!notAssignedOwner.flag) return res.sendStatus(403);

  const code = String(req.body?.code ?? "");
  const expected = Buffer.from(notAssignedOwner.code ?? "");
  const given = Buffer.from(code);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
    return res.sendStatus(401);
  }

  notAssignedOwner.flag = false; 

  try {
    const { username, password } = req.body;
    await userManager.addUser("owner", username, password, []);
    notAssignedOwner.code = null;
    return res.sendStatus(201);
  } catch (e) {
    notAssignedOwner.flag = true;
    if (e.code === "SQLITE_CONSTRAINT_UNIQUE") {
      res.status(409).send({ message: "指定されたユーザーネームは既に使用されています。" });
    }

    if (e.message === "addUser Validation Error") {
      res.status(400).send({ message: "ユーザーネームまたはパスワードが条件を満たしていません。" });
    } else next(e);
  }
});

app.post("/api/login",async(req,res,next)=>{
  try {
    const { username , password } = req.body;
    
    const userInfo = userManager.fetchUserFromUsername(username)

    const ok = await userManager.verifyPassword(password,userInfo?.passwordhash??DUMMY_HASH)
    if (!userInfo || !ok) {
      return res.status(401).send({message:"ユーザー名またはパスワードが間違っている可能性があります。"})
    }
    const userAgent = req.headers["user-agent"] || ""
    const ipAddress = req.ip || ""
    const { token } = sessionManager.create(userInfo.id,userAgent,ipAddress)

    res.cookie("session",token,{
      maxAge: sessionManager.expiresTime,
      httpOnly: true,
      sameSite: "lax",
    })
    userManager.logManager.db.prepare("UPDATE users SET lastloggedinat = ? WHERE id = ?;").run(Date.now(),userInfo.id)
    res.sendStatus(204)
  }catch(e) {
    next(e)
  }
})


// 認証ミドルウェア
app.use("/",(req,res,next)=>{
  try {
    const PUBLIC_PATHS = ["/api/login", "/api/startup", "/api/bds/send"];
    if (PUBLIC_PATHS.includes(req.path)) return next();
    
    /**@type {string} */
    const token = req.cookies["session"];
    const tokenInfo = sessionManager.verify(token)
    if (!tokenInfo.isValid) return res.status(401).send({ message: "ログインが必要です" });

    const userInfo = userManager.fetchUserFromUserID(tokenInfo.user_id)
    if (!userInfo) return res.status(401).send({ message: "ログインが必要です" });
    /**@type {ERequestUserContent} */
    const result = {...userInfo,passwordhash:undefined,sessionhash:tokenInfo.sessionhash,token:tokenInfo.token}
    req.user = result
    next()
  }catch(e) {
    next(e)
  }
})


// logout
app.post("/api/logout",(req,res,next)=>{
  try {
    /**@type {ERequestUserContent} */
    const user = req.user
    if (!user) return res.sendStatus(204);
    sessionManager.destroy(user.token)
    res.clearCookie("session");
    return res.sendStatus(204)
  }catch(e){
    next(e)
  }
})

// パスワード変更
app.patch("/api/changepassword",async(req,res,next)=>{
  try {
    /**@type {ERequestUserContent} */
    const user = req.user
    if (!user) return res.sendStatus(204);
    const result = await userManager.changePassUser(user.id,req.body.password,req.body.newpassword)
    if (!result.success) return res.status(401).send({message:result.reason});
    sessionManager.destroyAll(user.id)
    res.sendStatus(204)
  }catch(e) {
    if (e.message === "changePassUser Validation Error") {
      res.status(400).send("Validation Error")
    } else next(e);
  }
})

// ユーザーネーム変更
app.patch("/api/changeusername",async(req,res,next)=>{
  try {
    /**@type {ERequestUserContent} */
    const user = req.user
    if (!user) return res.sendStatus(204);
    const result = await userManager.changeUserName(user.id,req.body.username)
    if (!result.success) return res.status(401).send({message:result.reason});
    res.sendStatus(204)
  }catch(e) {
    if (e.message === "changeUserName Validation Error") {
      res.status(400).send("Validation Error")
    } else next(e);
  }
})

// ここから普通にダッシュボードとかのAPI

const BSMAPI = new BsmAPI(logm,onlinePlayer,JobManager,bds,bm,backup,BSMVer,config,fetchBDS,{syncEnv,setModuleConfig,addon_copy}) 

async function sendCPUUsage() {
  if ([...wss.clients.values()].filter((ws)=>ws.readyState === WebSocket.OPEN).length !== 0) {
    const info = await BSMAPI.getInfo()
    WSbroadcast({type:"liveInfo",cpuPercent:info.cpu.percent,memory:{percent:info.memory.percent,free:info.memory.free.toFixed(2),total:info.memory.total.toFixed(2)}})
  };
  setTimeout(sendCPUUsage,1000*3)
}

await sendCPUUsage()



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
    if (!permissionManager.canAny(req.user,["VIEW_BLOCKEVENTS","VIEW_SERVER_INFO","VIEW_JOBS","VIEW_CONSOLE"])) return res.status(403).send({message:"この操作を行う権限がどれもありません。",required:["VIEW_BLOCKEVENTS","VIEW_SERVER_INFO","VIEW_JOBS","VIEW_CONSOLE"]});
    const token = wst.gettoken(req.user)
    return res.type("json").send(JSON.stringify({token},null,2)) 
  }catch(err) {
    next(err)
  }
})

const apisRouter = express.Router();

// 自分の情報
apisRouter.get("/my",(req,res,next)=>{
  try {
    /**@type {ERequestUserContent} */
    const user = req.user
    const perm = permissionManager.toFlagNames(user.permissions)
    res.send({...user,token:undefined,passwordhash:undefined,sessionhash:undefined,permissions:perm})
  }catch(e) {next(e)}
})

// ログインデバイス
apisRouter.get("/loggedindevices",(req,res,next)=>{
  try {
    /**@type {ERequestUserContent} */
    const user = req.user;

    const result = userManager.loggedinDeveices(user.id);
    if (!result.success) return res.status(400).send(result);

    res.send({...result,sessions:result.sessions.map((v)=>({createat:v.createat,expiresat:v.expiresat,useragent:v.useragent,ipaddress:v.ipaddress}))})

  }catch(e){next(e)}
})

// ログ
// ?only=BDS|chat|server|death|cmd|PlayerJoin|PlayerLeave
// ?ignore=BDS&ignore=chat
// ?order=ASC|DSEC
// ?findtype=reason|id&findvalue=hogehoge
// ?page=1
/**@typedef {{id:number,time:number,type:number,player:string|null,message:string|null,metadata:string|null}} EventsContent */
apisRouter.get('/logs',permissionManager.require("VIEW_LOGS"),(req,res,next)=>{
  try {
    const per = 300
    let page = Number(req.query.page)
    if (page < 1 || Number.isNaN(page)) page = 1;
    const offset = (page-1) * per;

    const conditions = []
    const params = []
    
    // Only
    if(req.query.only && typeof req.query.only === "string") {
      const typeId = Logger.Types.events[req.query.only]
      if (Object.keys(Logger.Types.events).includes(req.query.only)) {
        conditions.push("type = ?")
        params.push(typeId)
      }
    }

    // ignore
    let ignore = req.query.ignore
    const isIgnoreAllowed = (v)=>Object.keys(Logger.Types.events).includes(v)
    if (ignore) {
      // 一個だけなら
      if (typeof ignore === "string" && isIgnoreAllowed(ignore)) {
        conditions.push(`type != ?`)
        params.push(Logger.Types.events[ignore])
      }
      // 複数あるなら
      if (Array.isArray(ignore)) {
        for (const ign of ignore) {
          if (typeof ign !== "string" || !isIgnoreAllowed(ign)) continue;
          conditions.push(`type != ?`)
          params.push(Logger.Types.events[ignore])
        }
      } 
    }

    // order
    let orderType = "DESC"
    if (["DESC","ASC"].includes(req.query.order)) {
      orderType = req.query.order
    }

    // find
    if (["player","id","message"].includes(req.query.findtype) && typeof req.query.findvalue === "string") {
      conditions.push(`${req.query.findtype} LIKE ?`)
      params.push(`%${req.query.findvalue}%`)
    }
    /**@type {EventsContent[]} */
    const result = logm.db.prepare(`SELECT * FROM events ${conditions.length!==0?"WHERE ":""}${conditions.join(" AND ")} ORDER BY time ${orderType} LIMIT ${per} OFFSET ${offset};`).all(...params)
    const {count} = logm.db.prepare(`SELECT COUNT(*) AS count FROM events ${conditions.length!==0?"WHERE ":""}${conditions.join(" AND ")};`).get(...params)

    res.type("application/json").send({success:true,page,total:count,maxPage:Math.ceil(count/per),data:result})
  }catch(e) {
    res.type("application/json").send({success:false});
    next(e);
  }
})

// オンラインリスト
apisRouter.get('/onlinelist',permissionManager.require("VIEW_PLAYERS"),(req,res,next)=>{
  try {
    const onlineList = BSMAPI.getOnlineList()
    res.type("application/json").send(onlineList)
  } catch(e) {
    next(e);
  }
})

// プレイヤー詳細情報取得
apisRouter.get('/player/:playername/info',permissionManager.require("VIEW_PLAYERS"),async(req,res,next)=>{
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
apisRouter.get('/player/:playername/deaths',permissionManager.require("VIEW_PLAYERS"),(req,res,next)=>{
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
apisRouter.get('/player/:playername/lastlogout',permissionManager.require("VIEW_PLAYERS"),(req,res,next)=>{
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
apisRouter.get('/player/:playername/isbanned',permissionManager.require("VIEW_PLAYERS"),(req,res,next)=>{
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
banRouter.post('/ban',permissionManager.require("BAN_PLAYER"),(req,res,next)=>{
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
banRouter.get('/list',permissionManager.require("VIEW_BANS"),(req,res,next)=>{
  try {
    const list = BSMAPI.ban.list()
    res.type("application/json").send(list)
  }catch(e) {
    next(e)
  }
})

// Pardon
banRouter.post('/pardon',permissionManager.require("PARDON_PLAYER"),(req,res,next)=>{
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
backupRouter.post('/',permissionManager.require("CREATE_BACKUP"),(req,res,next)=>{
  try {
    let isFull = req.body.fullbackup
    /**@type {ERequestUserContent} */
    const user = req.user
    let reason = req.body.reason || "FromWebAPI";
    if (typeof isFull !== "boolean") isFull = false;
    const {jobID} = BSMAPI.backup.backup(isFull,false,reason,{source:"WebAPI",name:`${user.id}`},["FromWeb"])
    res.type("application/json").status(202).send({jobID})
  }catch(e) {
    next(e)
  }
})

// Restore
backupRouter.post('/restore',permissionManager.require("RESTORE_BACKUP"),(req,res,next)=>{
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

// List
// ?only=full|locked|deleted
// ?ignore=full&ignore=locked&ignore=deleted&ignore=protected
// ?order=ASC|DSEC
// ?sort=time|daleteat
// ?findtype=reason|id&findvalue=hogehoge
// ?page=1
backupRouter.get('/list',permissionManager.require("VIEW_BACKUPS"),async(req,res,next)=>{
  try {
    const per = 300
    let page = Number(req.query.page)
    if (page < 1 || Number.isNaN(page)) page = 1;
    const offset = (page-1) * per;

    const conditions = []
    const params = []
    // Only
    let onlyDeleted = false
    if(req.query.only && typeof req.query.only === "string") {
      switch(req.query.only) {
        case "full": {
          conditions.push("isfull=1")
          break;
        }
        case "locked": {
          conditions.push("islocked=1")
          break;
        }
        case "protected": {
          conditions.push("isprotected=1")
          break;
        }
        case "deleted": {
          conditions.push("isdeleted=1")
          onlyDeleted = true
          break;
        }
      }
    }
    
    // ignore
    let ignore = req.query.ignore
    const isIgnoreAllowed = (v)=>["full","locked","deleted"].includes(v);
    const ignoreIdToDBId = (v)=>({full:"isfull",locked:"islocked",deleted:"isdeleted"}[v])
    if (ignore) {
      // 一個だけなら
      if (typeof ignore === "string" && isIgnoreAllowed(ignore)) {
        conditions.push(`${ignoreIdToDBId(ignore)}!=1`)
      }
      // 複数あるなら
      if (Array.isArray(ignore)) {
        for (const ign of ignore) {
          if (typeof ign !== "string" || !isIgnoreAllowed(ign)) continue;
          conditions.push(`${ignoreIdToDBId(ign)}!=1`)
        }
      } 
    }

    // order
    let orderType = "DESC"
    if (["DESC","ASC"].includes(req.query.order)) {
      orderType = req.query.order
    }

    // sort
    let sortType = "time"
    if (["time","deletedat"].includes(req.query.sort)) {
      if (req.query.sort === "deletedat" && onlyDeleted) {
        sortType = "deletedat"
      };
    }

    // find
    if (["reason","id"].includes(req.query.findtype) && typeof req.query.findvalue === "string") {
      conditions.push(`${req.query.findtype} LIKE ?`)
      params.push(`%${req.query.findvalue}%`)
    }

    
    const SQL = `SELECT * FROM backups ${conditions.length!==0?"WHERE ":""}${conditions.join(" AND ")} ORDER BY ${sortType} ${orderType} LIMIT ${per} OFFSET ${offset};`
    /**@type {BackupContent[]|undefined[]} */
    const result = logm.db.prepare(SQL).all(...params)

    const {count} = logm.db.prepare(`SELECT COUNT(*) AS count FROM backups  ${conditions.length!==0?"WHERE ":""}${conditions.join(" AND ")};`).get(...params)


    res.type("application/json").send({success:true,page,total:count,maxPage:Math.ceil(count/per),data:result})
  }catch(e) {
    res.type("application/json").send({success:false});
    next(e);
  }
})


// Info
backupRouter.get('/:backupid',permissionManager.require("VIEW_BACKUPS"),(req,res,next)=>{
  try {
    const target = req.params.backupid
    const info = BSMAPI.backup.BackupManager.getBackupFromID(target)
    if (!info) {
      return res.sendStatus(404)
    } else {
      return res.type("application/json").status(200).send(info)
    }
  } catch(e) {
    if (e.message === "BackupRestore API Validation Error") {
      res.status(400).send("Validation Error")
    } else next(e);
  }
})

backupRouter.patch('/:backupid',permissionManager.require("LOCK_BACKUP"),async(req,res,next)=>{
  try {
    const target = req.params.backupid
    const info = BSMAPI.backup.BackupManager.getBackupFromID(target)
    if (!info) return res.sendStatus(404);
    if (info.isdeleted === 1) return res.status(400).send("削除済みバックアップは変更できません。");

    if (typeof req.body.lock === "undefined") return res.status(400).send("Validation Error");
    let result;
    if (req.body.lock) {
      result = await backup.lockBackup(target)
    } else {
      result = await backup.unLockBackup(target)
    }
    return res.type("application/json").status(200).send(result)
    
  }catch(e){next(e)}
})


// Export
backupRouter.post('/export',permissionManager.require("EXPORT_BACKUP"),(req,res,next)=>{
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



apisRouter.use("/backup",backupRouter)

// ブロックイベント
// ?only=PlaceBlock|BreakBlock|ExplodeBlock
// ?ignore=PlaceBlock&ignore=BreakBlock&ignore=ExplodeBlock
// ?order=ASC|DSEC
// ?findtype=typeid|id|player|dimension&findvalue=hogehoge
// ?x=0&y=0&z=0
// ?page=1
/**@typedef {{id:number,action:number,player:string,time:number,typeid:string,dimension:string,x:number,y:number,z:number}} BlockEventContent */
apisRouter.get('/blockevents',permissionManager.require("VIEW_BLOCKEVENTS"),(req,res,next)=>{
  try {
    const per = 300
    let page = Number(req.query.page)
    if (page < 1 || Number.isNaN(page)) page = 1;
    const offset = (page-1) * per;

    const conditions = []
    const params = []
    
    // Only
    if(req.query.only && typeof req.query.only === "string") {
      const typeId = Logger.Types.blockevents.actiontype[req.query.only]
      if (Object.keys(Logger.Types.blockevents.actiontype).includes(req.query.only)) {
        conditions.push("actiontype = ?")
        params.push(typeId)
      }
    }

    // ignore
    let ignore = req.query.ignore
    const isIgnoreAllowed = (v)=>Object.keys(Logger.Types.blockevents.actiontype).includes(v)
    const ignoreIdToDBId = (v)=>(Logger.Types.blockevents.actiontype[v])
    if (ignore) {
      // 一個だけなら
      if (typeof ignore === "string" && isIgnoreAllowed(ignore)) {
        conditions.push(`actiontype != ?`)
        params.push(ignoreIdToDBId(ignore))
      }
      // 複数あるなら
      if (Array.isArray(ignore)) {
        for (const ign of ignore) {
          if (typeof ign !== "string" || !isIgnoreAllowed(ign)) continue;
          conditions.push(`actiontype != ?`)
          params.push(ignoreIdToDBId(ign))
        }
      } 
    }

    // order
    let orderType = "DESC"
    if (["DESC","ASC"].includes(req.query.order)) {
      orderType = req.query.order
    }

    // find
    if (["typeid","id","player"].includes(req.query.findtype) && typeof req.query.findvalue === "string") {
      conditions.push(`${req.query.findtype} LIKE ?`)
      params.push(`%${req.query.findvalue}%`)
    }

    if (typeof req.query.dimension === "string") {
      conditions.push("dimension = ?")
      params.push(req.query.dimension)
    } 

    const {x,y,z} = req.query
    // Xの判定と条件追加
    if (/^-?\d+(?:\.\d+)?$/.test(x)) {
      conditions.push("x = ?")
      params.push(x)
    }
    // Yの判定と条件追加
    if (/^-?\d+(?:\.\d+)?$/.test(y)) {
      conditions.push("y = ?")
      params.push(y)
    }
    // Zの判定と条件追加
    if (/^-?\d+(?:\.\d+)?$/.test(z)) {
      conditions.push("z = ?")
      params.push(z)
    }
  
    /**@type {BlockEventContent[]} */
    const result = logm.db.prepare(`SELECT * FROM blockevents ${conditions.length!==0?"WHERE ":""}${conditions.join(" AND ")} ORDER BY time ${orderType} LIMIT ${per} OFFSET ${offset};`).all(...params)
    const {count} = logm.db.prepare(`SELECT COUNT(*) AS count FROM blockevents ${conditions.length!==0?"WHERE ":""}${conditions.join(" AND ")};`).get(...params)
    res.type("application/json").send({success:true,page,total:count,maxPage:Math.ceil(count/per),data:result})
  }catch(e) {
    res.type("application/json").send({success:false});
    next(e);
  }
})

// デバッグ系処理
const debugRouter = express.Router()

// WalCheckPoint
debugRouter.post("/walcheckpoint",permissionManager.require("DB_MAINTENANCE"),(req,res,next)=>{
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

// Restart
debugRouter.post('/server/restart',permissionManager.require("RESTART_SERVER"),(req,res,next)=>{
  try {
    const {jobId} = BSMAPI.BDS.Restart()
    res.type("application/json").status(202).send({jobId})
  }catch(e) {
    next(e)
  }
})



// ServerForceRestat
const forceRestartToken = new Map()
debugRouter.post('/server/forcerestart',permissionManager.require("FORCE_RESTART"),(req,res,next)=>{
  try {
    const token = v4()
    const expired = Date.now()+1000*60*5
    forceRestartToken.set(token,{expired})
    res.type("application/json").send({token,message:"Reply to /api/debug/server/forcerestart/confirm",expired})
  }catch(e) {
    next(e)
  }
})
// ServerRestat Comfim
debugRouter.post('/server/forcerestart/confirm',permissionManager.require("FORCE_RESTART"),(req,res,next)=>{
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
debugRouter.get('/server/checkupdate',permissionManager.require("VIEW_SERVER_INFO"),async(req,res,next)=>{
  try {
    const updateInfo = await BSMAPI.BDS.CheckUpdate()
    res.type("application/json").send(updateInfo)
  }catch(e) {
    next(e)
  }
})

// BDS Update
const BDSUpdateToken = new Map()
debugRouter.post('/server/update',permissionManager.require("UPDATE_SERVER"),(req,res,next)=>{
  try {
    const token = v4()
    const expired = Date.now()+1000*60*5
    BDSUpdateToken.set(token,{expired})
    res.type("application/json").send({token,message:"Reply to /api/debug/server/update/confirm",expired})
  }catch(e) {
    next(e)
  }
})

// BDS Update confirm
debugRouter.post('/server/update/confirm',permissionManager.require("UPDATE_SERVER"),async(req,res,next)=>{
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
debugRouter.get('/info',permissionManager.require("VIEW_SERVER_INFO"),async(req,res,next)=>{
  try {
    const info = await BSMAPI.getInfo()
    const DBsize = await BSMAPI.db.getSize()
    const lastDBUpdate = BSMAPI.db.getLastUpdate()
    const DBRecodeCount = BSMAPI.db.getRecordCount()
    

    const result = {...info,database:{size:DBsize,lastUpdate:lastDBUpdate,recodeCount:DBRecodeCount},latestBackup:latestbackup}
    res.type("application/json").status(200).send(result)
    
  }catch(e) {
    next(e)
  }
})

apisRouter.use("/debug",debugRouter)



// ユーザー操作系
const userRouter = express.Router()
userRouter.use(permissionManager.requireRole("owner"))

// ユーザー作成
userRouter.post("/",async(req,res,next)=>{
  try {
    const password = crypto.randomBytes(16).toString("base64url")
    
    const {permissions} = await userManager.addUser("viewer",req.body.username,password,req.body.permissions)
    return res.status(201).send({username:req.body.username,password,permissions})

  }catch(e) {
    if (e.code === "SQLITE_CONSTRAINT_UNIQUE") {
      res.status(409).send({ message: "指定されたユーザーネームは既に使用されています。" });
    }
    else if (e.message === "addUser Validation Error") {
      res.status(400).send({ message: "Validation Error" });
    } else next(e);
  }
})

// List
userRouter.get("/list",(req,res,next)=>{
  try {
    /**@type {(Omit<UserContent, 'passwordhash'|'permissions'> & { passwordhash: undefined,permissions:string[] })[] | undefined[]} */
    const list = userManager.userList().map((v)=>({...v,passwordhash:undefined,permissions:permissionManager.toFlagNames(v.permissions)}));
    return res.send(list)
  } catch(e) {
    next(e)
  }
})

// UserInfo
userRouter.get("/:id",(req,res,next)=>{
  try {
    const id = req.params.id
    const user = userManager.fetchUserFromUserID(id)
    if (!user) return res.sendStatus(404);
    const perm = permissionManager.toFlagNames(user.permissions)
    /**@type {Omit<UserContent,'passwordhash'> & { passwordhash: undefined,permissions:string[] }} */
    const result = {...user,passwordhash:undefined,permissions:perm}
    return res.send(result)
  } catch(e) {next(e)}
})

// 権限変更 
userRouter.patch("/:id",(req,res,next)=>{
  try {
    const perm = req.body.permissions
    const result = userManager.changePerm(req.params.id,perm)
    if (!result.success) return res.status(400).send(result.reason);
    res.sendStatus(204)
  }catch(e){
    if (e.message === "changePerm Validation Error") {
      res.status(400).send({ message: "Validation Error" });
    } else next(e);
  }
})

// ユーザー削除
userRouter.delete("/:id",(req,res,next)=>{
  try {
    const result = userManager.deleteUser(req.params.id) 
    if (!result.success) return res.status(400).send(result.reason);
    sessionManager.destroyAll(req.params.id)
    res.sendStatus(204)
  }catch(e) {
    next(e)
  }
})



apisRouter.use("/user",userRouter)

app.use("/api",apisRouter)



app.get("/temp/ExportBackup/:file",permissionManager.require("EXPORT_BACKUP"),async(req,res,next)=>{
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
app.get("/api/jobs/list",permissionManager.require("VIEW_JOBS"),(req,res,next)=>{
  try {
    const per = 300
    let page = Number(req.query.page)
    if (page < 1 || Number.isNaN(page)) page = 1;
    const offset = (page-1) * per;

    const conditions = []
    const params = []

    // Only
    if(req.query.only && typeof req.query.only === "string") {
      const typeId = Logger.Types.jobs.state[req.query.only]
      if (Object.keys(Logger.Types.jobs.state).includes(req.query.only)) {
        conditions.push("state = ?")
        params.push(typeId)
      }
    }  
    
    // ignore
    let ignore = req.query.ignore
    const isIgnoreAllowed = (v)=>Object.keys(Logger.Types.jobs.state).includes(v)
    if (ignore) {
      // 一個だけなら
      if (typeof ignore === "string" && isIgnoreAllowed(ignore)) {
        conditions.push(`state != ?`)
        params.push(Logger.Types.jobs.state[ignore])
      }
      // 複数あるなら
      if (Array.isArray(ignore)) {
        for (const ign of ignore) {
          if (typeof ign !== "string" || !isIgnoreAllowed(ign)) continue;
          conditions.push(`state != ?`)
          params.push(Logger.Types.jobs.state[ignore])
        }
      } 
    }

    // order
    let orderType = "DESC"
    if (["DESC","ASC"].includes(req.query.order)) {
      orderType = req.query.order
    }

    // sort
    let sortType = "createat"
    if (["createat","lastupdateat"].includes(req.query.sort)) {
      sortType = req.query.sort
    }

    // find
    if (["id","type"].includes(req.query.findtype) && typeof req.query.findvalue === "string") {
      conditions.push(`${req.query.findtype} LIKE ?`)
      params.push(`%${req.query.findvalue}%`)
    }

    const SQL = `SELECT * FROM jobs ${conditions.length!==0?"WHERE ":""}${conditions.join(" AND ")} ORDER BY ${sortType} ${orderType} LIMIT ${per} OFFSET ${offset};`
    /**@type {JobContent[]} */
    const __result = logm.db.prepare(SQL).all(...params)
    /**@type {ParsedJobContent[]} */
    const result = __result.map((v)=>({...v,result:JSON.parse(v.result)}))

    const {count} = logm.db.prepare(`SELECT COUNT(*) AS count FROM jobs ${conditions.length!==0?"WHERE ":""}${conditions.join(" AND ")};`).get(...params)
    res.type("application/json").send({success:true,page,total:count,maxPage:Math.ceil(count/per),data:result})

  }catch(e){next(e)}
})


app.get("/api/jobs/:jobid",permissionManager.require("VIEW_JOBS"),(req,res,next)=>{
  try {
    const jobid = req.params.jobid
    const job = JobManager.getJob(jobid)
    return res.send({...job,result:JSON.parse(job.result)})
  }catch(e){next(e)}
})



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




// チャットと?pl
client.on(discord.Events.MessageCreate, message => {
  if (message.channelId == config.Discord.notifications.chat.channelId) {
    if (message.author.bot) return;
    // PlayerListなら
    if (message.content == "?playerlist" || message.content == "?pl") {
      const onlinePlayer = BSMAPI.getOnlineList()
      const embed = new discord.EmbedBuilder()
      embed.setTimestamp(new Date())
      embed.setTitle("PlayerList")
      embed.setColor(0xff4778)
      let md = ""
      onlinePlayer.forEach((v)=>{
        const joined = (v.joined/1000).toFixed(0)
        md+=`- **${v.name}**(ログイン日時:<t:${joined}:R>)\n`
      })
      embed.setDescription(`<TPS: **${BSMAPI.BDSManager.tickInfo.tps}** /MSPT: **${BSMAPI.BDSManager.tickInfo.mspt}ms**>\n\n${md||"<プレイヤーがいません>"}`)
      message.reply({embeds:[embed]})
      return
    }
    // チャットを送信
    chatmng.sendtoMC(message.author.displayName,message.content)
    }
});

/**
 * @type {{ data: {value:number, name:string}[], last: number }}
 */
const backupCache = {data:[],last:0}
function getBackupCache() {
  const diff =  Date.now() - backupCache.last
  if (1000*30 <= diff) {
    /**@type {BackupContent[] | null[]} */
    const list = logm.db.prepare("SELECT * FROM backups WHERE worldname = ? AND isdeleted != 1 ORDER BY time DESC LIMIT 250;").all(worldname)
    
    backupCache.data = list.map((v)=>{
      const date = new Date(v.time);
      const dt = `${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")} ${String(date.getHours()).padStart(2,"0")}:${String(date.getMinutes()).padStart(2,"0")}:${String(date.getSeconds()).padStart(2,"0")}`
      const j = {value:v.id,name:`${dt} (${v.isfull ?"フル":"差分"}) - ${v.reason}`}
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
    const res = logm.db.prepare(`SELECT DISTINCT typeid FROM blockevents ORDER BY time DESC LIMIT 60;`).all()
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
  // AutoCompleteの処理
  if (interaction.isAutocomplete()) {
    const focused = interaction.options.getFocused(true);
    const commandName = interaction.commandName
    // BlockEventsのAutoComplete
    if (focused.name == "block" && commandName == "blockevent") {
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
      const cachelist = getBackupCache()
      let blist = cachelist
      if (focused.value) {
        blist = blist.filter((v)=>(v.name.toLowerCase().includes(focused.value) || v.value?.toLowerCase().includes(focused.value)))
      }
      const formattedChoices = blist.slice(0, 25).map((v) => ({
        name: String(v.name || '名称なし').slice(0, 100),
        value: String(v.value).slice(0, 100),
      }));
      return await interaction.respond(formattedChoices)
    }

    // DebugのWalCheckPointのmodeのやつ
    const subcommand = interaction.options.getSubcommand();
    if (commandName === "debug") {
      
      if (focused.name === "mode" && subcommand === "walcheckpoint") {
        return await interaction.respond(BSMAPI.db.WALCheckPointAllowedModes.map((v)=>({name:v,value:v})))
      }

    }
  }

  // ボタンの場合
  if (interaction.isButton()) {
    const buttonid = interaction.customId
    const [key,timeout,userid] = buttonid.split("_")
    // アップデート
    if (key === "bdsUpdate") {
      await interaction.update({components:[]})
      if (Date.now() >= timeout) return await interaction.followUp({content:"タイムアウトしました。もう一度実行してみてください。"});
      if (userid !== interaction.user.id) return await interaction.followUp({content:"本人以外は実行できません。"});
      if (fetchBDS.updating)  return await interaction.followUp({content:"すでにアップデート中です"});

      const onEndUpdate = (id,isfailed,result)=> {
        if (id !== jobID) return;
        JobManager.off("endJob",onEndUpdate)
        JobManager.off("middleJob",onMiddleUpdate)
        if (isfailed) {
          msg.edit({content:`UpdateError: ${result?.message}\n-# JobID:${jobID}`})
        } else {
          msg.edit({content:`Update success\n-# JobID:${jobID}`})
        }
      }
      const onMiddleUpdate = (id,__isfailed,__result,message)=>{
        if (id !== jobID) return;
        msg.edit({content:`${message}\n-# JobID:${jobID}`},)
      }
      JobManager.on("middleJob",onMiddleUpdate)
      JobManager.on("endJob",onEndUpdate)
      const msg = await interaction.followUp({content:"アップデート中です..."})
      const {jobID} = BSMAPI.BDS.update()
    }

    if (key === "forceRestart") {
      await interaction.update({components:[]})
      if (Date.now() >= timeout) return await interaction.followUp({content:"タイムアウトしました。もう一度実行してみてください。"});
      if (userid !== interaction.user.id) return await interaction.followUp({content:"本人以外は実行できません。"});
      BSMAPI.BDS.forceRestart()
      await interaction.followUp({content:"強制再起動を実行しました。"})
    }

  }

  // コマンド以外ならreturn

  if (!interaction.isCommand()) return;
  const { commandName } = interaction;  
  // PlayerListの場合
  if (commandName == "pl" && [config.Discord.notifications.chat.channelId,config.Discord.notifications.toAdmin.channelId].includes(channel.id)) {
    const onlinePlayer = BSMAPI.getOnlineList()
    const embed = new discord.EmbedBuilder()
    embed.setTimestamp(new Date())
    embed.setTitle("PlayerList")
    embed.setColor(0xff4778)
    let md = ""
    onlinePlayer.forEach((v)=>{
      const joined = (v.joined/1000).toFixed(0)
      md+=`- **${v.name}**(ログイン日時:<t:${joined}:R>)\n`
    })
    embed.setDescription(`<TPS: **${BSMAPI.BDSManager.tickInfo.tps}** /MSPT: **${BSMAPI.BDSManager.tickInfo.mspt}ms**>\n\n${md||"<プレイヤーがいません>"}`)
    interaction.reply({embeds:[embed]})
    return
  }

  // 以降はAdminチャンネル用コマンドだからここでチェック
  if (channel.id !== config.Discord.notifications.toAdmin.channelId) return


  // PlayerInfo
  if (commandName == "playerinfo" && config.Discord.notifications.toAdmin.playerInfo.enabled) {
    const gamertag = interaction.options.getString("gamertag")
    const info = await BSMAPI.getPlayerInfo(gamertag)

    const embed = new discord.EmbedBuilder()
    embed.setTimestamp(new Date())
    embed.setTitle(`[${gamertag}]の情報`)    
    
    // プレイヤーがいなかったとき用
    if (info.iserr) {
      const lastlogout = BSMAPI.getLastLogoutInfo(gamertag)
      // 最終ログアウト情報もなかった時のやつ
      if (!lastlogout.success) {
        embed.setDescription("<プレイヤーの情報がありませんでした>")
        embed.setColor(0xf03535)
      } else {
        embed.setDescription(`<プレイヤーが現在ワールドにいないため情報を取得できませんでした>\n**最終ログアウト**:<t:${(lastlogout.logoutTime/1000).toFixed(0)}:S>\n**ログアウト位置**:${Number(lastlogout.location.x).toFixed(0)} ${Number(lastlogout.location.y).toFixed(0)} ${Number(lastlogout.location.z).toFixed(0)}(${lastlogout.dimension})`)
        embed.setColor(0xf08d24)
      }
    } else {
      const player = BSMAPI.getOnlineList().find((v)=>v.name === gamertag)
      
      embed.addFields({name:"座標",value:`${Object.values(info.data.location).map((v)=>v.toFixed(0)).join(" ")}`,inline:true})
      embed.addFields({name:"ディメンション",value:`${info.data.dimension}`,inline:true})

      embed.addFields({name:"ゲームモード",value:`${info.data.gamemode}`,inline:true})
      embed.addFields({name:"HP",value:`${info.data.hp.now}/${info.data.hp.max}`,inline:true})

      embed.addFields({name:"メインハンド",value:`${info.data.mainhand}`,inline:true})
      embed.addFields({name:"ログイン日時",value:`<t:${(player.joined/1000).toFixed(0)}:S>`,inline:true})
      
      embed.setColor(0xf0ed54)
    }

    return await interaction.reply({embeds:[embed]})
  }
  // DeathInfo
  if (commandName == "playerdeath" && config.Discord.notifications.toAdmin.deathInfo.enabled) {
    const gamertag = interaction.options.getString("gamertag")
    let limit = interaction.options.getInteger("limit") || 10;
    if (limit >= 20) limit = 19;
    const deathInfo = BSMAPI.getPlayerDeathInfo(gamertag,limit)
    
    const components = new discord.ContainerBuilder()
    components.setAccentColor(0x8ceb34)
    components.addTextDisplayComponents([new discord.TextDisplayBuilder({content:`# [${gamertag}]の死亡ログ`})])

    for (const dI of deathInfo) {
      components.addTextDisplayComponents([
        new discord.TextDisplayBuilder({content:`## <t:${(dI.time/1000).toFixed(0)}:S>\n- **死亡理由**:${dI.metadata.reason}\n- **座標**:${Object.values(dI.metadata.location).map((v)=>v.toFixed(0)).join(" ")} ${dI.metadata.dimension})`}),
      ])
      components.addSeparatorComponents(new discord.SeparatorBuilder({spacing:discord.SeparatorSpacingSize.Large}))
    }

    return interaction.reply({components:[components],flags:discord.MessageFlags.IsComponentsV2})

  }
  if (commandName === "log") {
    let limit = interaction.options.getInteger("limit") || 10;
    if (limit > 30) limit = 30;
    const logs = BSMAPI.getLog(250).filter((v)=>v.type==="BDS").sort((a,b)=>(a.id - b.id)).splice(0,limit)

    const embed = new discord.EmbedBuilder()
    embed.setTitle("BDS Logs")
    embed.setTimestamp(new Date())
    embed.setColor(0xb4f054)
    let md = ""
    logs.forEach((v)=>{
      md+=`${String(v.message).trim()}\n`
    })
    if (md === "") md+="<NotFoundLog>";
    embed.setDescription(md)
    
    return interaction.reply({embeds:[embed]})
  }
  // Backup系
  if (commandName === "backup") {
    const sub = interaction.options.getSubcommand();
    if (sub === "backup") {
      let isFull = false
      if (interaction.options.getString("type") === "fullBackup") isFull = true;
      const onEndBackup = (id,isfailed,result)=> {
        if (id !== jobID) return;
        JobManager.off("endJob",onEndBackup)
        JobManager.off("middleJob",onMiddleBackup)
        if (isfailed) {
          interaction.editReply({content:`BackupError: ${result?.message}\n-# JobID:${jobID}`})
        } else {
          interaction.editReply({content:`${result.fullBackup ? "Full" : "Diff"} Backup success.\n-# JobID:${jobID}`})
        }
      }
      const onMiddleBackup = (id,__isfailed,__result,message)=>{
        if (id !== jobID) return;
        interaction.editReply({content:`${message}\n-# JobID:${jobID}`},)
      }
      JobManager.on("middleJob",onMiddleBackup)
      JobManager.on("endJob",onEndBackup)
      await interaction.reply({content:`バックアップ中...`})
      const {jobID} = BSMAPI.backup.backup(isFull,false,`FromDiscord`,{source:"Discord",name:`${interaction.user.id}`},["FromDiscord"])
      return
    }

    // Restore
    if (sub === "restore") {
      const target = interaction.options.getString("target")

      const onEndRestore = (jobid,isfailed,result)=>{
        if (jobid !== jobID) return; 
        JobManager.off("endJob",onEndRestore)
        JobManager.off("middleJob",onMidlleRestore)

        if (isfailed) {
          interaction.editReply({content:`RestoreError: ${result?.message}\n-# JobID:${jobID}`})
        } else {
          interaction.editReply({content:`Success of Restore\n-# JobID:${jobID}`})
        }
      }
      const onMidlleRestore = (jobid,__isfailed,__result,message)=>{
        if (jobid !== jobID) return; 
        interaction.editReply({content:`${message}\n-# JobID:${jobID}`},)
      }
      const {jobID} = BSMAPI.backup.restore(target)
      JobManager.on("middleJob",onMidlleRestore)
      JobManager.on("endJob",onEndRestore)
      await interaction.reply({content:`リストア中...`})
      
      return
    }

    // List
    if (sub === "list") {
      await interaction.deferReply({content:`取得中...`})
      const list = await BSMAPI.backup.list(false,false)
      let md = "# Today's Backup List\n"
      list.forEach((backup)=>{
        const backupDate = new Date(backup.time);
        md+=`- <t:${(backupDate.getTime()/1000).toFixed(0)}:S> (**${backup.isfull ? "フル" : "差分"}**)\n`
      })

      return interaction.editReply({content:md})
    }
    
    // Export
    if (sub === "export") {
      const target = interaction.options.getString("target")
      const onEndExport = (jobid,isfailed,result)=>{
        if (jobid !== jobID) return; 
        JobManager.off("endJob",onEndExport)
        JobManager.off("middleJob",onMidlleExport)

        if (isfailed) {
          interaction.editReply({content:`ExportError: ${result?.message}\n-# JobID:${jobID}`})
        } else {
          const { expire, path } = result
          interaction.editReply({content:`Success of Export\n- ExportPath:${path}\n- 有効期限:<t:${(expire/1000).toFixed(0)}:R>\n-# JobID:${jobID}`})
        }
      }
      const onMidlleExport = (jobid,__isfailed,__result,message)=>{
        if (jobid !== jobID) return; 
        interaction.editReply({content:`${message}\n-# JobID:${jobID}`},)
      }
      JobManager.on("middleJob",onMidlleExport)
      JobManager.on("endJob",onEndExport)
      await interaction.reply({content:`エクスポート中...`})
      const {jobID} = BSMAPI.backup.export(target)
      return
    }
  }
  // Block系
  if (commandName === "blockevent") {
    let limit = 19

    const type = interaction.options.getString("type")
    const player = interaction.options.getString("player")
    const block = interaction.options.getString("block")

    
    const filter = {}
    if (type) filter.actiontype = [Logger.Types.blockevents.actiontype[type]]; else filter.actiontype = [Logger.Types.blockevents.actiontype.BreakBlock,Logger.Types.blockevents.actiontype.PlaceBlock]
    if (player) filter.player = [player];
    if (block) filter.block = [block];
    

    const blocklog = BSMAPI.getBlockEventLog(filter,limit)

    const components = new discord.ContainerBuilder()
    components.setAccentColor(0xffac38)
    components.addTextDisplayComponents([new discord.TextDisplayBuilder({content:`# ブロックログ一覧`})])

    for (const bL of blocklog) {
      const time = new Date(bL.time)
      const timeText = `${time.getFullYear()}/${time.getMonth()+1}/${time.getDate()} ${time.getHours()}:${time.getMinutes()}:${time.getSeconds()}`
      const action = Object.keys(Logger.Types.blockevents.actiontype)[bL.actiontype]
      
      components.addTextDisplayComponents([
        new discord.TextDisplayBuilder({content:`## [**${bL.player}**] - **${action}** - **${bL.typeid}**\n- 日時: ${timeText}\n- 座標: **${bL.x.toFixed(0)} ${bL.y.toFixed(0)} ${bL.z.toFixed(0)}** (${bL.dimension})`}),
      ])
      components.addSeparatorComponents(new discord.SeparatorBuilder({spacing:discord.SeparatorSpacingSize.Large}))
    }

    return interaction.reply({components:[components],flags:discord.MessageFlags.IsComponentsV2})
    
  }

  // Debug類
  if (commandName === "debug") {
    const sub = interaction.options.getSubcommand();

    if (sub === "walcheckpoint") {
      const action = interaction.options.getString("mode")
      if (!BSMAPI.db.WALCheckPointAllowedModes.includes(action)) return await interaction.reply({content:"許可されていないモードです。"})
      await interaction.deferReply()
      const start = Date.now()
      const result = BSMAPI.db.WALCheckPoint(action)
      const end = Date.now()
      const embed = new discord.EmbedBuilder()
      embed.setTitle("WalCheckPointの結果")
      embed.setTimestamp(new Date())
      embed.setColor(0x82ff2e)
      embed.setDescription(`${((end-start)/1000).toFixed(3)}秒で終了`)
      embed.addFields({name:"正常に完了したか",value:`${result.busy ? "True": "False"}`,inline:true})
      embed.addFields({name:"WALファイルのページ数",value:`${result.checkpointed}`,inline:true})
      embed.addFields({name:"書き戻したページ数",value:`${result.log}`,inline:true})
      await interaction.editReply({embeds:[embed]})
      return
    }

    // update
    if (sub === "update") {
      const action = interaction.options.getString("action")
      if (action === "update") {
        if (!config.update.Minecraft.enabled) return interaction.reply({content:"更新処理は無効になっています"});
        await interaction.deferReply()
        const updateInfo = await BSMAPI.BDS.CheckUpdate()
        const embed = new discord.EmbedBuilder()
        embed.setTimestamp(new Date())

        const button = new discord.ButtonBuilder()
          .setCustomId(`bdsUpdate_${Date.now() + 1000*60*5}_${interaction.user.id}`)
          .setLabel("アップデート")
          .setStyle(discord.ButtonStyle.Danger);
        
          if (updateInfo.updatable) {
          embed.setTitle("更新しますか？")
          embed.setDescription(`動作中:**${updateInfo.version}**\n更新可:**${updateInfo.latestVersion}**`)
          const row = new discord.ActionRowBuilder()
              .addComponents(button);
          await interaction.editReply({embeds:[embed],components:[row]})
        } else {
          embed.setTitle("アップデートがありません")
          await interaction.editReply({embeds:[embed]})
        }
        return
      }
      // check
      else if (action === "check") {
        await interaction.deferReply()
        const updateInfo = await BSMAPI.BDS.CheckUpdate()
        const embed = new discord.EmbedBuilder()
        embed.setTimestamp(new Date())
        if (updateInfo.updatable) {
          embed.setTitle("アップデートがあります")
          embed.setDescription(`動作中:**${updateInfo.version}**\n更新可:**${updateInfo.latestVersion}**`)
        } else {
          embed.setTitle("アップデートがありません")
        }
        await interaction.editReply({embeds:[embed]})
        return
      }
    }

    // forcerestart
    if (sub === "forcerestart") {
      const embed = new discord.EmbedBuilder()
      embed.setTimestamp(new Date())

      const button = new discord.ButtonBuilder()
        .setCustomId(`forceRestart_${Date.now() + 1000*60*5}_${interaction.user.id}`)
        .setLabel("強制再起動を実行する")
        .setStyle(discord.ButtonStyle.Danger);

      embed.setTitle("強制再起動しますか？")
      embed.setColor(0xff2e31)
      embed.setTimestamp(new Date())
      embed.setDescription(`強制再起動により、**ワールドデータが破損**したりしても開発者は責任を負えません。`)
      const row = new discord.ActionRowBuilder()
          .addComponents(button);
      await interaction.reply({embeds:[embed],components:[row]})
      return
    }

    // info
    if (sub === "info") {
      await interaction.deferReply()
      const fetchTime = {start:Date.now(),end:null}
      const info = await BSMAPI.getInfo()
      const DBsize = await BSMAPI.db.getSize()
      const updateInfo = await  BSMAPI.BDS.CheckUpdate()
      const lastDBUpdate = BSMAPI.db.getLastUpdate()
      const DBRecodeCount = BSMAPI.db.getRecordCount()
    
      const result = {...info,database:{size:DBsize,lastUpdate:lastDBUpdate,recodeCount:DBRecodeCount},latestBackup:latestbackup,updateInfo:updateInfo}
      result.database.size.db = result.database.size.db / 1049000
      result.database.size.wal = result.database.size.wal / 1049000
      fetchTime.end = Date.now()
      
      const embed = new discord.EmbedBuilder()
      embed.setTimestamp(new Date())
      embed.setTitle("DebugInfo")
      embed.setDescription(`\`${((fetchTime.end-fetchTime.start)/1000).toFixed(3)}秒\`で取得完了`)
      embed.setColor(0xffea2e)

      const blockeventsTime = result.database.lastUpdate.blockevents !== null ? ` <t:${(result.database.lastUpdate.blockevents/1000).toFixed(0)}:R>)` : `)`
      const eventsTime = result.database.lastUpdate.events !== null ? ` <t:${(result.database.lastUpdate.events/1000).toFixed(0)}:R>)` : `)`
      const backupsTime = result.database.lastUpdate.backups !== null ? ` <t:${(result.database.lastUpdate.backups/1000).toFixed(0)}:R>)` : `)`
      const jobsTime = result.database.lastUpdate.jobs !== null ? ` <t:${(result.database.lastUpdate.jobs/1000).toFixed(0)}:R>)` : `)`
      
      embed.addFields({name:"BSMVersion",value:`v${result.BSMVer}`,inline:true})
      embed.addFields({name:"BDSVersion",value:`v${result.BDSVer}`,inline:true})
      embed.addFields({name:"Updatable(BDS)",value:`${result.updateInfo.updatable?`True(${result.updateInfo.latestVersion})`:"False"}`,inline:true})

      embed.addFields({name:"最終バックアップ",value:`<t:${(result.latestBackup.time/1000).toFixed(0)}:S> (${result.latestBackup.isfull ? "フル": "差分"})`,inline:true})
      embed.addFields({name:"CPUPercent",value:`${result.cpu.percent}%`,inline:true})
      embed.addFields({name:"MEMPercent",value:`${result.memory.percent}%(${(result.memory.total-result.memory.free).toFixed(1)}GB/${result.memory.total.toFixed(1)}GB)`,inline:true})
      
      embed.addFields({name:"BlockEventsDB",value:`${result.database.recodeCount.blockevents}件 (${blockeventsTime}`,inline:true})
      embed.addFields({name:"EventsDB",value:`${result.database.recodeCount.events}件 (${eventsTime}`,inline:true})
      embed.addFields({name:"BackupsDB",value:`${result.database.recodeCount.backups}件 (${backupsTime}`,inline:true})

      embed.addFields({name:"JobsDB",value:`${result.database.recodeCount.jobs}件 (${jobsTime}`,inline:true})
      embed.addFields({name:"DBサイズ",value:`${result.database.size.db.toFixed(0)}MB (WAL:${result.database.size.wal.toFixed(0)}MB)`,inline:true})
      embed.addFields({name:"TPS/MSPT",value:`**${result.tickInfo.tps}**/**${result.tickInfo.mspt}ms**`,inline:true})

      embed.addFields({name:"起動時間(System)",value:`<t:${((Date.now()/1000) - os.uptime()).toFixed(0)}:S>`,inline:true})
      embed.addFields({name:"起動時間(BSM)",value:`<t:${((Date.now()/1000) - result.uptime).toFixed(0)}:S>`,inline:true})
      embed.addFields({name:"IsAliveBDS",value:`${bds.started ? ":green_circle:":":red_circle:"}`,inline:true})

      interaction.editReply({embeds:[embed]})
    }
  }
})




// Backup



const latestbackup = {isfull:false,time:0}
backup.on("BackupStart",(isfull)=>{
  latestbackup.isfull = isfull
  latestbackup.time = Date.now()
  console.log(`Starting ${isfull ? "Full" : "Diff"} Backup...`)
  logm.Server(`${isfull ? "Full" : "Diff"} Backup Start`)
})

backup.on("BackupEnd",()=>{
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

      const onEndBackup = (id,isfailed,result)=>{
        if (id !== jobID) return;
        JobManager.off("endJob",onEndBackup)
        if (isfailed) console.error(chalk.red(`[DAYLY-FULL-BACKUP-ERROR]${JSON.stringify(result)}`));
      }
      JobManager.on("endJob",onEndBackup)
      const {jobID} = BSMAPI.backup.backup(true,false,"DailyFullBackup",{source:"Server",name:"Node.js"},["Daily"])

      // backupの消去
      await backup.removeOld()
      // ブロックログの消去もついでにやっちゃう
      logm.BlockLogRemoveOld()
      // さらについでにセッションのクリーンアップもやっちゃう
      sessionManager.cleanup()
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
      BSMAPI.backup.backup(false,true,"IntervalBackup",{source:"Node.js"},["Interval"])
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
    backup.backup(list,false,true,onlinePlayer,bds,"InitServer")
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
    const message = `あなたは「${baninfo.reason}」により${BanStartText}から${BanEndText}の間BANされています。\n\n解除まで:${NowtoBanEndText}`
    
    const kickjson = JSON.stringify({"type":"kick","playername":json.name,"message":`${Buffer.from(message).toString("base64")}`}).replaceAll("\"","'").replaceAll("\\","\\\\'")
    setTimeout(()=>{bds.sendCommand(`send "${kickjson}"`)},350)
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
    BSMAPI.backup.backup(false,true,"playerleave",{source:"LeavePlayer",name:json.name},["PlayerLeave"])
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
        if (!isEntity) return {skip:true}
        const todayStart = new Date()
        todayStart.setHours(0,0,0,0)
        const todayEnd = new Date()
        todayEnd.setHours(23,59,59,999)
        /**@type {BackupContent[]} */
        const result = logm.db.prepare("SELECT * FROM backups WHERE isdeleted != 1 AND time BETWEEN ? AND ? ORDER BY time DESC;").all(todayStart.getTime(),todayEnd.getTime())
        bds.sendCommand(`send "${JSON.stringify({source,result}).replaceAll("\"","'").replaceAll("\\","\\\\'")}"`,true)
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