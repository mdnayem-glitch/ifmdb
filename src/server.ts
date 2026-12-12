import dns from "node:dns";
import http from "node:http";
import mongoose from "mongoose";
import app from "./app";
import config from "./app/config";
import {
  startVideoExpiryScheduler,
  stopVideoExpiryScheduler,
} from "./app/schedulers/videoExpiryScheduler";

// Use public DNS so the MongoDB Atlas SRV lookup works
dns.setServers(["8.8.8.8", "1.1.1.1"]);

// Only run background schedulers on primary process (PM2 instance 0 or standalone)
const isPrimaryWorker =
  !process.env.NODE_APP_INSTANCE || process.env.NODE_APP_INSTANCE === "0";

let server: http.Server | null = null;
let isShuttingDown = false;

async function shutdown(signal: string) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`[${signal}] Graceful shutdown started...`);
  stopVideoExpiryScheduler();

  const forceExitTimer = setTimeout(() => {
    console.error("Forced shutdown after timeout");
    process.exit(1);
  }, 15000);
  forceExitTimer.unref();

  try {
    if (server) {
      await new Promise<void>((resolve) => {
        server!.close(() => resolve());
      });
    }
    await mongoose.disconnect();
    console.log("Server and MongoDB connections closed cleanly");
    process.exit(0);
  } catch (err) {
    console.error("Error during shutdown:", err);
    process.exit(1);
  }
}

async function main() {
  try {
    await mongoose.connect(config.database_url as string, {
      maxPoolSize: config.mongo_max_pool,
      minPoolSize: config.mongo_min_pool,
      maxIdleTimeMS: 60000,
      serverSelectionTimeoutMS: 8000,
      socketTimeoutMS: 45000,
      compressors: ["zlib"],
      autoIndex: config.mongo_auto_index,
      retryWrites: true,
      retryReads: true,
    });
    console.log(
      `MongoDB connected (pool=${config.mongo_min_pool}-${config.mongo_max_pool}, autoIndex=${config.mongo_auto_index})`,
    );

    server = app.listen(config.port, () => {
      console.log(`movie mart server is running on port ${config.port}`);

      // Signal PM2 ready when wait_ready is enabled
      if (typeof process.send === "function") {
        process.send("ready");
      }

      // Start video expiry scheduler (runs every hour, primary worker only)
      if (isPrimaryWorker) {
        startVideoExpiryScheduler(60 * 60 * 1000);
      }
    });

    // Align keep-alive timeouts above reverse proxies (nginx / Cloudflare default 60s)
    server.keepAliveTimeout = 65000;
    server.headersTimeout = 66000;

    process.on("SIGTERM", () => shutdown("SIGTERM"));
    process.on("SIGINT", () => shutdown("SIGINT"));
  } catch (err) {
    console.error("Server failed to start:", err);
    process.exit(1);
  }
}

main();
