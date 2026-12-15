import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { iphoneStartupImages, PWA_APP_ICON, PWA_BACKGROUND_COLOR } from "@/lib/pwa-appearance";

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return iphoneStartupImages.map(({ filename }) => ({ filename }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ filename: string }> }) {
  const { filename } = await params;
  const image = iphoneStartupImages.find((candidate) => candidate.filename === filename);
  if (!image) return new Response(null, { status: 404 });

  const icon = await readFile(join(process.cwd(), "public", PWA_APP_ICON));
  // Match Chromium's standard 128 dp splash icon at the iPhone's pixel ratio.
  const iconSize = 128 * image.scale;
  return new ImageResponse(
    <div style={{ display: "flex", width: "100%", height: "100%", alignItems: "center", justifyContent: "center", backgroundColor: PWA_BACKGROUND_COLOR }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse uses the original raster icon. */}
      <img alt="" src={`data:image/png;base64,${icon.toString("base64")}`} width={iconSize} height={iconSize} />
    </div>,
    { width: image.width, height: image.height },
  );
}
