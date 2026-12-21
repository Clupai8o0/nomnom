/**
 * The app mark: a leaf-green disc with a bite out of it. No wordmark — at 32 px a
 * letterform is mud, and the bite reads at any size.
 *
 * Generated rather than drawn so there is one source for every size.
 */

import { ImageResponse } from "next/og";

export const size = { width: 512, height: 512 };
export const contentType = "image/png";

export default function Icon()
{
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          background: "#FAFBF3",
        }}
      >
        <div
          style={{
            position: "absolute",
            left: 64,
            top: 64,
            width: 384,
            height: 384,
            borderRadius: 384,
            background: "#3B7529",
          }}
        />
        <div
          style={{
            position: "absolute",
            left: 336,
            top: 24,
            width: 176,
            height: 176,
            borderRadius: 176,
            background: "#FAFBF3",
          }}
        />
      </div>
    ),
    size,
  );
}
