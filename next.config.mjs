/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "export",
  images: { unoptimized: true },
  // Allows the static export to work when opened from any sub-path / file system.
  trailingSlash: true,
};

export default nextConfig;
