/**@import { ERequestUserContent } from "../../main.js" */
/**@import { Request, Response, NextFunction } from "express" */

/**@type {{name:string,bit:number,description:string}[]} */
export const permission = [
    // 閲覧系
    {name:"VIEW_SERVER_INFO",bit:0,description:"サーバーの状態の閲覧"},
    {name:"VIEW_LOGS",bit:1,description:"サーバーログの閲覧"},
    {name:"VIEW_CONSOLE",bit:2,description:"リアルタイムサーバーログの閲覧"},
    {name:"VIEW_PLAYERS",bit:3,description:"プレイヤー関連情報の閲覧"},
    {name:"VIEW_BANS",bit:4,description:"BAN済みリストの閲覧"},
    {name:"VIEW_BACKUPS",bit:5,description:"バックアップ情報の閲覧"},
    {name:"VIEW_BLOCKEVENTS",bit:6,description:"ブロックイベントの閲覧"},
    {name:"VIEW_JOBS",bit:7,description:"ジョブリストとジョブの詳細を閲覧"},
    // 8-15は予備
    
    // バックアップの操作系
    {name:"CREATE_BACKUP",bit:16,description:"バックアップの実行"},
    {name:"EXPORT_BACKUP",bit:17,description:"バックアップのエクスポート実行と取得"},
    {name:"RESTORE_BACKUP",bit:18,description:"バックアップからの復元を実行"},
    // 19 - DELETE_BACKUP用
    {name:"LOCK_BACKUP",bit:20,description:"バックアップの保護を実行"},
    // 21-23は予備

    // プレイヤーの管理系
    {name:"BAN_PLAYER",bit:24,description:"プレイヤーをBAN"},
    {name:"PARDON_PLAYER",bit:25,description:"プレイヤーBANを解除"},
    // 26-31は予備

    // サーバー操作系
    {name:"SEND_COMMAND",bit:32,description:"コマンドを実行"},
    // {name:"RESTART_SERVER",bit:33,description:"サーバー再起動を実行"},
    // ↑実装予定
    {name:"FORCE_RESTART",bit:34,description:"サーバーを強制再起動"},
    {name:"UPDATE_SERVER",bit:35,description:"サーバーアップデートを実行"},
    {name:"DB_MAINTENANCE",bit:36,description:"DB関連の操作を実行"},
    // 37 - 設定をWebから変更できるようにしたとき用
    // 38-39は予備
]

export class PermissionManager {
    constructor() {
        this.permissions = permission.map(p => ({ ...p, value: 2 ** p.bit }));
    }

    hasFlag(flags,flag) {return (BigInt(flags) & BigInt(flag)) !== 0n}
    addFlag(flags, flag) {return Number(BigInt(flags) | BigInt(flag))}
    removeFlag(flags, flag) {return Number(BigInt(flags) & ~BigInt(flag))}

    toFlagNames(value) {
        return this.permissions
            .filter(p => this.hasFlag(value, p.value))
            .map(p => p.name);
    }

    /**
     * 
     * @param {ERequestUserContent} user 
     * @param {string} flagName 
     */
    can(user,flagName){
        const flag = this.permissions.find((v)=>v.name === flagName)
        if (user.role === "owner") return {isAllowed:true,flag};
        if (!flag) return {isAllowed:false,flag}
        return {isAllowed:this.hasFlag(user.permissions,flag.value),flag}
    }
    canAny(user,flags) {return flags.some(f => this.can(user, f).isAllowed)}

    /**
     * 
     * @param {string} flagName 
     */
    require(flagName) {
        /**
         * 
         * @param {Request} req 
         * @param {Response} res 
         * @param {NextFunction} next 
         */
        const result = (req,res,next)=>{
            /**@type {ERequestUserContent} */
            const user = req.user
            const result = this.can(user,flagName)
            if (result.isAllowed) {
                next()
            } else return res.status(403).send({message:"この操作を行う権限がありません。",required:result.flag.name})
        }
        return result
    }

    requireRole(roleName) {
        /**
         * 
         * @param {Request} req 
         * @param {Response} res 
         * @param {NextFunction} next 
         */
        const result = (req,res,next)=>{
            /**@type {ERequestUserContent} */
            const user = req.user
            if (user.role === roleName) {
                next()
            } else return res.status(403).send({message:"この操作を行う権限がありません。",requiredRole:roleName})
        }
        return result
    }
}