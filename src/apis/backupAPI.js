/**@import JobManager from "../jobManagaer.js" */
/**@import BDSManager from "../BDS.js" */
/**@import PlayerStore from "../playerList.js" */
/**@import BackupManager from "../backup.js" */



class BackupAPI {
    /**
     * 
     * @param {BackupManager} BackupManager 
     * @param {JobManager} JobManager
     * @param {PlayerStore} PlayerStore
     * @param {BDSManager} BDSManager 
     */
    constructor(BackupManager,JobManager,BDSManager,PlayerStore) {
        this.BackupManager = BackupManager
        this.JobManager = JobManager
        this.BDSManager = BDSManager
        this.PlayerStore = PlayerStore
    }

    /**
     * 
     * @param {boolean|undefined} fullBackup
     * @param {string|undefined} reason  
     */
    backup(fullBackup=false,reason) {
        const jobID = this.JobManager.addJob("Backup");
        (async()=> {
            try {
                const list = await this.BackupManager.waitForPreparationsComplete(this.BDSManager)
                this.JobManager.middleJob(jobID,false,"PreparationsComplete")
                await this.BackupManager.backup(list,fullBackup,true,this.PlayerStore,this.BDSManager,reason ? reason : "fromAPI")
                this.JobManager.endJob(jobID,false,{fullBackup,reason:reason?reason:"fromAPI"})
            } catch(e) {
                this.JobManager.endJob(jobID,true,e)
                throw e
            }
        })()
        return {jobID}
    }

    /**
     * 
     * @param {number} target 
     */
    export(target) {
        if (!target) throw new Error("BackupExport API Validation Error");
        const res = this.BackupManager.exportBackup(target)
        return res
    }
    
    /**
     * 
     * @param {number} target 
     */
    restore(target) {
        if (!target) throw new Error("BackupRestore API Validation Error");
        const jobID = this.JobManager.addJob("Restore");
        
        (async()=>{
            try {
                
                await new Promise(async(resolve,reject)=>{
                    this.JobManager.middleJob(jobID,false,"FullBackuping...")
                    const listForBackup = await this.BackupManager.waitForPreparationsComplete(this.BDSManager)
                    await this.BackupManager.backup(listForBackup,true,true,this.PlayerStore,this.BDSManager,`Restore(${jobID})`)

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
                const result = await this.BackupManager.restore(target)
                this.BDSManager.restart()

                this.JobManager.endJob(jobID,false,result,"End of Restore")

            } catch(e) {
                this.JobManager.endJob(jobID,true,e)
            }
        })()
        return {jobID}
    }

    async list(isInculudeAllBackups=false) {
        const {data} = await this.BackupManager.getlist("",isInculudeAllBackups);
        return data
    }

}

export default BackupAPI
