import { randomUUID } from "node:crypto";

export function createSlug(value) {
  const base = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 45);

  return `${base || "workspace"}-${randomUUID().slice(0, 8)}`;
}
