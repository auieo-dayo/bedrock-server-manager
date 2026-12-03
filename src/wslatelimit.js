
class limit {
    constructor(windowMs=60000,maxReq=5) {
        this.requests = new Map();
        this.ms = windowMs
        this.maxreq = maxReq

        setInterval(()=>{
            for (const [ip,timestamp] of this.requests.entries()) {
                if (Date.now() - timestamp.at(-1) > this.ms) this.requests.delete(ip)
            }
        },1000*60*10)
    }
    limit(req,socket) {
        const ip = req.socket.remoteAddress;
        const now = Date.now();

        if (!this.requests.has(ip)) {
            this.requests.set(ip, []);
        }

        const timestamps = this.requests.get(ip).filter(t => now - t < this.ms);
        timestamps.push(now);
        this.requests.set(ip, timestamps);

        if (timestamps.length > this.maxreq) {
            socket.write("HTTP/1.1 429 Too Many this.requests\r\n\r\n");
            socket.destroy();
            return false;
        }
        return true;

    }
}

export default limit