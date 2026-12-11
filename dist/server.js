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
function main() {
    return __awaiter(this, void 0, void 0, function* () {
        try {
            yield mongoose_1.default.connect(config_1.default.database_url);
            console.log("MongoDB connected");
            app_1.default.listen(config_1.default.port, () => {
                console.log(`movie mart server is running on port ${config_1.default.port}`);
                // Start video expiry scheduler (runs every hour)
                (0, videoExpiryScheduler_1.startVideoExpiryScheduler)(60 * 60 * 1000);
            });
        }
        catch (err) {
            console.error("Server failed to start:", err);
            process.exit(1);
        }
    });
}
main();
