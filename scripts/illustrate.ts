/**
 * The illustration set — generated, then traced to vectors that are filled with
 * the design tokens. Two problems solved at once:
 *
 *   Consistency. One reference image is generated first and committed. Every
 *   plate is then generated with that reference attached, so the shape language
 *   comes from a picture rather than from an adjective. Regenerating it is a
 *   deliberate act (`--reset`), because it changes the whole set.
 *
 *   Dark mode. The art is flat colour with no texture, so each raster is
 *   quantised back onto the fixed raster palette below, traced one colour at a
 *   time, and emitted as an SVG whose fills are `var(--art-*)`. Both themes —
 *   and any future palette — then recolour the pictures for free, which no PNG
 *   can do.
 *
 * Layers are cumulative — layer n covers every colour from n outwards — so
 * neighbouring shapes overlap instead of abutting and no hairline seams open up
 * between them. The ground is never painted: it stays transparent, which is why
 * a bite reads as a hole in every theme and on every surface.
 *
 *   pnpm art                  # generate what is missing, then trace everything
 *   pnpm art -- --only hero   # regenerate one plate
 *   pnpm art -- --force       # regenerate every plate against the same reference
 *   pnpm art -- --reset       # regenerate the reference, and therefore the style
 *   pnpm art -- --trace       # re-trace the committed rasters, calling nothing
 *
 * Needs ffmpeg and potrace on PATH, and GEMINI_API_KEY in the environment.
 */

import "dotenv/config";
import { execFile, execFileSync } from "node:child_process";
import { mkdir, writeFile, access } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);

const MODEL = "gemini-3-pro-image";
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;

/** Committed. The rasters are the source; the traced component is the build. */
const ART = path.join(process.cwd(), "art");
const COMPONENT = path.join(process.cwd(), "app", "art", "plates.tsx");

/** Trace resolution. Higher only buys smoother JPEG noise, not more detail. */
const TRACE_WIDTH = 1024;

// ── the style contract ────────────────────────────────────────
// Appended verbatim to every prompt. Change it and the set changes; run
// `--reset --force` and look at all of them together.

const STYLE = `Flat cut-paper illustration with no outlines and no strokes: every edge is a hard boundary where one flat colour meets another. Interior detail is SUBTRACTED, never drawn — a shape in the exact background colour is laid over a fill to cut into it, and its edge stays a clean geometric arc. Compass-and-ruler geometry only: true circles, circular arcs, capsules, rounded rectangles, rounded terminals. No sharp points, no thin lines, no freehand curves. One subject, no scene, no ground line, no horizon, centred with even margins of at least 12 percent. Completely unlit: no shadow, no soft edge, no gradient, no blur, no glow, no grain, no texture, no highlight, no rim light. Depth comes only from which shape overlaps which. Orthographic, straight-on or exactly top-down, never perspective. Absolutely no text, letters, numerals or logos. Exactly these colours and no others: background pith #FAFBF3; leaf-soft #CDE5BC; lemon #F2C63D; peel #BC4235; and at most one small deep leaf green #3B7529 accent. Four to nine shapes total, and peel #BC4235 must carry at least a quarter of the subject so the picture still reads when the palette is inverted for a dark background.`;

const AVOID = `outlines, strokes, keylines, hairlines, sketch marks, hand-drawn wobble, watercolour, brush texture, grain, noise, halftone, crosshatching, stippling; gradients, glows, drop shadows, cast shadows, soft edges, blurs, bevels, embossing, highlights, reflections, ambient occlusion; 3D render, isometric, perspective, photorealism, clip art, stock vector look; faces, eyes, smiles, mascots, characters, anthropomorphised food, human figures, hands; badges, ribbons, trophies, confetti, sparkles, stars, bursts, checkmarks, arrows, speech bubbles, progress bars; text, letters, numerals, logos, watermarks, screenshots, user interface chrome; borders, frames, vignettes, background patterns, horizons, table tops, steam, crumbs, scatter detail; blue, teal, purple, pink, yellow, grey, black, white, neon, pastel rainbow; more than nine shapes`;

/**
 * The style, and the reason it is this and not something else: it is the app
 * mark — a leaf-green disc with a circular bite — drawn at illustration scale, so
 * every later plate inherits the mark's own vocabulary.
 */
const REFERENCE = `An apple seen straight on. A large peel #BC4235 circle is the fruit. One perfect circle of the exact background pith #FAFBF3, the same colour as the empty page around the drawing, overlaps the fruit's right edge and cuts a clean circular bite out of it — it is a hole, not a disc lying on top. A leaf-soft #CDE5BC capsule, rounded at both ends, is the stalk rising from the top. One deep leaf #3B7529 rounded-almond leaf sits beside the stalk. An lemon #F2C63D crescent sits inside the fruit at the lower left, made where a second circle overlaps.`;

type Plate = { slug: string; component: string; aspect: string; subject: string };

const PLATES: Plate[] = [
  {
    slug: "hero",
    component: "Photo",
    aspect: "1:1",
    subject: `A phone lying flat, seen from exactly overhead: one tall leaf-soft #CDE5BC rounded rectangle, upright, occupying the middle of the square. Centred on the upper two-thirds of it, a peel #BC4235 circle — a plate of food — with one perfect circle of the exact background pith #FAFBF3 overlapping its upper-right edge, cutting a clean circular bite clean through both the plate and the phone beneath it, so the pith of the page shows through the hole. Below the circle, one lemon #F2C63D capsule lying horizontally, rounded at both ends, about half the circle's width. One small deep leaf #3B7529 capsule below and to the left of it, a third that width.`,
  },
  {
    slug: "search",
    component: "Nine",
    aspect: "1:1",
    subject: `Nine identical capsules, rounded at both ends, laid out in three even rows of three on the pith background, like a list of search results. Eight of them are leaf-soft #CDE5BC. The one in the middle of the middle row is peel #BC4235, and one perfect circle of the exact background pith #FAFBF3 overlaps its right end, cutting a clean circular bite out of it so the page shows through. Even gaps, all nine the same size, nothing else in the picture.`,
  },
  {
    slug: "scale",
    component: "Scale",
    aspect: "1:1",
    subject: `A kitchen scale seen straight on from the front, five shapes. A wide leaf-soft #CDE5BC rounded rectangle lies flat across the lower half — the body of the scale. Standing centred on top of it, one large peel #BC4235 circle. One perfect circle of the exact background pith #FAFBF3 overlaps that circle's upper-right edge and cuts a clean circular bite out of it, so the page shows through the hole. Inside the leaf-soft body, near its lower edge, one lemon #F2C63D capsule lies horizontally, rounded at both ends, about a third of the body's width. One small deep leaf #3B7529 capsule rests on top of the peel circle, tilted. No wedges, no pie shapes, no dial.`,
  },
  {
    slug: "days",
    component: "Days",
    aspect: "3:2",
    subject: `A bar chart made of shapes, seen straight on. Fourteen upright peel #BC4235 capsules of identical width, rounded at top and bottom, standing side by side in a single row with equal gaps, every bottom end level with the others along one invisible baseline. Their heights vary; two near the middle are much taller than the rest and one is very short. There are no gaps in the row — all fourteen positions are filled. One long lemon #F2C63D capsule lies perfectly horizontal across the middle of them, rounded at both ends, running the full width, passing straight over the two tall ones without bending. One perfect circle of the exact background pith #FAFBF3 overlaps the very top of the tallest capsule and cuts a clean circular bite out of it. Nothing floats free; every shape touches another.`,
  },
];

/**
 * Back to front. Cumulative layers mean a later colour is painted over every
 * earlier one, so this order decides which of two touching shapes owns the
 * boundary pixel — never more than that, because quantising partitions the
 * image and the regions cannot really overlap.
 *
 * These hexes describe the committed rasters in art/, NOT the current theme.
 * They are the colours the prompts above ask Gemini for, and they must keep
 * matching the JPEGs on disk or the trace finds nothing. Recolouring the app
 * is done in tokens.css, by pointing `--art-*` somewhere new — you only touch
 * this list when you regenerate the rasters themselves.
 *
 * The soft green here is deeper than `--leaf-soft` on purpose. Quantising is
 * nearest-neighbour, so a pale fill sitting too close to the ground gets read
 * as ground and the shape disappears; the token is what paints the final SVG,
 * so the raster is free to be more separable than the palette it maps to.
 */
const PALETTE = [
  { token: null, rgb: [0xFA, 0xFB, 0xF3] },        // the raster ground — never painted
  { token: "--art-soft", rgb: [0xCD, 0xE5, 0xBC] },
  { token: "--art-mid", rgb: [0xF2, 0xC6, 0x3D] },
  { token: "--art-strong", rgb: [0xBC, 0x42, 0x35] },
  { token: "--art-leaf", rgb: [0x3B, 0x75, 0x29] },
];

// ── machinery ─────────────────────────────────────────────────

type Part = { text: string } | { inlineData: { mimeType: string; data: string } };

async function exists(file: string): Promise<boolean>
{
  return access(file).then(() => true, () => false);
}

async function generate(parts: Part[], aspect: string): Promise<Buffer>
{
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    throw new Error("GEMINI_API_KEY is not set");
  }

  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ role: "user", parts }],
      generationConfig: {
        responseModalities: ["IMAGE"],
        imageConfig: { aspectRatio: aspect, imageSize: "2K" },
      },
    }),
    signal: AbortSignal.timeout(300_000),
  });

  const body = await response.json();
  if (!response.ok || body.error) {
    throw new Error(`${MODEL}: ${body.error?.message ?? response.status}`);
  }

  const candidate = body.candidates?.[0];
  const image = candidate?.content?.parts?.find((p: Record<string, unknown>) => "inlineData" in p);
  if (!image) {
    // A refusal comes back as prose naming the clause it objected to, which is
    // worth printing — it saves a round of guessing.
    const said = candidate?.content?.parts?.map((p: { text?: string }) => p.text).filter(Boolean).join(" ");
    throw new Error(`no image (${candidate?.finishReason ?? "?"}) ${said ?? ""}`.trim());
  }
  return Buffer.from(image.inlineData.data, "base64");
}

/** 2K down to 1024 and re-encoded, because the repo does not need the pixels. */
async function store(jpeg: Buffer, file: string): Promise<void>
{
  await writeFile(`${file}.tmp`, jpeg);
  await exec("ffmpeg", [
    "-loglevel", "error", "-y", "-i", `${file}.tmp`,
    "-vf", `scale='min(1024,iw)':-2:flags=lanczos`, "-q:v", "3",
    file,
  ]);
  await exec("rm", ["-f", `${file}.tmp`]);
}

async function inline(file: string): Promise<Part>
{
  const { stdout } = await exec("base64", ["-i", file], { maxBuffer: 1 << 28 });
  return { inlineData: { mimeType: "image/jpeg", data: stdout.replace(/\n/g, "") } };
}

/** Nearest palette colour per pixel, at trace resolution. */
function quantise(file: string): { width: number; height: number; index: Uint8Array }
{
  const probed = execFileSync("ffprobe", [
    "-v", "error", "-select_streams", "v:0",
    "-show_entries", "stream=width,height", "-of", "csv=p=0", file,
  ]).toString().trim().split(",").map(Number);

  const width = TRACE_WIDTH;
  const height = Math.round((width * probed[1]) / probed[0] / 2) * 2;
  const raw = execFileSync("ffmpeg", [
    "-loglevel", "error", "-i", file,
    "-vf", `scale=${width}:${height}:flags=lanczos`,
    "-f", "rawvideo", "-pix_fmt", "rgb24", "-",
  ], { maxBuffer: 1 << 30 });

  const index = new Uint8Array(width * height);
  for (let i = 0; i < index.length; i++) {
    const r = raw[i * 3], g = raw[i * 3 + 1], b = raw[i * 3 + 2];
    let best = 0;
    let nearest = Infinity;
    for (let p = 0; p < PALETTE.length; p++) {
      const [pr, pg, pb] = PALETTE[p].rgb;
      const distance = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2;
      if (distance < nearest) {
        nearest = distance;
        best = p;
      }
    }
    index[i] = best;
  }
  return { width, height, index };
}

/** Everything from `from` outwards, as a 1-bit bitmap potrace will read. */
function bitmap(width: number, height: number, index: Uint8Array, from: number): Buffer
{
  const stride = Math.ceil(width / 8);
  const bits = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (index[y * width + x] >= from) {
        bits[y * stride + (x >> 3)] |= 0x80 >> (x & 7);
      }
    }
  }
  return Buffer.concat([Buffer.from(`P4\n${width} ${height}\n`), bits]);
}

function trace(plate: Plate): string
{
  const { width, height, index } = quantise(path.join(ART, `${plate.slug}.jpg`));
  const paths: string[] = [];
  let transform = "";

  for (let layer = 1; layer < PALETTE.length; layer++) {
    if (!index.some((v) => v >= layer)) {
      continue;
    }
    // -t 24 drops speckles: at this width a real shape is thousands of pixels,
    // so anything smaller is a JPEG artefact rather than a decision.
    const svg = execFileSync(
      "potrace",
      ["-s", "-u", "10", "-a", "1.3", "-O", "0.35", "-t", "24", "--flat", "-o", "-", "-"],
      { input: bitmap(width, height, index, layer), maxBuffer: 1 << 28 },
    ).toString();

    const group = svg.match(/<g transform="([^"]+)"/);
    const drawn = svg.match(/<path d="([^"]+)"/);
    if (!group || !drawn) {
      continue;
    }
    transform = group[1];
    paths.push(`      <path fill="var(${PALETTE[layer].token})" d="${drawn[1]}" />`);
  }

  return `export function ${plate.component}(props: React.SVGProps<SVGSVGElement>)
{
  return (
    <svg viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" {...props}>
    <g transform="${transform}">
${paths.join("\n")}
    </g>
    </svg>
  );
}`;
}

async function main()
{
  const argv = process.argv.slice(2);
  const reset = argv.includes("--reset");
  const force = argv.includes("--force") || reset;
  const traceOnly = argv.includes("--trace");
  const only = argv.includes("--only") ? argv[argv.indexOf("--only") + 1] : null;

  await mkdir(ART, { recursive: true });
  await mkdir(path.dirname(COMPONENT), { recursive: true });

  const reference = path.join(ART, "reference.jpg");
  if (!traceOnly && (reset || !(await exists(reference)))) {
    process.stdout.write("reference … ");
    await store(await generate([{ text: `${REFERENCE}\n\n${STYLE}\n\nAvoid: ${AVOID}` }], "1:1"), reference);
    console.log("drawn");
  }

  if (!traceOnly) {
    const style = await inline(reference);
    for (const plate of PLATES) {
      if (only && plate.slug !== only) {
        continue;
      }
      const file = path.join(ART, `${plate.slug}.jpg`);
      if (!force && (await exists(file))) {
        continue;
      }
      process.stdout.write(`${plate.slug} … `);
      await store(
        await generate(
          [style, {
            text: `Draw a new illustration in exactly the style of the attached reference image: the same flat cut-paper treatment, the same shape vocabulary, the same palette, the same absence of light.\n\n${plate.subject}\n\n${STYLE}\n\nAvoid: ${AVOID}`,
          }],
          plate.aspect,
        ),
        file,
      );
      console.log("drawn");
    }
  }

  const components = PLATES.map((plate) => {
    process.stdout.write(`${plate.slug} … `);
    const source = trace(plate);
    console.log("traced");
    return source;
  });

  await writeFile(COMPONENT, `/* Generated by \`pnpm art\` from art/*.jpg — do not edit.
 *
 * Flat colour traced one token at a time, so a theme recolours the pictures
 * along with everything else. The ground is never painted: the page shows
 * through it, which is what makes a bite read as a hole.
 */

${components.join("\n\n")}
`);
  console.log(`\nwrote ${path.relative(process.cwd(), COMPONENT)}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
