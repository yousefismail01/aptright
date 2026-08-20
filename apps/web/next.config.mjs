/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@aptscore/contracts', '@aptscore/scoring'],
  async rewrites() {
    // The browser never talks to GeoSearch directly; everything goes through our
    // API so it can be cached and rate-limited.
    return [{
      source: '/api/:path*',
      destination: `${process.env.API_URL ?? 'http://127.0.0.1:4000'}/api/:path*`,
    }];
  },
};
export default nextConfig;
