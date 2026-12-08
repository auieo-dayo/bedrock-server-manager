import crypto from "crypto"
import fs from "fs-extra"
import path from "path"
import chalk from "chalk"
import {ZipArchive} from "archiver"
import { v5, v7 } from "uuid"
const BSM_NAMESPACE = "42c297e4-28fe-48ec-84f4-238862881153";


/**@import JobManager from "./jobManagaer.js" */
/**@import Config from "./config.js" */
/**@import BDSManager from "./BDS.js" */
/**@import {Logger} from "./logger.js" */

/**@typedef {{id:string,time:number,isfull:0|1,islocked:0|1,isprotected:0|1,isdeleted:0|1,deletedat:number|null,worldname:string,reason:string,tags:string,author:string|null,metadata:string|null,version:1|2}} BackupContent */


const pad = n => String(n).padStart(2, "0");

function hashFile(filePath) {
  const hash = crypto.createHash("sha1");
  const stream = fs.createReadStream(filePath);
  return new Promise((resolve, reject) => {
    stream.on("data", d => hash.update(d));
    stream.on("end", () => resolve(hash.digest("hex")));
    stream.on("error", reject);
  });
}
function copyPartial(src, dest, bytes) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha1");
    const readStream = fs.createReadStream(src, {
      start: 0,
      end: bytes - 1
    });
    const writeStream = fs.createWriteStream(dest);

    readStream.on("data", (chunk) => hash.update(chunk));
    readStream.on("error", reject);
    writeStream.on("error", reject);
    writeStream.on("finish", () => {
    resolve(hash.digest("hex"));
    });
    readStream.pipe(writeStream);
  });
}
async function getAllFiles(dir) {
    let results = [];
    const list = await fs.readdir(dir);

    for (const file of list) {
        const fullPath = path.join(dir, file);
        const stat = await fs.stat(fullPath);

        if (stat.isDirectory()) {
            results = results.concat(
                (await getAllFiles(fullPath)).map(f => path.join(file, f))
            );
        } else {
            results.push(file);
        }
    }
    return results;
}

async function walkDir(dir, relativePath = "") {
    const entries = await fs.readdir(dir, { withFileTypes: true });

    const result = [];

    for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        const relPath = path.join(relativePath, entry.name);

        if (entry.isDirectory()) {
            const sub = await walkDir(fullPath, relPath);
            result.push(...sub);
        } else {
            const stat = await fs.stat(fullPath);

            result.push({
                file: relPath,   // ←重要：相対パスで保存
                size: stat.size
            });
        }
    }

    return result;
}


class Backup {
    /**
     * 
     * @param {string} root 
     * @param {string} BDS_path 
     * @param {string} backup_path 
     * @param {string} worldname 
     * @param {JobManager} JobManager 
     * @param {Config} config
     * @param {Logger} logger 
     */
    constructor(root,BDS_path,backup_path,worldname,JobManager,config,logger) {
        this.root = root
        this.bpath = backup_path
        this.BDS = BDS_path
        this.worldname = worldname
        this.JobManager = JobManager
        this.config = config
        this.logger = logger

        /**@type {BDSManager | null} */
        this.BDSManager = null

        this.exportedBackupRemoveTime = 1000*60*15

        this._events = {
            start: [],
            stop: [],
            restoreStart: [],
            restoreEnd: []
        }

        this.lastBackup = 0

        this.isbackuping = false
        this.isrestoring = false
        
        this.emit("init")
    }

    setBDSManager(BDSManager) {this.BDSManager = BDSManager}
    
    waitForPreparationsComplete(bds) {
        if (!this.config.backup.enabled) return
        if (!bds) return
        
        bds.sendCommand("save hold",true)

        return new Promise((resolve, reject) => {
            const timeout = setTimeout(() => {
                cleanup()
                reject(new Error("[Backup - WaitForPreparationsComplete] Timeout Error"))
            }, 10000)
            const id = setInterval(()=>{
                bds.sendCommand("save query",true)
            },1000*2)

            let collecting = false
            const onLine = (_raw) => {
                const line = _raw.replace(/\u0000/g,"")
                if (/^\[.* INFO\] A previous save has not been completed./.test(line)) return {skip:true}
                if (/^\[.* INFO\] Data saved\. Files are now ready to be copied\./.test(line)) {
                    collecting=true
                    return {skip:true}
                };
                
                if (collecting && (!line.includes(":") || !line.includes(","))) return
                if (collecting) {
                    cleanup()
                    resolve(line)
                    return {skip:true}
                }
            }

            const cleanup = () => {
                clearTimeout(timeout)
                clearInterval(id)
                bds.off("line", onLine)
            }

            bds.on("line", onLine)
        })
    }
    async waitForBackupEnd() {
        while (this.isbackuping) {
            await new Promise(resolve => setTimeout(resolve, 1000));
        }
        return
    }

    getBackupFromID(backupID) {
        if (!backupID || typeof backupID !== "string") throw new Error("getBackupFromID Validation Error");
        /**@type {BackupContent|null} */
        const result = this.logger.db.prepare(`SELECT * FROM backups WHERE id = ? ;`).get(backupID)
        return result
    }

    /**
     * 
     * @param {any[]} list 
     * @param {boolean} isfull 
     * @param {boolean} notskip 
     * @param {PlayerStore} PlayerStore 
     * @param {BDSManager} bds 
     * @param {string} reason 
     * @param {{source:"Minecraft"|"Discord"|"playerleave"|"Node.js",name:string|undefined}|null} author 
     * @param {string[]} tags
     * @returns 
     */
    async backup(list,isfull=false,notskip=false,PlayerStore,bds,reason="unknown",author=null,tags=[]) {
        try {
            if (this.isrestoring || this.isbackuping) return bds.sendCommand("save resume",true)
            if (!this.config.backup.enabled) return bds.sendCommand("save resume",true)
            if (!list && !isfull) return bds.sendCommand("save resume",true)
            const elapsed = Date.now() - this.lastBackupForPlayerLeave;
            const intervalMs = this.config.backup.interval * 60 * 1000;
            if (!notskip && reason === "playerleave" && elapsed < intervalMs) return bds.sendCommand("save resume",true)
            if (!notskip && (typeof PlayerStore.getAll()[0] == "undefined" && this.config.backup.pauseIfNoPlayer)) return bds.sendCommand("save resume",true);

            this.emit("BackupStart",isfull)
            this.isbackuping = true
            const times = {start:Date.now(),end:null}
            const BackupID = v7()

            const files = list.split(", ").map(v => {
                const [file, size] = v.split(":");
                return { file: file.trim().replace(new RegExp(`^${this.worldname}/`),""), size: Number(size) };
            });
            const worldpath = path.join(this.BDS,"worlds",this.worldname)
            const ALWAYS_INCLUDE = [
                "world_behavior_packs.json",
                "world_resource_packs.json",
                "level.dat",
                "behavior_packs/",
                "resource_packs/"
            ]
            for (const p of ALWAYS_INCLUDE) {
                if (!await fs.pathExists(path.join(worldpath,p))) continue;
                const stat = await fs.stat(path.join(worldpath,p))
                if (stat.isDirectory()) {
                    const fileInDir = await walkDir(worldpath,p)
                    files.push(...fileInDir)
                } else {
                    files.push({file:p,size:stat.size})
                }
            }

            const fullpath = path.join(
                this.bpath,
                BackupID
            )

            
            const snapshotFile = path.join(this.bpath, "snapshot.json");
            
            
            let nowSnap = {}

            if (!isfull && await fs.pathExists(snapshotFile)) nowSnap = await fs.readJSON(snapshotFile);


            const entries = await Promise.all(files.map(async v => {
                const hash = await hashFile(path.join(worldpath, v.file))
                return [v.file, { hash, size: v.size }]
            }));

            const newSnap = Object.fromEntries(entries);

            await fs.ensureDir(fullpath)
            let copyCount = 0

            if (isfull) {
                for (const [rel,value] of Object.entries(newSnap)) {
                    const dest = path.join(fullpath,rel)
                    await fs.ensureDir(path.dirname(dest));
                    await copyPartial(path.join(worldpath,rel),dest,value.size)
                    copyCount++
                }
            } else {
                for (const [rel,value] of Object.entries(newSnap)) {
                    if (nowSnap[rel]?.hash !== value.hash) {
                        const dest = path.join(fullpath, rel);
                        await fs.ensureDir(path.dirname(dest));
                        await copyPartial(path.join(worldpath,rel),dest,value.size)
                        copyCount++
                    }
                }

            }

            times.end = Date.now()
            if (copyCount === 0) await fs.remove(fullpath);
            if (copyCount !== 0) this.logger.Backup(BackupID,isfull,false,this.worldname,reason,tags,2,times.end-times.start,author);
            await fs.writeJSON(snapshotFile,newSnap,{spaces:2})
            
            this.lastBackup = Date.now()

            if (reason === "playerleave") this.lastBackupForPlayerLeave = Date.now();
            this.emit("BackupEnd")
            this.isbackuping = false
            if (bds) bds.sendCommand("save resume",true);
        }catch(e) {
            this.isbackuping = false
            if (bds) bds.sendCommand("save resume",true);
            throw e
        }
    }

    async existV1Backups() {
        if (!await fs.exists(this.bpath)) return false;
        const onlyDirs = async (target) => {
            try {
                const list = await fs.readdir(target, { withFileTypes: true });
                return list.filter(d => d.isDirectory()).map(d => d.name);
            } catch (e) {
                console.error(chalk.red(`[GetOldBackups] ${e.message}`));
                return [];
            }
        };
        if ((await onlyDirs(this.bpath)).filter((v)=>/^\d{4}$/.test(v))[0]) return true;else return false;
    }

    async getV1Backups() {
        await fs.ensureDir(this.bpath);

        const all_list = [];

        const onlyDirs = async (target) => {
            try {
                const list = await fs.readdir(target, { withFileTypes: true });
                return list.filter(d => d.isDirectory()).map(d => d.name);
            } catch (e) {
                console.error(chalk.red(`[GetOldBackups] ${e.message}`));
                return [];
            }
        };


        for (const yyyy of (await onlyDirs(this.bpath)).filter((v)=>/^\d{4}$/.test(v))) {
            for (const MM of await onlyDirs(path.join(this.bpath, yyyy))) {
                for (const dd of await onlyDirs(path.join(this.bpath, yyyy, MM))) {
                    for (const folder of await onlyDirs(path.join(this.bpath, yyyy, MM, dd))) {

                        const isFull = folder.endsWith("_FULL");
                        const folderName = folder.replace("_FULL", "");
                        const [hh, mm, ss] = folderName.split("-");

                        if (!hh || !mm || !ss) continue;

                        const fullpath = path.join(yyyy, MM, dd, folder);

                        const item = {
                            fullpath: fullpath,
                            date: new Date(`${Number(yyyy)}/${Number(MM)}/${Number(dd)} ${Number(hh)}:${Number(mm)}:${Number(ss)}`).getTime(),
                            full: isFull,
                            slashP: `${yyyy}/${MM}/${dd}/${folder}`
                        };

                        all_list.push(item);
                    }
                }
            }
        }

        all_list.sort((a, b) => {
            return new Date(a.date) - new Date(b.date);
        });

        return all_list
    }


    async getRestoreApplyList(targetID) {
        const target = this.getBackupFromID(targetID)
        if (!target) throw new Error("targetBackup is Not Found.")
        if (target.isdeleted === 1) throw new Error("targetBackup is Deleted.");
        /**@type {BackupContent[]} */
        const list = []

        const date = new Date(target.time)

        const datetext = `${date.getFullYear()}/${date.getMonth()+1}/${date.getDate()} - ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`

        if (!target.isfull){
            /**@type {BackupContent} */
            const fullB = this.logger.db.prepare("SELECT * FROM backups WHERE worldname = ? AND isdeleted != 1 AND time < ? AND isfull = 1 ORDER BY time DESC LIMIT 1;").get(this.worldname,target.time)
            if (!fullB) {
                throw new Error("FULL backup not found");
            } else list.push(fullB);

            const diffs = this.logger.db.prepare("SELECT * FROM backups WHERE worldname=? AND isdeleted != 1 AND time < ? AND time > ? ORDER BY time ASC;").all(this.worldname,target.time,fullB.time)
            list.push(...diffs)

        }
        list.push(target)
        return {applyList:list,target:datetext}
    }
    /**
     * @param {string} targetID 
     * @returns {{jobID:string}|void}
     */
    exportBackup(targetID) {
        const BackupInfo = this.getBackupFromID(targetID)
        
        if (!BackupInfo) {
            throw new Error("Not valid target(exportBackup)")
        }

        const jobid = this.JobManager.addJob("BackupExport")
        this.__exportBackup(jobid,BackupInfo)
        return {jobID:jobid}
    }

    /**
     * 
     * @param {string} jobid 
     * @param {BackupContent} BackupInfo 
     */
    async __exportBackup(jobid,BackupInfo) {
        try {
            const fileList = await this.getRestoreApplyList(BackupInfo.id)
            
            const exportName = `${BackupInfo.worldname}-${BackupInfo.id}-${Date.now()}`
            
            const destFolder = path.join(this.root,"temp","BackupExport")
            const tempFolderExport = path.join(destFolder,`${exportName}`)
            
            await fs.ensureDir(tempFolderExport)
            for (const targetBackup of fileList.applyList) {
                const dir = path.join(this.bpath,targetBackup.id)
                const files = await getAllFiles(dir);
                
                for (const file of files) {
                    const src = path.join(dir, file);
                    const dest = path.join(tempFolderExport, file);

                    await fs.ensureDir(path.dirname(dest));
                    await fs.copy(src, dest);
                }
            }

            const ExportDest = path.join(destFolder,`${exportName}.zip`)
            const output = fs.createWriteStream(ExportDest);

            const archive = new ZipArchive({
                zlib: { level: 6 }
            });

            await new Promise((resolve, reject) => {
                output.on("close", ()=>{
                    console.log(`バックアップ圧縮完了: ${archive.pointer()} bytes`);
                    resolve()
                });
                archive.on("error", reject);
                output.on("error", reject);

                archive.pipe(output);
                archive.directory(tempFolderExport, false);
                archive.finalize();
            });
            
            await fs.remove(tempFolderExport)
            setTimeout(async ()=>{
                await fs.remove(ExportDest)
            },this.exportedBackupRemoveTime)
            this.JobManager.endJob(jobid,false,{path:`/temp/ExportBackup/${exportName}.zip`,expire:Date.now()+this.exportedBackupRemoveTime})

        }catch(e){
            this.JobManager.endJob(jobid,true,{path:``})
            throw e
        }
    }
    async exportedBackupRemove() {
        try {
            const p = path.join(this.root,"temp","BackupExport")
            if (!await fs.pathExists(p)) return;

            const list = await fs.readdir(p)
            for (const file of list.filter((v)=>(/\.zip$/.test(v)))) {
                await fs.remove(path.join(p,file))
            }
        }catch(e) {
            throw e
        }
    }

    /**
     * 
     * @param {string} targetID 
     * @returns 
     */
    async restore(targetID) {
        try {
            await this.waitForBackupEnd()
            if (this.isrestoring) return {success:false,message:"Already running."}

            

            const applyListRes = await this.getRestoreApplyList(targetID)
            const applyList = applyListRes.applyList

            const date = new Date(applyList[0].time)

            console.log(chalk.bgGreen("StartRestore from Backups..."))
            console.log(chalk.bgGreen(`Target:${applyListRes.target}`))
            this.isrestoring = true
            this.emit("restoreStart",new Date(applyListRes.applyList[0].time))

            console.log(chalk.bgGreen(`Start:${applyList[0].id} to End:${applyList[applyList.length-1].id}`))
            const worldspath = path.join(this.BDS, "worlds");
            const restorePath = path.join(worldspath,`${this.worldname}_tmp`);
            await fs.remove(path.join(worldspath,this.worldname))


            // // 一旦消す
            // try {
            //     await fs.remove(restorePath);
            // } catch (err) {
            //     console.error("[Restore -Error] ", err && err.stack ? err.stack : err);
            // }
            
            await fs.remove(restorePath)
            await fs.ensureDir(restorePath);

            for (const backup of applyList) {
                const dir = path.join(this.bpath, backup.id);
                const files = await getAllFiles(dir);

                for (const file of files) {
                    const src = path.join(dir, file);
                    const dest = path.join(restorePath, file);

                    await fs.ensureDir(path.dirname(dest));
                    await fs.copy(src, dest);
                }
            }
            await fs.rename(restorePath,path.join(worldspath,this.worldname))
            console.log(chalk.bgGreen(`Completed Restore from Backups`))
            this.emit("restoreEnd",date)
            this.isrestoring = false
            return {success:true,message:"Restore success."}
        }catch(e){
            this.isrestoring = false
            throw new Error(e)
        }
    }
    async removeOld() {
        // 0(オフ)か負の値ならスキップ
        if (this.config.backup.autoDeleteAfterDays <= 0) return
        const safe = new Date(Date.now() - this.config.backup.autoDeleteAfterDays*24*60*60*1000)

        /**@type {BackupContent[]} */
        const deleteBackup = this.logger.db.prepare("SELECT * FROM backups WHERE worldname = ? AND isdeleted != 1 AND islocked != 1 AND isprotected != 1 AND time < ? ORDER BY time ASC;").all(this.worldname,safe.getTime())
        
        const pad = (v)=>String(v).padStart(2,"0");
        for (const backup of deleteBackup) {
            const backupPath = path.join(this.bpath,backup.id)
            const date = new Date(backup.time)
            // フラグの更新
            this.logger.db.prepare("UPDATE backups SET isdeleted = 1, deletedat = ? WHERE id = ?;").run(Date.now(),backup.id)
            this.logger.lastUpdate.backups = Date.now()
            // 消去
            await fs.remove(backupPath)
            console.log(chalk.blue(`DeleteBackup: ${backup.id}(${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())})`))
        }

    }

    async v1BackupToV2() {
        if (!await this.existV1Backups()) return;
        const v1List = await this.getV1Backups()
        let i = 0
        const yyyy_folders = []
        for (const v1 of v1List) {
            i++
            const id = v5(`${this.worldname}/${v1.slashP}`,BSM_NAMESPACE)
            const isSaved = this.getBackupFromID(id) ? true : false;
            const {date,full,fullpath} = v1
            if (!yyyy_folders.includes(new Date(date).getFullYear())) yyyy_folders.push(new Date(date).getFullYear());
            console.log(chalk.green(`Moving V1Backup ${i}(${id})/${v1List.length}`))
            if (!isSaved) this.logger.Backup(id,full,false,this.worldname,"FromV1Backups",["V1"],1,undefined,{source:"Node.js","name":"V1"},date,{fullpath});
            await fs.move(path.join(this.bpath,fullpath),path.join(this.bpath,id))
        }
        for (const yyyy of yyyy_folders) {
            await fs.remove(path.join(this.bpath,`${yyyy}`))
        }
        console.log(chalk.green(`Moved All V1Backup(${i})`))
    }

    /**
     * @param {string} target 
     */
    async lockBackup(target) {
        const targetBackup = this.getBackupFromID(target)
        if (!targetBackup) throw new Error("TargetBackup is not found");
        const targets = await this.getRestoreApplyList(targetBackup.id)
        for (const backup of targets.applyList.slice(0,-1)) {
            this.logger.db.prepare(`UPDATE backups SET isprotected=1 WHERE id = ?`).run(backup.id)
        }
        this.logger.db.prepare(`UPDATE backups SET islocked=1 WHERE id = ?`).run(targetBackup.id)
        return {success:true,targets:targets.applyList.map((v)=>v.id)}
    }

    async unLockBackup(target) {
        const targetBackup = this.getBackupFromID(target)
        if (!targetBackup) throw new Error("TargetBackup is not found");
        this.logger.db.prepare(`UPDATE backups SET islocked=0 WHERE id = ?`).run(targetBackup.id)

        if (targetBackup.isprotected === 1) return {success:true,targets:[targetBackup.id]};

        const targets = await this.getRestoreApplyList(targetBackup.id)
        /**@type {BackupContent[]} */
        const lockedBackups = []
        for (const backup of targets.applyList.slice(0,-1)) {
            if (backup.islocked) lockedBackups.push(backup) 
            this.logger.db.prepare(`UPDATE backups SET isprotected=0 WHERE id = ?`).run(backup.id)
        }

        let lockTargets = []
        for (const backup of lockedBackups) {
            const res = await this.lockBackup(backup.id)
            lockTargets = res.targets
        }

        return {success:true,targets:targets.applyList.filter((v)=>!lockTargets.includes(v.id)).map((v)=>v.id)}
    }

    /**
     * 
     * @param {"start"|"stop"|"restoreStart"|"restoreEnd"} event 
     * @param {Function} callback 
     */
    on(event, callback) {
        if (!this._events[event]) {
            this._events[event] = []
        }
        this._events[event].push(callback)
    }
    /**
     * 
     * @param {"start"|"stop"|"restoreStart"|"restoreEnd"|"init"} event 
     * @param {Function} callback 
     */
    off(event, callback) {
        if (!this._events[event]) return
        this._events[event] = this._events[event].filter(fn => fn !== callback)
    }
    /**
     * 
     * @param {"start"|"stop"|"restoreStart"|"restoreEnd"|"init"} event 
     * @param {...any} args 
     */
    emit(event, ...args) {
        if (!this._events[event]) return
        for (const fn of this._events[event]) {
            fn(...args)
        }
    }
}

export default Backup