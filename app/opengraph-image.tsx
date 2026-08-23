/**
 * The link preview. Same two shapes as the app mark, at poster size — a link
 * that looks like the thing it opens is the only job here.
 *
 * The display face is fetched rather than bundled, and the image still renders
 * without it: a preview card in the wrong font is a small problem, a build that
 * fails because Google was slow is a large one.
 */

import { ImageResponse } from "next/og";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "nomnom — a calorie tracker with one user";

const SAND = "#FDF7F2";
const CLAY = "#B0512F";
const INK = "#3B2E27";
const INK_2 = "#705E54";

async function display(): Promise<ArrayBuffer | null>
{
  try {
    // No User-Agent header on purpose: Google then answers with TTF rather than
    // WOFF2, which is the only format the image renderer can read.
    const css = await fetch("https://fonts.googleapis.com/css2?family=Gabarito:wght@700", {
      signal: AbortSignal.timeout(5_000),
    }).then((r) => r.text());
    const url = css.match(/src:\s*url\((https:[^)]+)\)/)?.[1];
    return url ? await fetch(url, { signal: AbortSignal.timeout(5_000) }).then((r) => r.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

export default async function Image()
{
  const font = await display();

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          background: SAND,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 88px",
          fontFamily: font ? "Gabarito" : "sans-serif",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 24, maxWidth: 640 }}>
          <div style={{ fontSize: 40, color: CLAY, letterSpacing: "-0.02em" }}>nomnom</div>
          <div style={{ fontSize: 76, color: INK, lineHeight: 1.05, letterSpacing: "-0.035em" }}>
            A calorie tracker with one user.
          </div>
          <div style={{ fontSize: 30, color: INK_2, lineHeight: 1.3 }}>
            You log a meal by sending Claude a photo of it.
          </div>
        </div>

        <div style={{ display: "flex", position: "relative", width: 320, height: 320 }}>
          <div style={{ position: "absolute", width: 320, height: 320, borderRadius: 320, background: CLAY }} />
          <div style={{ position: "absolute", left: 228, top: -32, width: 146, height: 146, borderRadius: 146, background: SAND }} />
        </div>
      </div>
    ),
    {
      ...size,
      fonts: font ? [{ name: "Gabarito", data: font, style: "normal", weight: 700 }] : undefined,
    },
  );
}
