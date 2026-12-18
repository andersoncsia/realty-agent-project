import type { NextConfig } from 'next';

const config: NextConfig = {
  agentRules: false,   // don't let Next write AGENTS.md into the project
  experimental: { agentUpgrade: false },
  devIndicators: false,
  serverExternalPackages: ['@electric-sql/pglite', 'unpdf'],
};

export default config;
