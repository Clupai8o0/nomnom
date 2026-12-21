/** Same mark, iOS home-screen size. iOS ignores transparency, so it is filled. */

import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon()
{
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#FAFBF3" }}>
        <div
          style={{
            position: "absolute",
            left: 22,
            top: 22,
            width: 136,
            height: 136,
            borderRadius: 136,
            background: "#3B7529",
          }}
        />
        <div
          style={{
            position: "absolute",
            left: 118,
            top: 8,
            width: 62,
            height: 62,
            borderRadius: 62,
            background: "#FAFBF3",
          }}
        />
      </div>
    ),
    size,
  );
}
