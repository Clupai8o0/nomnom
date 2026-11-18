/**
 * The app mark, "Snap": a camera frame around a lemon with a bite out of it.
 * It says how you log — take a photo of the food — rather than just "food".
 *
 * Drawn on a 512 grid and scaled, so every icon size has one source. The
 * corners sit inside the 80% safe circle, so a maskable crop never clips them.
 * The bite is a leaf circle laid over the lemon, not a mask: it clears the
 * frame by a few units, so the ground is all it can ever cover.
 *
 * Hexes, not tokens: ImageResponse renders outside the page, with no CSS.
 */

const LEAF = "#3B7529";
const PITH = "#FAFBF3";
const LEMON = "#F2C63D";

export function AppMark({ size }: { size: number })
{
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", background: LEAF }}>
      <svg width={size} height={size} viewBox="0 0 512 512">
        <g fill="none" stroke={PITH} strokeWidth={34} strokeLinecap="round" strokeLinejoin="round">
          <path d="M112 192 V152 Q112 112 152 112 H192" />
          <path d="M320 112 H360 Q400 112 400 152 V192" />
          <path d="M400 320 V360 Q400 400 360 400 H320" />
          <path d="M192 400 H152 Q112 400 112 360 V320" />
        </g>
        <circle cx={256} cy={256} r={100} fill={LEMON} />
        <circle cx={334} cy={178} r={42} fill={LEAF} />
      </svg>
    </div>
  );
}
