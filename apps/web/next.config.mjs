/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@afo/config', '@afo/contracts', '@afo/ui'],
};

export default nextConfig;
