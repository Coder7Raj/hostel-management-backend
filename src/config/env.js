import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),

  PORT: z.coerce.number().int().positive().default(5000),

  DATABASE_URL: z.string().url(),

  MONGODB_URI: z.string().url(),

  MONGODB_DATABASE: z.string().min(1),

  MONGODB_BUCKET: z.string().min(1).default("uploads"),

  FRONTEND_URL: z.string().url(),

  JWT_SECRET: z.string().min(32),
});

const result = envSchema.safeParse(process.env);

if (!result.success) {
  console.error("Invalid environment configuration:");
  console.error(result.error.flatten().fieldErrors);

  process.exit(1);
}

export const env = Object.freeze(result.data);
