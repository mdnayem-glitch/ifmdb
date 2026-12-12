"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_dns_1 = __importDefault(require("node:dns"));
const mongoose_1 = __importDefault(require("mongoose"));
const app_1 = __importDefault(require("./app"));
const config_1 = __importDefault(require("./app/config"));
const videoExpiryScheduler_1 = require("./app/schedulers/videoExpiryScheduler");
// Use public DNS so the MongoDB Atlas SRV lookup works
node_dns_1.default.setServers(["8.8.8.8", "1.1.1.1"]);
// Only run background schedulers on primary process (PM2 instance 0 or standalone)
const isPrimaryWorker = !process.env.NODE_APP_INSTANCE || process.env.NODE_APP_INSTANCE === "0";
let server = null;
let isShuttingDown = false;
function shutdown(signal) {
    return __awaiter(this, void 0, void 0, function* () {
        if (isShuttingDown)
            return;
        isShuttingDown = true;
        console.log(`[${signal}] Graceful shutdown started...`);
        (0, videoExpiryScheduler_1.stopVideoExpiryScheduler)();
        const forceExitTimer = setTimeout(() => {
            console.error("Forced shutdown after timeout");
            process.exit(1);
        }, 15000);
        forceExitTimer.unref();
        try {
            if (server) {
                yield new Promise((resolve) => {
                    server.close(() => resolve());
                });
            }
            yield mongoose_1.default.disconnect();
            console.log("Server and MongoDB connections closed cleanly");
            process.exit(0);
        }
        catch (err) {
            console.error("Error during shutdown:", err);
            process.exit(1);
        }
    });
}
function main() {
    return __awaiter(this, void 0, void 0, function* () {
        try {
            yield mongoose_1.default.connect(config_1.default.database_url, {
                maxPoolSize: config_1.default.mongo_max_pool,
                minPoolSize: config_1.default.mongo_min_pool,
                maxIdleTimeMS: 60000,
                serverSelectionTimeoutMS: 8000,
                socketTimeoutMS: 45000,
                compressors: ["zlib"],
                autoIndex: config_1.default.mongo_auto_index,
                retryWrites: true,
                retryReads: true,
            });
            console.log(`MongoDB connected (pool=${config_1.default.mongo_min_pool}-${config_1.default.mongo_max_pool}, autoIndex=${config_1.default.mongo_auto_index})`);
            server = app_1.default.listen(config_1.default.port, () => {
                console.log(`movie mart server is running on port ${config_1.default.port}`);
                // Signal PM2 ready when wait_ready is enabled
                if (typeof process.send === "function") {
                    process.send("ready");
                }
                // Start video expiry scheduler (runs every hour, primary worker only)
                if (isPrimaryWorker) {
                    (0, videoExpiryScheduler_1.startVideoExpiryScheduler)(60 * 60 * 1000);
                }
            });
            // Align keep-alive timeouts above reverse proxies (nginx / Cloudflare default 60s)
            server.keepAliveTimeout = 65000;
            server.headersTimeout = 66000;
            process.on("SIGTERM", () => shutdown("SIGTERM"));
            process.on("SIGINT", () => shutdown("SIGINT"));
        }
        catch (err) {
            console.error("Server failed to start:", err);
            process.exit(1);
        }
    });
}
main();
