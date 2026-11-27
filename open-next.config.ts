import { defineCloudflareConfig } from "@opennextjs/cloudflare";

export default defineCloudflareConfig({
  // Default configuration without R2 incremental cache so it deploys cleanly on Free Workers.
});
