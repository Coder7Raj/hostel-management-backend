import app from "./app.js";
import { env } from "./config/env.js";

import { connectDatabases, disconnectDatabases } from "./database/index.js";

let server;
let isShuttingDown = false;

async function startServer() {
  try {
    // Connect to PostgreSQL and MongoDB first.
    await connectDatabases();

    server = app.listen(env.PORT, () => {
      console.log("------------------------------------");
      console.log("Hostel Management API started");
      console.log(`Environment: ${env.NODE_ENV}`);
      console.log(`Port: ${env.PORT}`);
      console.log("------------------------------------");
    });
  } catch (error) {
    console.error("Server startup failed:", error.message);
    process.exitCode = 1;
  }
}

async function shutdown(signal) {
  if (isShuttingDown) return;

  isShuttingDown = true;

  console.log(`${signal} received. Shutting down...`);

  try {
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((error) => {
          if (error) reject(error);
          else resolve();
        });
      });
    }

    await disconnectDatabases();

    console.log("Application shutdown completed.");
    process.exit(0);
  } catch (error) {
    console.error("Shutdown error:", error.message);
    process.exit(1);
  }
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

startServer();
