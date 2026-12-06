import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Next keeps a statically generated page in the browser for five minutes by default, so clicking Home
  // right after an analysis showed the card as it was. Thirty seconds is the lowest `static` value Next
  // accepts (its schema rejects anything under 30); `dynamic` is already 0 by default.
  experimental: { staleTimes: { static: 30 } },
  // The analyse route reads the bundled Sandbox job at runtime; the analyse and viewer routes read the
  // static gallery from disk (public/ files are served from the CDN, not bundled into functions).
  // The home page is regenerated on a timer inside a function, which also lists the gallery from disk.
  outputFileTracingIncludes: {
    '/': ['./public/gallery/**/*'],
    '/api/analyze': ['./dist/sandbox-job.mjs', './public/gallery/**/*'],
    '/api/analysis/[owner]/[name]': ['./public/gallery/**/*'],
  },
};

export default nextConfig;
