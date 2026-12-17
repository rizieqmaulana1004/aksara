/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Build di PC Maulana (HDD) lambat (2026-12-17): lewati type-check
  // dan lint saat build — keduanya sudah diverifikasi Anya sebelum
  // push (tsc --strict + test), jadi build lokal cukup compile saja.
  typescript: { ignoreBuildErrors: true },
  eslint: { ignoreDuringBuilds: true },
  experimental: {
    webpackMemoryOptimizations: true,
  },
};

export default nextConfig;
