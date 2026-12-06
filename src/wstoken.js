import { v4 } from "uuid"
/**@import { ERequestUserContent } from "../main.js" */

class wstoken {
    constructor(tokentimeout=60000) {
        this.timeout = tokentimeout
        this.tokens = new Map()
    }
    /**
     * 
     * @param {ERequestUserContent} user 
     * @returns 
     */
    gettoken(user) {
        const token = v4()

        const id = setTimeout(()=>{
            this.tokens.delete(token)
        },this.timeout)

        this.tokens.set(token,{id,user})
        
        return token
    }

    use(token) {
        if (!this.tokens.has(token)) return {passed:false,token}
        /**@type {{id:number,user:ERequestUserContent}} */
        const {id,user} = this.tokens.get(token)
        clearTimeout(id)
        this.tokens.delete(token)
        return {passed:true,token,user}
    }
}

export default wstoken;