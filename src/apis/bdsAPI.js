/**@import BDSManager from "../BDS.js" */
/**@import ConfigManager from "../config.js" */
/**@import JobManager from "../jobManagaer.js" */
/**@import fetchBDS from "../fetchBDS.js" */


class bdsAPI {
    /**
     * 
     * @param {BDSManager} BDSManager 
     * @param {ConfigManager} configManager 
     * @param {JobManager} JobManager 
     * @param {fetchBDS} fetchBDS
     * @param {{syncEnv:Function,setModuleConfig:Function,addon_copy:Function}} utils   
     */
    constructor(BDSManager,configManager,JobManager,fetchBDS,utils) {
        this.BDSManager = BDSManager
        this.configManager = configManager
        this.JobManager = JobManager
        this.fetchBDS = fetchBDS
        this.utils = utils
    }

    forceRestart() {
        if (this.BDSManager.started) {
            this.BDSManager.bds.once("close",()=>{
                this.BDSManager.restart()
            })
            this.BDSManager.forceExit("SIGKILL")
        } else {
            this.BDSManager.restart()
        }
    }

    Restart() {
        const jobId = this.JobManager.addJob("Restart");

        (async()=>{

            const onStartBDS = ()=>{
                this.BDSManager.off("started",onStartBDS)
                clearTimeout(id)
                this.JobManager.endJob(jobId,false,{},"Started BDS")
            }
            this.BDSManager.on("started",onStartBDS)


            if (!this.BDSManager.started) {
                this.JobManager.middleJob(jobId,false,"Restarting...")
                return this.BDSManager.restart()
            }

            const id = setTimeout(()=>{
                this.BDSManager.bds.off("close",onCloseBDS)
                this.BDSManager.off("started",onStartBDS)
                this.JobManager.endJob(jobId,true,{message:"Timeouted"},"timeouted.")
                throw new Error("ServerRestart Timeout")
            },1000*60*3)

            const onCloseBDS = ()=>{
                this.BDSManager.bds.off("close",onCloseBDS)
                this.BDSManager.restart()
                this.JobManager.middleJob(jobId,false,"Restarting...")
            }
            this.BDSManager.bds.on("close",onCloseBDS)

            this.BDSManager.exit()
        })()
        return {jobId}
    }

    async CheckUpdate() {
        const result = {updatable:false,version:this.BDSManager.BDSver,latestVersion:null}
        const latestVersionList = await this.fetchBDS.getLatestVersion()
        const latestVersion = latestVersionList[this.fetchBDS.getRunningOS()][`${this.configManager.update.Minecraft.isPreview?"Preview":"Release"}`].version
        result.latestVersion = latestVersion
        if (this.BDSManager.BDSver !== latestVersion) {
            result.updatable = true
        }
        return result
    }

    update() {
        const jobID = this.JobManager.addJob("Update");

        (async()=>{
            try {
                if (this.fetchBDS.updating) {
                    this.JobManager.endJob(jobID,false,{version:this.BDSManager.BDSver},"update is already in progress.")
                    return
                }
                const updateInfo = await this.CheckUpdate()
                this.JobManager.middleJob(jobID,false,"FetchedVersionList")
                
                if (!updateInfo.updatable) {
                    this.JobManager.endJob(jobID,false,{version:updateInfo.latestVersion},"Not Updatable")
                    return
                }
                
                this.JobManager.middleJob(jobID,false,"ExitingBDS")

                const onClose = async() =>{
                    try {
                        this.JobManager.middleJob(jobID,false,"Fetch and Extracting BDS")
                        
                        this.BDSManager.off("close",onClose)
                        await this.fetchBDS.fetchBDS(this.configManager.update.Minecraft.isPreview,this.fetchBDS.getRunningOS(),await this.fetchBDS.getLatestVersion())
                        
                        this.JobManager.middleJob(jobID,false,"Init BDS")
                        await this.utils.syncEnv()
                        await this.utils.setModuleConfig()
                        await this.utils.addon_copy()


                        this.BDSManager.restart()
                        this.JobManager.endJob(jobID,false,{version:updateInfo.latestVersion},"Restarting BDS")
                    } catch(e) {
                        this.JobManager.endJob(jobID,true,e)
                        throw e
                    }
                }
                this.BDSManager.on("close",onClose)
                this.BDSManager.exit()
            } catch(e) {
                this.JobManager.endJob(jobID,true,e)
            }
        })()
        return {jobID}
    }
    
}

export default bdsAPI