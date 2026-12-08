import crypto from "node:crypto";

/**@import {Logger} "../logger.js" */
/**@typedef {{sessionhash:string,user_id:string,createat:number,expiresat:number,useragent:string,ipaddress:string}} SessionContent */

export class SessionManager {
    /**
     * 
     * @param {Logger} logManager 
     */
    constructor(logManager) {
        this.logManager = logManager
        this.expiresTime = 30 *1000*60*60*24
    }

    /**
     * 
     * @param {string} userId これは内部用のやつ
     * @param {string} userAgent 
     * @param {string} ipAddress 
     */
    create(userId,userAgent,ipAddress) {
        if (typeof userId !== "string" || typeof userAgent !== "string") throw new Error("Create Session Validation Error");
        const token = crypto.randomBytes(32).toString("base64url")
        const sessionhash = crypto.createHash("sha256").update(token).digest("hex");
        
        const SQL = "INSERT INTO sessions (sessionhash,user_id,createat,expiresat,useragent,ipaddress) VALUES (?,?,?,?,?,?)"
        this.logManager.db.prepare(SQL).run(sessionhash,userId,Date.now(),Date.now()+this.expiresTime,userAgent,ipAddress)
        return {token}
    }

    verify(token) {
        if (typeof token !== "string" ) return {isValid:false,type:"NotFound"};
        const sessionhash = crypto.createHash("sha256").update(token).digest("hex");
        const SQL = "SELECT * FROM sessions WHERE sessionhash=?;"
        /**@type {SessionContent|undefined} */
        const result = this.logManager.db.prepare(SQL).get(sessionhash)
        
        if (result) {

            if ((result.expiresat - Date.now()) >= 0) {
                return {isValid:true,user_id:result.user_id,sessionhash,token}
            } else {
                this.logManager.db.prepare("DELETE FROM sessions WHERE sessionhash=?;").run(sessionhash)
                return {isValid:false,type:"ExpiredToken"}
            }
        
        } else return {isValid:false,type:"NotFound"}
        
    }

    destroy(token) {
        const sessionhash = crypto.createHash("sha256").update(token).digest("hex");
        this.logManager.db.prepare("DELETE FROM sessions WHERE sessionhash=?;").run(sessionhash)
    }

    destroyAll(userId) {
        /**@type {{count:number}} */
        const {count} = this.logManager.db.prepare("SELECT COUNT(*) AS count FROM sessions WHERE user_id = ?;").get(userId)
        this.logManager.db.prepare("DELETE FROM sessions WHERE user_id = ?;").run(userId)
        return {destroyedTokens:count}
    }

    cleanup() {
        /**@type {{count:number}} */
        const {count} = this.logManager.db.prepare("SELECT COUNT(*) AS count FROM sessions WHERE expiresat <= ?;").get(Date.now())
        this.logManager.db.prepare("DELETE FROM sessions WHERE expiresat <= ?;").run(Date.now())
        return {cleaned: count}
    }
}