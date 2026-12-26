import { PrismaClient } from "@prisma/client";

export const prisma = new PrismaClient({
  log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
});

export async function connectPostgres() {
  await prisma.$connect();

  // Verify the database is actually responding.
  await prisma.$queryRaw`SELECT 1`;

  console.log("PostgreSQL connected successfully.");
}

export async function checkPostgres() {
  await prisma.$queryRaw`SELECT 1`;

  return true;
}

export async function disconnectPostgres() {
  await prisma.$disconnect();

  console.log("PostgreSQL disconnected.");
}
