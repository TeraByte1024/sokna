import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: process.env.SOKNA_HOLIDAY_PREVIEW === "1" ? false : undefined,
  // Auth actions contain credentials and consent receipts.
  logging: { serverFunctions: false },
  images: {
    remotePatterns: process.env.NEXT_PUBLIC_SUPABASE_URL?.startsWith("https://")
      ? [{
          protocol: "https",
          hostname: new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname,
          pathname: "/storage/v1/object/public/**",
        }]
      : [],
  },
  async redirects() {
    return [
      { source: "/admin/timetable", destination: "/admin/gigs", permanent: false },
      { source: "/admin/timetable/:id", destination: "/admin/gigs/:id/timetable", permanent: false },
    ];
  },
};

export default nextConfig;
