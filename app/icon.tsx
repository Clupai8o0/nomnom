/**
 * The app icon. No wordmark — at 32 px a letterform is mud, and the frame and
 * the bitten lemon both read at any size. The mark itself lives in app-mark.
 */

import { ImageResponse } from "next/og";
import { AppMark } from "./app-mark";

export const size = { width: 512, height: 512 };
export const contentType = "image/png";

export default function Icon()
{
  return new ImageResponse(<AppMark size={size.width} />, size);
}
