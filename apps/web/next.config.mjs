/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@aptscore/contracts', '@aptscore/scoring'],
  // API routes live in this app (app/api/**). There is no separate API service
  // to proxy to: one Vercel project means one build, one cold start, and no
  // service-to-service hop on every report.
  serverExternalPackages: ['pg'],
};
export default nextConfig;
