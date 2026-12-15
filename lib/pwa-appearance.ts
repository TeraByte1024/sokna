export const PWA_BACKGROUND_COLOR = "#344B39";
export const PWA_APP_ICON = "/logos/logo_app_icon.png";

// Portrait screen sizes in CSS pixels, followed by their device pixel ratio.
const iphoneScreens = [
  [320, 568, 2],
  [360, 780, 3],
  [375, 667, 2],
  [375, 812, 3],
  [390, 844, 3],
  [393, 852, 3],
  [402, 874, 3],
  [414, 736, 3],
  [414, 896, 2],
  [414, 896, 3],
  [420, 912, 3],
  [428, 926, 3],
  [430, 932, 3],
  [440, 956, 3],
  [466, 678, 3],
  [669, 951, 3],
] as const;

export const iphoneStartupImages = iphoneScreens.flatMap(([deviceWidth, deviceHeight, scale]) =>
  (["portrait", "landscape"] as const).map((orientation) => {
    const isPortrait = orientation === "portrait";
    const width = (isPortrait ? deviceWidth : deviceHeight) * scale;
    const height = (isPortrait ? deviceHeight : deviceWidth) * scale;
    const filename = `${width}x${height}.png`;
    const media = [
      "screen",
      `(device-width: ${deviceWidth}px)`,
      `(device-height: ${deviceHeight}px)`,
      `(-webkit-device-pixel-ratio: ${scale})`,
      `(orientation: ${orientation})`,
    ].join(" and ");
    return { filename, width, height, scale, media };
  }),
);
