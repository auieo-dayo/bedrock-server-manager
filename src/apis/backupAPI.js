/**@import JobManager from "../jobManagaer.js" */
/**@import BDSManager from "../BDS.js" */
/**@import PlayerStore from "../playerList.js" */
/**@import BackupManager from "../backup.js" */
/**@import { Logger } from "../logger.js" */

/**@import { BackupContent } from "../backup.js" */


class BackupAPI {
    /**
     * 
     * @param {BackupManager} BackupManager 
     * @param {JobManager} JobManager
     * @param {PlayerStore} PlayerStore
     * @param {BDSManager} BDSManager 
     * @param {Logger} LogManager 
     */
    constructor(BackupManager,JobManager,BDSManager,PlayerStore,LogManager) {
        this.BackupManager = BackupManager
        this.JobManager = JobManager
        this.BDSManager = BDSManager
        this.PlayerStore = PlayerStore
        this.LogManager = LogManager
    }

    /**
     * 
     * @param {boolean|undefined} fullBackup
     * @param {string|undefined} reason  
     * @param {{source:"Minecraft"|"Discord"|"LeavePlayer"|"Node.js",name:string|undefined}|null} __author
     * @param {string[]} tags
     * @param {boolean} allowSkip 
     */
    backup(fullBackup=false,allowSkip=false,reason,__author=null,tags=[]) {
        const jobID = this.JobManager.addJob("Backup");
        (async()=> {
            try {
                const list = await this.BackupManager.waitForPreparationsComplete(this.BDSManager)
                this.JobManager.middleJob(jobID,false,"PreparationsComplete")
                await this.BackupManager.backup(list,fullBackup,allowSkip?false:true,this.PlayerStore,this.BDSManager,reason ? reason : "fromAPI",__author,tags)
                let author = {}
                if (typeof __author === "object") author = __author
                this.JobManager.endJob(jobID,false,{fullBackup,reason:reason?reason:"fromAPI",author},"EndBackup")
            } catch(e) {
                this.JobManager.endJob(jobID,true,e,"Error Backup")
                throw e
            }
        })()
        return {jobID}
    }

    /**
     * 
     * @param {string} target 
     */
    export(target) {
        if (!target) throw new Error("BackupExport API Validation Error");
        const res = this.BackupManager.exportBackup(target)
        return res
    }
    
    /**
     * 
     * @param {string} targetID 
     */
    restore(targetID) {
        if (!targetID) throw new Error("BackupRestore API Validation Error");
        const jobID = this.JobManager.addJob("Restore");
        
        (async()=>{
            try {
                this.JobManager.middleJob(jobID,false,"FullBackuping...")
                const listForBackup = await this.BackupManager.waitForPreparationsComplete(this.BDSManager)
                await this.BackupManager.backup(listForBackup,true,true,this.PlayerStore,this.BDSManager,`Restore(${jobID})`,{source:"Node.js",name:"RestoreAPI"},["restore"])

                await new Promise(async(resolve,reject)=>{
                    const id = setTimeout(()=>{
                        this.BDSManager.off("close", onClose);
                        reject(new Error("BDS Exiting Timeout"));
                    },1000*60)

                    const onClose = () => {
                        clearTimeout(id);
                        this.BDSManager.off("close", onClose);
                        resolve();
                    };
                    this.BDSManager.on("close", onClose);
                    this.JobManager.middleJob(jobID,false,"Exiting BDS...")
                    this.BDSManager.exit();
                })

                this.JobManager.middleJob(jobID,false,"Restoring...")
                const result = await this.BackupManager.restore(targetID)
                this.BDSManager.restart()

                this.JobManager.endJob(jobID,false,result,"End of Restore")

            } catch(e) {
                this.JobManager.endJob(jobID,true,e)
                throw e
            }
        })()
        return {jobID}
    }

    async list(isInculudeAllBackups=false,isInculudeDeletedBackups=false) {
        const conditions = []
        const params = []

        if (!isInculudeAllBackups) {
            const todayStart = new Date()
            todayStart.setHours(0,0,0,0)
            const todayEnd = new Date()
            todayEnd.setHours(23,59,59,999)
            conditions.push("time BETWEEN ? AND ?")
            params.push(todayStart.getTime(),todayEnd.getTime())
        }

        if (!isInculudeDeletedBackups) {
            conditions.push("isdeleted != ?")
            params.push("1")
        }
        /**@type {BackupContent[]} */
        const result = this.LogManager.db.prepare(`SELECT * FROM backups ${conditions[0] ?"WHERE ":""} ${conditions.join(" AND ")} ORDER BY time DESC;`).all(...params)
        return result
    }

}

export default BackupAPI
