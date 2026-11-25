/**
 * One small stroke icon set, drawn here so every glyph shares the same 2 px
 * rounded line. Never mix in filled icons.
 */

import Svg, { Circle, Defs, G, Mask, Path, Rect } from "react-native-svg";

export type IconName =
  | "camera" | "scale" | "settings" | "close" | "check" | "images"
  | "plus" | "minus" | "back" | "trash" | "flash" | "flashOff"
  | "chev" | "coach" | "voice" | "label" | "pattern" | "sync" | "plug" | "sparkle";

export function Icon({ name, size = 24, color }: { name: IconName; size?: number; color: string })
{
  const stroke = { stroke: color, strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, fill: "none" };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === "camera" && (
        <>
          <Path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.6l1.3-1.8A1.5 1.5 0 0 1 10.6 3.5h2.8a1.5 1.5 0 0 1 1.2.7L15.9 6h1.6A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z" {...stroke} />
          <Circle cx={12} cy={12.5} r={3.5} {...stroke} />
        </>
      )}
      {name === "scale" && (
        <>
          <Rect x={3.5} y={3.5} width={17} height={17} rx={5} {...stroke} />
          <Path d="M8.5 9.5a5 5 0 0 1 7 0" {...stroke} />
          <Path d="M12 9.5l1.2-1.6" {...stroke} />
        </>
      )}
      {name === "settings" && (
        <>
          <Path d="M4 8h9M17 8h3M4 16h3M11 16h9" {...stroke} />
          <Circle cx={15} cy={8} r={2} {...stroke} />
          <Circle cx={9} cy={16} r={2} {...stroke} />
        </>
      )}
      {name === "close" && <Path d="M6.5 6.5l11 11M17.5 6.5l-11 11" {...stroke} />}
      {name === "check" && <Path d="M5 12.5l4.5 4.5L19 7.5" {...stroke} />}
      {name === "images" && (
        <>
          <Rect x={3.5} y={5} width={17} height={14} rx={4} {...stroke} />
          <Circle cx={9} cy={10} r={1.6} {...stroke} />
          <Path d="M4.5 17l4.5-4 3.5 3 2.5-2 4.5 3.5" {...stroke} />
        </>
      )}
      {name === "flash" && <Path d="M13 3.5L6 13h5l-1 7.5L17 11h-5z" {...stroke} />}
      {name === "flashOff" && (
        <>
          <Path d="M13 3.5L10.6 7M9 9.3L6 13h5l-1 7.5 3.2-4.4M15.4 12.2L17 11h-3" {...stroke} />
          <Path d="M4.5 4.5l15 15" {...stroke} />
        </>
      )}
      {name === "plus" && <Path d="M12 5.5v13M5.5 12h13" {...stroke} />}
      {name === "minus" && <Path d="M5.5 12h13" {...stroke} />}
      {name === "back" && <Path d="M14.5 5.5L8 12l6.5 6.5" {...stroke} />}
      {name === "trash" && (
        <>
          <Path d="M5 7h14M10 7V5.5h4V7M7 7l.8 11.2A2 2 0 0 0 9.8 20h4.4a2 2 0 0 0 2-1.8L17 7" {...stroke} />
        </>
      )}
      {name === "chev" && <Path d="M9 6.5l6 6-6 6" {...stroke} />}
      {name === "coach" && (
        <>
          <Path d="M4 17l5-5 4 3 7-8" {...stroke} />
          <Circle cx={20} cy={7} r={1.6} fill={color} stroke="none" />
        </>
      )}
      {name === "voice" && (
        <>
          <Rect x={9} y={3} width={6} height={11} rx={3} {...stroke} />
          <Path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" {...stroke} />
        </>
      )}
      {name === "label" && (
        <>
          <Rect x={5} y={3} width={14} height={18} rx={3} {...stroke} />
          <Path d="M8.5 8h7M8.5 12h7M8.5 16h4" {...stroke} />
        </>
      )}
      {name === "pattern" && (
        <>
          <Circle cx={6} cy={16} r={2.2} fill={color} stroke="none" />
          <Circle cx={12} cy={9} r={2.2} fill={color} stroke="none" />
          <Circle cx={18} cy={13} r={2.2} fill={color} stroke="none" />
          <Path d="M6 16l6-7 6 4" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </>
      )}
      {name === "sync" && (
        <>
          <Path d="M19 8a7.5 7.5 0 0 0-13.2-1.8M5 16a7.5 7.5 0 0 0 13.2 1.8" {...stroke} />
          <Path d="M19 3.5V8h-4.5M5 20.5V16h4.5" {...stroke} />
        </>
      )}
      {name === "plug" && (
        <Path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0V8zM12 17v4" {...stroke} />
      )}
      {name === "sparkle" && (
        <>
          <Circle cx={12} cy={12} r={2.2} fill={color} stroke="none" />
          <Path d="M12 4v3M12 17v3M4 12h3M17 12h3" {...stroke} />
        </>
      )}
    </Svg>
  );
}

export type FeatureKey = "coach" | "voice" | "label" | "insights" | "sync" | "mcp" | string;

export function featureIcon(key: FeatureKey): IconName
{
  if (key === "coach") {
    return "coach";
  }
  if (key === "voice") {
    return "voice";
  }
  if (key === "label") {
    return "label";
  }
  if (key === "insights") {
    return "pattern";
  }
  if (key === "sync") {
    return "sync";
  }
  if (key === "mcp") {
    return "plug";
  }
  return "sparkle";
}

/** The nomnom mark in one colour: the app icon's viewfinder and bitten lemon. */
export function Mark({ size = 64, color }: { size?: number; color: string })
{
  return (
    <Svg width={size} height={size} viewBox="88 88 336 336">
      <Defs>
        <Mask id="snap-bite" maskUnits="userSpaceOnUse" x={0} y={0} width={512} height={512}>
          <Rect x={0} y={0} width={512} height={512} fill="#FFFFFF" />
          <Circle cx={334} cy={178} r={42} fill="#000000" />
        </Mask>
      </Defs>
      <SnapFrame color={color} />
      <Circle cx={256} cy={256} r={100} fill={color} mask="url(#snap-bite)" />
    </Svg>
  );
}

/** The app icon itself, in its own colours (design/phone-icons/render.py on the logo branch). */
export function AppTile({ size = 64 }: { size?: number })
{
  return (
    <Svg width={size} height={size} viewBox="0 0 512 512">
      <Rect x={0} y={0} width={512} height={512} rx={115} fill="#3B7529" />
      <SnapFrame color="#FAFBF3" />
      <Circle cx={256} cy={256} r={100} fill="#F2C63D" />
      <Circle cx={334} cy={178} r={42} fill="#3B7529" />
    </Svg>
  );
}

function SnapFrame({ color }: { color: string })
{
  return (
    <G fill="none" stroke={color} strokeWidth={34} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M112 192 V152 Q112 112 152 112 H192" />
      <Path d="M320 112 H360 Q400 112 400 152 V192" />
      <Path d="M400 320 V360 Q400 400 360 400 H320" />
      <Path d="M192 400 H152 Q112 400 112 360 V320" />
    </G>
  );
}

/** Google's four-colour "G", as Google ships it for sign-in buttons. */
export function GoogleG({ size = 20 }: { size?: number })
{
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <Path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <Path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <Path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </Svg>
  );
}
