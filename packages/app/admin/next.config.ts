import type { NextConfig } from 'next';
import { join } from 'node:path';

const config: NextConfig = {
  transpilePackages: ['@ayon/ui', '@ayon/dictionary', '@ayon/types'],
  // Образ для staging (infra/docker/next-app.Dockerfile): server.js с нужными файлами монорепозитория.
  output: 'standalone',
  outputFileTracingRoot: join(__dirname, '..', '..', '..'),
};
export default config;
