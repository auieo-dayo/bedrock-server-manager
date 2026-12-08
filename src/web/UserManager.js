import crypto from "node:crypto";
import { promisify } from "node:util";
const scrypt = promisify(crypto.scrypt);

import { v4 } from "uuid";

/**@import {Logger} from "../logger.js" */
/**@import {PermissionManager} from "./permissionManager.js" */
/**@import {SessionContent} from  "./SessionManager.js" */
/**@typedef {{id:string,username:string,passwordhash:string,permissions:number,role:"owner"|"viewer",createat:number,lastloggedinat:number|null}} UserContent */

const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };
const KEYLEN = 64;

export class UserManager {
    /**
     * 
     * @param {Logger} logManager 
     * @param {PermissionManager} PermissionManager 
     */
    constructor (logManager,PermissionManager){
        this.logManager = logManager
        this.PermissionManager = PermissionManager
    }

    /**
     * @param {string} password パスワード
     */
    async hashPassword(password) {
        const salt = crypto.randomBytes(16);
        const derived = await scrypt(password, salt, KEYLEN, SCRYPT_PARAMS);
        return ["scrypt", SCRYPT_PARAMS.N, SCRYPT_PARAMS.r, SCRYPT_PARAMS.p,
            salt.toString("base64"), derived.toString("base64")].join(":");
    }
    /**
     * 
     * @param {string} password パスワード
     * @param {string} stored DBに保存されてる文字列 
     */
    async verifyPassword(password, stored) {
        try {
            const [scheme, n, r, p, saltB64, hashB64] = String(stored).split(":");
            if (scheme !== "scrypt") return false;
            const expected = Buffer.from(hashB64, "base64");
            const actual = await scrypt(password, Buffer.from(saltB64, "base64"), expected.length,
                                        { N: Number(n), r: Number(r), p: Number(p) });
            return crypto.timingSafeEqual(actual, expected);
        } catch {
            return false;
        }
    }

    isNotAssignedOwner() {
        const {count} = this.logManager.db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'owner';").get()
        return (count === 0)
    }

    /**
     * 
     * @param {string} userId 
     * @param {string} nowPass 
     * @param {string} newPass 
     */
    async changePassUser(userId,nowPass,newPass) {
        if (typeof userId !== "string" || typeof nowPass !== "string" || typeof newPass !== "string") throw new Error("changePassUser Validation Error");
        if (newPass.length < 12) throw new Error("changePassUser Validation Error");

        const userInfo = this.fetchUserFromUserID(userId)
        if (!userInfo || !await this.verifyPassword(nowPass,userInfo.passwordhash)) {
            return {success:false,reason:"ユーザーかパスワードが正しくありません。"}
        } 
        const passHash = await this.hashPassword(newPass)
        const SQL = "UPDATE users SET passwordhash = ? WHERE id = ?;"
        this.logManager.db.prepare(SQL).run(passHash,userInfo.id)
        return {success:true}
    }

    /**
     * 
     * @param {string} userId 
     * @param {string} newName 
     */
    async changeUserName(userId,newName) {
        if (typeof userId !== "string" || typeof newName !== "string") throw new Error("changeUserName Validation Error");
        if (newName.length < 8) throw new Error("changeUserName Validation Error");
        const userInfo = this.fetchUserFromUserID(userId)
        if (!userInfo) {
            return {success:false,reason:"ユーザーが見つかりません。"}
        } 
        const SQL = "UPDATE users SET username = ? WHERE id = ?;"
        this.logManager.db.prepare(SQL).run(newName,userInfo.id)
        return {success:true}
    }

    /**
     * 
     * @param {string} userId 
     * @param {string[]} __permissions
     */
    changePerm(userId,__permissions) {
        if (typeof userId !== "string") throw new Error("changePerm Validation Error");
        if (Array.isArray(__permissions)) {
            if (__permissions.some((v)=>typeof v !== "string")) {
                throw new Error("changePerm Validation Error")
            }
        } else throw new Error("changePerm Validation Error");

        const userInfo = this.fetchUserFromUserID(userId)
        if (!userInfo) return {success:false,reason:"ユーザーが見つかりません。"};

        let permissions = 0;
        for (const __perm of __permissions) {
            const perm = this.PermissionManager.permissions.find((v)=>(v.name === __perm))
            if(!perm) continue;
            permissions = this.PermissionManager.addFlag(permissions,perm.value)
        }
        const SQL = "UPDATE users SET permissions = ? WHERE id = ?;"
        this.logManager.db.prepare(SQL).run(permissions,userId)
        return {success:true}
    }

    /**
     * 
     * @param {string} userid 
     */
    deleteUser(userid) {
        const user = this.fetchUserFromUserID(userid)
        if (!user) return {success:false,reason:"ユーザーが見つかりません。"}
        if (user.role === "owner") return {success:false,reason:"Ownerは削除できません"};
        const SQL = "DELETE FROM users WHERE id = ?;"
        this.logManager.db.prepare(SQL).run(userid)
        return {success:true}
    }

    /**
     * 
     * @param {string} userId 
     */
    loggedinDeveices(userId) {
        const user = this.fetchUserFromUserID(userId)
        if (!user) return {success:false,reason:"ユーザーが見つかりません。"};
        
        /**@type {SessionContent[]} */
        const sessions = this.logManager.db.prepare("SELECT * FROM sessions WHERE user_id = ? AND expiresat > ?;").all(userId,Date.now())
        return {success:true,sessions}
    }

    /**
     * 
     * @param {"owner"|"viewer"} role 
     * @param {string} username 
     * @param {string} password 
     * @param {string[]} __permissions
     */
    async addUser(role,username,password,__permissions) {
        if (typeof username !== "string" || typeof password !== "string" || !["owner","viewer"].includes(role)) throw new Error("addUser Validation Error");
        if (username.length < 8 || password.length < 12) throw new Error("addUser Validation Error");
        if (Array.isArray(__permissions)) {
            if (__permissions.some((v)=>typeof v !== "string")) {
                throw new Error("addUser Validation Error")
            }
        } else throw new Error("addUser Validation Error");

        let permissions = 0;
        for (const __perm of __permissions) {
            const perm = this.PermissionManager.permissions.find((v)=>(v.name === __perm))
            if(!perm) continue;
            permissions = this.PermissionManager.addFlag(permissions,perm.value)
        }

        const passHash = await this.hashPassword(password)
        const userid = v4()
        const SQL = `INSERT INTO users (id,username,passwordhash,role,createat,permissions) VALUES (?,?,?,?,?,?);` 
        this.logManager.db.prepare(SQL).run(userid,username,passHash,role,Date.now(),permissions)
        return {permissions}
    }

    fetchUserFromUsername(username) {
        if (typeof username !== "string") throw new Error("fetchUserFromUsername Validation Error");
        /**@type {UserContent | undefined} */
        const result = this.logManager.db.prepare("SELECT * FROM users WHERE username = ?;").get(username)
        return result
    }
    fetchUserFromUserID(userId) {
        if (typeof userId !== "string") throw new Error("fetchUserFromUserID Validation Error");
        /**@type {UserContent | undefined} */
        const result = this.logManager.db.prepare("SELECT * FROM users WHERE id = ?;").get(userId)
        return result
    }
    userList() {
        /**@type {UserContent[] | undefined[]} */
        const result = this.logManager.db.prepare("SELECT * FROM users;").all()
        return result
    }
}