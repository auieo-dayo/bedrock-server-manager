/**@import BanManager from "../ban.js" */
/**@import BDS from "../BDS.js" */
/**@import PlayerStore from "../playerList.js" */

import {formatDate,msToYMDHMS} from "../formatDate.js"


class BanAPI {
    /**
     * @param {BanManager} BanManager  
     * @param {BDS} BDS 
     * @param {PlayerStore} PlayerStore 
     */
    constructor(BanManager,BDS,PlayerStore) {
        this.BanManager = BanManager
        this.BDS = BDS
        this.PlayerStore = PlayerStore
    }
    
    /**
     * 
     * @param {string} playername 
     * @param {string|undefined} reason 
     * @param {{isdisocrd:boolean,author:string}} author 
     * @param {number|undefined} __expiredtime 期限(UNIXタイムスタンプ) 
     */
    ban(playername,reason,author,__expiredtime) {
        if (!playername || typeof author.isdisocrd !== "boolean" || !author.author) throw new Error("BAN API Validation Error");
        let expiredtime = null;
        if (typeof __expiredtime === "number" && Number.isSafeInteger(__expiredtime) && __expiredtime > 0) {
            expiredtime = __expiredtime
        }
        this.BanManager.ban(playername,reason,author,expiredtime)

        if (this.PlayerStore.players.has(playername)) {
            const BanStart = new Date()
            const BanStartText = formatDate(BanStart)
            const BanEnd = expiredtime ? new Date(expiredtime) : null
            const BanEndText = BanEnd ? msToYMDHMS(BanStart,BanEnd) : "無期限"
            const NowtoBanEndText = BanEnd ? msToYMDHMS(new Date(),BanEnd) : "無期限" 

            const message = `あなたは「§l${reason}§r」により§l${BanStartText}§rから§l${BanEndText}§rの間BANされています。解除まで:§l${NowtoBanEndText}§r`
            
            const json = JSON.stringify({"type":"kick",playername,"message":`${Buffer.from(message).toString("base64")}`}).replaceAll("\"","'").replaceAll("\\","\\\\'")
            this.BDS.sendCommand(`send "${json}"`)
        }
    }
    /**@param {string} playername  */
    isBanned(playername) {
        if (!playername) throw new Error("IsBanned API Validation Error");
        /**@type {{gamertag:string,reason:string,author:{isdisocrd:boolean,author:string},time:number,expiredtime:number} | undefined} */
        const banInfo = this.BanManager.getinfo(playername)
        const result = {...banInfo,banned:false,playername}
        if (!banInfo) return result;
        result.banned = true
        return result
    }

    list() {
        /**@type {{gamertag:string,reason:string,author:{isdisocrd:boolean,author:string},time:number,expiredtime:number}[]} */
        const banList = this.BanManager.allbanlist()
        return banList 
    }

    /**@param {string} playername  */
    pardon(playername) {
        if (!playername) throw new Error("Pardon API Validation Error");

        const result = this.BanManager.pardon(playername)
        result.success = result.delete
        return result
    }
}


export default BanAPI