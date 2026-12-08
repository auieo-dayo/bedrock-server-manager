import Database from "better-sqlite3"
/**@import Config from "./config.js" */
/**@import BDSManager from "./BDS.js" */


export const Types = {
    events: {
        BDS:0,
        chat:1,
        server:2,
        death:3,
        cmd:4,
        PlayerJoin:5,
        PlayerLeave:6
    },

    blockevents: {
        actiontype: {
            PlaceBlock:0,
            BreakBlock:1,
            ExplodeBlock:2
        }
    },
    jobs: {
        state: {
            Running: 0,
            Ended: 1,
            Failed: 2,
            Interrupted: 3,
        }
    }
}

export class Logger {
    /**
     * 
     * @param {string} dbpath 
     * @param {Config} config 
     */
    constructor (dbpath,config) {
        this.dbpath = dbpath
        this.config = config
        this.db = new Database(this.dbpath)

        this.lastUpdate = {events:null,blockevents:null,backups:null,jobs:null}

        // WALモードに
        this.db.exec(`PRAGMA journal_mode = WAL;`)
        
        // イベント
        // metadataにはJSON
        // typeの0:BDS、1:chat、2:server、3:death,4:cmd,5:PlayerJoin,6:PlayerLeave
        this.db.exec(`CREATE TABLE IF NOT EXISTS events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            time INTEGER NOT NULL,
            type INTEGER NOT NULL,
            player TEXT,
            message TEXT,
            metadata TEXT
        );`);
        // player + type
        this.db.exec(`CREATE INDEX IF NOT EXISTS idx_events_player_time ON events(player, time);`)
        // type + time
        this.db.exec(`CREATE INDEX IF NOT EXISTS idx_events_type_time ON events(type, time);`)

        // ブロック
        // actiontypeが0はplace、1はbleak、2はTNTによる破壊
        // dimensionはID
        this.db.exec(`CREATE TABLE IF NOT EXISTS blockevents (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            actiontype INTEGER NOT NULL,
            player TEXT NOT NULL,
            time INTEGER NOT NULL,
            typeid TEXT NOT NULL,
            dimension TEXT NOT NULL,
            x INTEGER NOT NULL,
            y INTEGER NOT NULL,
            z INTEGER NOT NULL
        );`)
        // actiontype + 時間
        this.db.exec(`CREATE INDEX IF NOT EXISTS idx_blockevents_action_time ON blockevents(actiontype, time DESC);`)
        // プレイヤー名 + 時間
        this.db.exec(`CREATE INDEX IF NOT EXISTS idx_blockevents_player_time ON blockevents(player, time DESC);`)
        // ディメンション + 座標(x,z,y)
        this.db.exec(`CREATE INDEX IF NOT EXISTS idx_blockevents_coords ON blockevents(dimension, x, z, y, time DESC);`)
        // ブロックの種類
        this.db.exec(`CREATE INDEX IF NOT EXISTS idx_blockevents_type_time_player ON blockevents(typeid, time DESC);`)
        
        // バックアップ
        // idはUUIDv7予定
        // versionは1がSQLite化以前(v8.4.3)の物、2がSQLite以降(v9)のもの
        this.db.exec(`CREATE TABLE IF NOT EXISTS backups (
            id TEXT PRIMARY KEY NOT NULL,
            time INTEGER NOT NULL,
            isfull BOOLEAN NOT NULL,
            islocked BOOLEAN DEFAULT FALSE NOT NULL,
            isprotected BOOLEAN DEFAULT FALSE,
            isdeleted BOOLEAN NOT NULL DEFAULT FALSE,
            deletedat INTEGER,
            worldname TEXT NOT NULL,
            reason TEXT NOT NULL,
            tags TEXT NOT NULL,
            author TEXT,
            metadata TEXT,
            version INTEGER NOT NULL
        );`)

        // worldname + time
        this.db.exec(`CREATE INDEX IF NOT EXISTS idx_backups_world_time ON backups(worldname, isdeleted, isfull, time DESC);`);
        // 部分インデックス
        this.db.exec(`CREATE INDEX IF NOT EXISTS idx_backups_deleted ON backups(deletedat DESC) WHERE isdeleted = 1;`)
            
        // Job
        this.db.exec(`CREATE TABLE IF NOT EXISTS jobs (
            id TEXT PRIMARY KEY NOT NULL,
            type TEXT NOT NULL,
            state INTEGER NOT NULL,
            result TEXT NOT NULL,
            message TEXT NOT NULL,
            createat INTEGER NOT NULL,
            lastupdateat INTEGER NOT NULL
        );`)
        this.db.exec(`CREATE INDEX IF NOT EXISTS idx_jobs_type_createat ON jobs(type,createat);`);

        // User
        // roleはownerかviewerのみ
        this.db.exec(`CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY NOT NULL,
            username TEXT NOT NULL UNIQUE COLLATE NOCASE,
            passwordhash TEXT NOT NULL,
            permissions INTEGER NOT NULL DEFAULT 0,
            role TEXT NOT NULL DEFAULT 'viewer',
            createat INTEGER NOT NULL,
            lastloggedinat INTEGER DEFAULT NULL
        )`)

        // Session
        this.db.exec(`CREATE TABLE IF NOT EXISTS sessions (
            sessionhash TEXT PRIMARY KEY NOT NULL,
            user_id TEXT NOT NULL,
            createat INTEGER NOT NULL,
            expiresat INTEGER NOT NULL,
            useragent TEXT DEFAULT NULL,
            ipaddress TEXT NOT NULL
        )`)
        // ユーザーIDのセッション
        this.db.exec(`CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);`)
    }
    /**
     * 
     * @param {string} id 
     * @param {string} type 
     */
    Jobs(id,type) {
        if (!id) throw new Error("Jobs Logger ValidationError"); 
        this.db.prepare("INSERT INTO jobs (id,type,state,result,message,createat,lastupdateat) VALUES (?,?,?,?,?,?,?)").run(id,type,Types.jobs.state.Running,JSON.stringify({}),"Started Job.",Date.now(),Date.now())
        this.lastUpdate.jobs = Date.now()
    }

    /**
     * 
     * @param {boolean} isFull 
     * @param {boolean} isLocked 
     * @param {string} reason 
     * @param {string[]} __tags 
     * @param {1|2} version 
     * @param {{source:"Minecraft"|"Discord"|"LeavePlayer"|"Node.js",name:string|undefined}|null} author 
     * @param {string} worldName 
     * @param {number|null} durationBackup 
     * @param {string} id 
     * @param {object} metadata 
     */
    Backup(id,isFull=false,isLocked=false,worldName,reason="",__tags=[],version=2,durationBackup=null,author=null,time,metadata) {
        if (typeof isFull !== "boolean" ||
            typeof isLocked !== "boolean" ||
            typeof reason !== "string" ||
            !Array.isArray(__tags) ||
            __tags.findLastIndex((v)=>typeof v !== "string") !== -1 ||
            ![1,2].includes(version) 
        ) throw new Error("Backup Logger Validation Error")
        let ID = id
        const tags = __tags.map((v)=>{return v.replace(/,/g," ")}).join(",")
        let t = time?time:Date.now()

        const prepare = this.db.prepare(`INSERT INTO backups (id,time,isfull,islocked,worldname,reason,tags,author,metadata,version) VALUES (?,?,?,?,?,?,?,?,?,?)`)
        let meta = {durationBackup}
        if (typeof metadata === "object") meta = {...meta,...metadata} 
        if (!durationBackup) meta.durationBackup = undefined;
        prepare.run(ID,t,isFull?1:0,isLocked?1:0,worldName,reason,tags,JSON.stringify(author),JSON.stringify(meta),version)
        this.lastUpdate.backups = Date.now();
    }

    // Events

    /**
     * 
     * @param {string} player 
     * @param {boolean} isdiscord 
     * @param {string} message 
     */
    Chat(player,isdiscord,message) {
        if (typeof player !== "string") throw new Error(`${player} is not string(player)`)
        if (typeof message !== "string") throw new Error(`${message} is not string(message)`)
        if (typeof isdiscord !== "boolean") throw new Error(`${isdiscord} is not string(isdiscord)`)
        const prefix = isdiscord ? "[D]" :""
        const prepare = this.db.prepare(`INSERT INTO events (time,type,player,message,metadata) VALUES (?,?,?,?,?)`)
        prepare.run(Date.now(),Types.events.chat,player,`${prefix}${player}:${message}`,JSON.stringify({isdiscord,message}))
        this.lastUpdate.events = Date.now();
    }
    /**
     * @param {string} line 
     */
    BDS(line) {
        if (typeof line !== "string") throw new Error(`${line} is not string(line)`)
        const prepare = this.db.prepare(`INSERT INTO events (time,type,player,message,metadata) VALUES (?,?,?,?,?)`)
        prepare.run(Date.now(),Types.events.BDS,null,line,null)
        this.lastUpdate.events = Date.now();
    }
    /**
     * @param {string} data 
     * @param {boolean | undefined} isstartuptext
     */
    Server(data,isstartuptext) {
        if (typeof data !== "string") throw new Error(`${data} is not string(data)`)
        let metadata = null
        if (isstartuptext) metadata = {isStartUp:true}
        const prepare = this.db.prepare(`INSERT INTO events (time,type,player,message,metadata) VALUES (?,?,?,?,?)`)
        prepare.run(Date.now(),Types.events.server,null,data,JSON.stringify(metadata))
        this.lastUpdate.events = Date.now();
    }
    /**
     * @param {string} player 
     * @param {string} reason 
     * @param {{x:number,y:number,z:number}} location 
     * @param {string} dimension 
     */
    Death(player,reason,location,dimension) {
        for (const v of Object.entries(location)) {if (typeof v[1] !== "number") throw new Error(`${v[1]} is not number(location:${v[0]})`)}
        if (typeof player !== "string") throw new Error(`${player} is not string(player)`)
        if (typeof reason !== "string") throw new Error(`${reason} is not string(reason)`)
        if(typeof dimension != "string") throw new Error(`[${dimension}] is not string(dimension)`)
        const prepare = this.db.prepare(`INSERT INTO events (time,type,player,message,metadata) VALUES (?,?,?,?,?)`)
        prepare.run(Date.now(),Types.events.death,player,`${player}(${reason})`,JSON.stringify({reason,location,dimension}))
        this.lastUpdate.events = Date.now();
    }
    /**
     * @param {string} data 
     */
    Cmd(data) {
        if (typeof data !== "string") throw new Error(`[${data}] Validation error(data)`) 
        const prepare = this.db.prepare(`INSERT INTO events (time,type,player,message,metadata) VALUES (?,?,?,?,?)`)
        prepare.run(Date.now(),Types.events.cmd,null,data,null)
        this.lastUpdate.events = Date.now();
    }
    /**
     * @param {string} player 
     */
    PlayerJoin(player) {
        if (typeof player !== "string") throw new Error(`${player} is not string(player)`)
        const prepare = this.db.prepare(`INSERT INTO events (time,type,player,message,metadata) VALUES (?,?,?,?,?)`)
        prepare.run(Date.now(),Types.events.PlayerJoin,player,null,null)
        this.lastUpdate.events = Date.now();
    }
    /**
     * @param {string} player 
     * @param {string} dimension 
     * @param {{x:number,y:number,z:number}} location  
    */
    PlayerLeave(player,location,dimension) {
        if (typeof player !== "string") throw new Error(`${player} is not string(player)`)
        if(typeof dimension != "string") throw new Error(`[${dimension}] is not string(dimension)`)
        const prepare = this.db.prepare(`INSERT INTO events (time,type,player,message,metadata) VALUES (?,?,?,?,?)`)
        prepare.run(Date.now(),Types.events.PlayerLeave,player,null,JSON.stringify({location,dimension}))
        this.lastUpdate.events = Date.now();
    }

    // blockevents
    
    /**
     * @param {string} player 
     * @param {string} typeid 
     * @param {string} dimension 
     * @param {{x:number,y:number,z:number}} location 
     */
    PlaceBlock(player,typeid,dimension,location) {
        if (!this.config.blockLog.enabled) return;
        for (const v of Object.entries(location)) {if (typeof v[1] !== "number") throw new Error(`${v[1]} is not number(location:${v[0]})`)}
        if (typeof typeid !== "string") throw new Error(`${typeid} is not string(typeid)`)
        if(typeof dimension != "string") throw new Error(`[${dimension}] is not string(dimension)`)
        const prepare = this.db.prepare(`INSERT INTO blockevents (time,actiontype,player,typeid,dimension,x,y,z) VALUES (?,?,?,?,?,?,?,?)`)
        prepare.run(Date.now(),Types.blockevents.actiontype.PlaceBlock,player,typeid,dimension,location.x,location.y,location.z)
        this.lastUpdate.blockevents = Date.now();
    }
    /**
     * 
     * @param {string} player 
     * @param {string} typeid 
     * @param {string} dimension 
     * @param {{x:number,y:number,z:number}} location 
     */
    BreakBlock(player,typeid,dimension,location) {
        if (!this.config.blockLog.enabled) return;
        for (const v of Object.entries(location)) {if (typeof v[1] !== "number") throw new Error(`${v[1]} is not number(location:${v[0]})`)}
        if (typeof typeid !== "string") throw new Error(`${typeid} is not string(typeid)`)
        if(typeof dimension != "string") throw new Error(`[${dimension}] is not string(dimension)`)
        const prepare = this.db.prepare(`INSERT INTO blockevents (time,actiontype,player,typeid,dimension,x,y,z) VALUES (?,?,?,?,?,?,?,?)`)
        prepare.run(Date.now(),Types.blockevents.actiontype.BreakBlock,player,typeid,dimension,location.x,location.y,location.z)
        this.lastUpdate.blockevents = Date.now();
    }

    /**
     * @param {string} source 
     * @param {string} dimension 
     * @param {{x:number,y:number,z:number}} location
     * @param {{typeid:string,location:{x:number,y:number,z:number}}[]} blocks 
     */
    ExplodeBlock(source,dimension,location,blocks) {
        if (!this.config.blockLog.enabled) return;
        if (!Array.isArray(blocks)) throw new Error(`${blocks} is not array(Blocks)`)
        // if (typeof typeid !== "string") throw new Error(`${typeid} is not string(player)`)
        if(typeof dimension != "string") throw new Error(`[${dimension}] is not string(dimension)`)
        
        // 追加してく
        const date = Date.now()
        const insert = this.db.transaction((blocks) => {
            const prepare = this.db.prepare(`INSERT INTO blockevents (time,actiontype,player,typeid,dimension,x,y,z) VALUES (?,?,?,?,?,?,?,?)`);
            for (const block of blocks) {
                if (typeof block.location.x !== "number") throw new Error(`${block.location.x} is not number(blocks[].location:x)`);
                if (typeof block.location.y !== "number") throw new Error(`${block.location.y} is not number(blocks[].location:y)`);
                if (typeof block.location.z !== "number") throw new Error(`${block.location.z} is not number(blocks[].location:z)`);
                if (typeof block.typeid !== "string") throw new Error(`${block.typeid} is not string(blocks[].typeid)`)

                prepare.run(date,Types.blockevents.actiontype.ExplodeBlock,source,block.typeid,dimension,block.location.x,block.location.y,block.location.z)  
            }
        })
        insert(blocks)
        this.lastUpdate.blockevents = Date.now();
    }

    BlockLogRemoveOld() {
        if (this.config.blockLog.autoDeleteAfterDays <= 0) return { changes: 0 };
        const deleteBefore = new Date(Date.now() - (1000*60*60*24*this.config.blockLog.autoDeleteAfterDays))
        const res = this.db.prepare(`DELETE FROM blockevents WHERE time <= ?`).run(deleteBefore.getTime())
        if (res.changes >= 0) console.log(`${this.config.blockLog.autoDeleteAfterDays}日以上前のブロックログを${res.changes}件消去しました。`)
        this.lastUpdate.blockevents = Date.now();    
        return res
    }
}

