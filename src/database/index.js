import { connectPostgres, disconnectPostgres } from "./prisma.js";

import { connectMongoDB, disconnectMongoDB } from "./mongodb.js";

export async function connectDatabases() {
  console.log("Connecting to databases...");

  try {
    await connectPostgres();
    await connectMongoDB();

    console.log("All databases connected successfully.");
  } catch (error) {
    console.error("Database connection failed:", error.message);

    await disconnectDatabases();

    throw error;
  }
}

export async function disconnectDatabases() {
  const results = await Promise.allSettled([
    disconnectPostgres(),
    disconnectMongoDB(),
  ]);

  for (const result of results) {
    if (result.status === "rejected") {
      console.error("Database disconnection error:", result.reason?.message);
    }
  }
}
