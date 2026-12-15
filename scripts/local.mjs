import { createHash } from "node:crypto";
export const port = 5178;
export const projectId = createHash("sha256")
  .update(process.cwd().toLowerCase())
  .digest("hex")
  .slice(0, 16);
