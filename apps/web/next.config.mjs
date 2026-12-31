/** @type {import('next').NextConfig} */
const API_BACKEND = (process.env.INTERNAL_API_URL || 'http://127.0.0.1:4000').replace(/\/$/, '');

const nextConfig = {
  reactStrictMode: true,
  skipTrailingSlashRedirect: true,
  images: {
    unoptimized: true,
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'http', hostname: 'localhost' },
      { protocol: 'https', hostname: '**' },
    ],
  },
  async rewrites() {
    return [
      { source: '/api/:path*', destination: `${API_BACKEND}/api/:path*` },
      { source: '/socket.io/', destination: `${API_BACKEND}/socket.io/` },
      { source: '/socket.io/:path*', destination: `${API_BACKEND}/socket.io/:path*` },
      { source: '/uploads/:path*', destination: `${API_BACKEND}/uploads/:path*` },
    ];
  },
};

export default nextConfig;
