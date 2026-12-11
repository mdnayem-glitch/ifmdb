import dns from "node:dns";
import mongoose from "mongoose";
import app from "./app";
import config from "./app/config";
import { startVideoExpiryScheduler } from "./app/schedulers/videoExpiryScheduler";

// Use public DNS so the MongoDB Atlas SRV lookup works
dns.setServers(["8.8.8.8", "1.1.1.1"]);

async function main() {
  try {
    await mongoose.connect(config.database_url as string);
    console.log("MongoDB connected");

    app.listen(config.port, () => {
      console.log(`movie mart server is running on port ${config.port}`);

      // Start video expiry scheduler (runs every hour)
      startVideoExpiryScheduler(60 * 60 * 1000);
    });
  } catch (err) {
    console.error("Server failed to start:", err);
    process.exit(1);
  }
}

main();
