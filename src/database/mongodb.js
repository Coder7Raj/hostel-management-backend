import { GridFSBucket, MongoClient } from "mongodb";

import { env } from "../config/env.js";

let mongoClient;
let mongoDatabase;
let gridFSBucket;

export async function connectMongoDB() {
  mongoClient = new MongoClient(env.MONGODB_URI, {
    maxPoolSize: 10,
    minPoolSize: 0,
    serverSelectionTimeoutMS: 5000,
  });

  await mongoClient.connect();

  mongoDatabase = mongoClient.db(env.MONGODB_DATABASE);

  // Verify MongoDB is responding.
  await mongoDatabase.command({ ping: 1 });

  // Initialize the GridFS bucket.
  gridFSBucket = new GridFSBucket(mongoDatabase, {
    bucketName: env.MONGODB_BUCKET,
  });

  console.log("MongoDB connected successfully.");
  console.log(`GridFS bucket: ${env.MONGODB_BUCKET}`);
}

export function getMongoDatabase() {
  if (!mongoDatabase) {
    throw new Error("MongoDB is not connected.");
  }

  return mongoDatabase;
}

export function getGridFSBucket() {
  if (!gridFSBucket) {
    throw new Error("GridFS is not initialized.");
  }

  return gridFSBucket;
}

export async function checkMongoDB() {
  if (!mongoDatabase) {
    throw new Error("MongoDB is not connected.");
  }

  await mongoDatabase.command({ ping: 1 });

  return true;
}

export async function disconnectMongoDB() {
  if (mongoClient) {
    await mongoClient.close();

    mongoClient = undefined;
    mongoDatabase = undefined;
    gridFSBucket = undefined;

    console.log("MongoDB disconnected.");
  }
}
