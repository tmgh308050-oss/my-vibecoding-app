import { defineConfig } from 'vite';

const tailscaleHostname = 'thb2-14441-009.tail4fd2a8.ts.net';

export default defineConfig({
  server: {
    allowedHosts: [tailscaleHostname],
  },
  preview: {
    allowedHosts: [tailscaleHostname],
  },
});
