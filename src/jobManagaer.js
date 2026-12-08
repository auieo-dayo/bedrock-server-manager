import { v7 } from "uuid"
import { Types as LoggerType } from "./logger.js"
/**@import {Logger} from "./logger.js" */

/**@typedef {"endJob"|"middleJob"} Event */
/**@typedef {{id:string,type:string,state:number,result:string,message:string,createat:number,lastupdateat:number}|undefined} JobContent */
/**@typedef {{id:string,type:string,state:number,result:object,message:string,createat:number,lastupdateat:number}|undefined} ParsedJobContent */

class jobManager {
    /**
     * 
     * @param {Logger} Logger 
     */
    constructor(Logger) {
        this.logger = Logger
        this._events = {
            endJob: []
        }
    }
    
    /**
     * @param {"ExportBackup"|"GetPlayerInfo"|"Backup"|"Restore"|"Update"|"Restart"} jobType 
     */
    addJob(jobType) {
        const jobid = v7()
        this.logger.Jobs(jobid,jobType)
        return jobid
    }

    /**
     * @param {string} jobid
     * @param {boolean} isfailed
     * @param {string} message   
     */
    middleJob(jobid,isfailed,message) {
        const job = this.getJob(jobid)
        if (!job) return undefined;
        const state = isfailed ? LoggerType.jobs.state.Failed : LoggerType.jobs.state.Running;
        this.logger.db.prepare("UPDATE jobs SET state = ?, message = ?, lastupdateat = ? WHERE id = ?;").run(state,message,Date.now(),jobid)
        this.logger.lastUpdate.jobs = Date.now()
        this.emit("middleJob",jobid,isfailed,{},message)
        return job
    }
    /**
     * @param {string} jobid
     * @param {boolean} isfailed
     * @param {object} result   
     * @param {string} __message 
     */
    endJob(jobid,isfailed,result,__message) {
        const job = this.getJob(jobid)
        if (!job) return undefined;
        const message = typeof __message === "string" ? __message : job.message
        const state = isfailed ? LoggerType.jobs.state.Failed : LoggerType.jobs.state.Ended;
        this.logger.db.prepare("UPDATE jobs SET state = ?, message = ?, lastupdateat = ?, result = ? WHERE id = ?;").run(state,message,Date.now(),JSON.stringify(result),jobid)
        this.logger.lastUpdate.jobs = Date.now()
        this.emit("endJob",jobid,isfailed,result,message)
        return job
    }
    /**
     * @param {string} jobid 
     */
    getJob(jobid) {
        /**@type {JobContent} */
        const job = this.logger.db.prepare("SELECT * FROM jobs WHERE id = ?;").get(jobid)
        return job
    }

    /**
     * 
     * @param {Event} event 
     * @param {(jobid:string,isfailed:boolean,result:any)=>void} callback 
     */

    once(event, callback) {
        // 1回実行されたら自身を解除するラッパー関数を作る
        const wrapper = (...args) => {
            this.off(event, wrapper);
            callback(...args);
        };

        // 通常のonにラッパー関数を登録する
        this.on(event, wrapper);
    }

    /**
     * 
     * @param {Event} event 
     * @param {(jobid:string,isfailed:boolean,result:any)=>void} callback 
     */
    on(event, callback) {
        if (!this._events[event]) {
            this._events[event] = []
        }
        this._events[event].push(callback)
    }
    /**
     * 
     * @param {Event} event 
     * @param {Function} callback 
     */
    off(event, callback) {
        if (!this._events[event]) return
        this._events[event] = this._events[event].filter(fn => fn !== callback)
    }
    /**
     * 
     * @param {Event} event
     * @param {string} jobid 
     * @param {boolean} isfailed
     * @param {any} result  
     * @param {string} message 
     */
    emit(event,jobid,isfailed,result,message) {
        if (!this._events[event]) return
        for (const fn of this._events[event]) {
            fn(jobid,isfailed,result,message)
        }
    }
}

export default jobManager