/**
 * One small stroke icon set, drawn here so every glyph shares the same 2 px
 * rounded line. Never mix in filled icons.
 */

import Svg, { Circle, Defs, G, Mask, Path, Rect } from "react-native-svg";

export type IconName =
  | "camera" | "scale" | "settings" | "close" | "check" | "images"
  | "plus" | "minus" | "back" | "trash" | "flash" | "flashOff";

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
    </Svg>
  );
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
