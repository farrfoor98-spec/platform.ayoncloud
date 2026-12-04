import type { NextConfig } from 'next';

const config: NextConfig = {
  transpilePackages: ['@ayon/ui', '@ayon/dictionary', '@ayon/types'],
};
export default config;
