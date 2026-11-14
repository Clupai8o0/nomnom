/**
 * Photos stay on the phone. The server gets a downscaled copy to look at and
 * keeps only the numbers; the full shot is filed here under the meal's id so
 * the home screen can show it beside the row.
 */

import { Directory, File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import type { PhotoInput } from "../../../lib/contract";

/** Long enough edge for Claude to read a plate or a scale; small enough to send fast. */
const SEND_WIDTH = 768;

export async function prepareForUpload(uri: string): Promise<{ input: PhotoInput; uri: string }>
{
  const context = ImageManipulator.manipulate(uri);
  context.resize({ width: SEND_WIDTH, height: null });
  const image = await context.renderAsync();
  const result = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.6, base64: true });
  if (!result.base64) {
    throw new Error("Couldn't read that photo.");
  }
  return {
    input: { imageBase64: result.base64, mediaType: "image/jpeg" },
    uri: result.uri,
  };
}

let meals: Directory | null = null;

function mealsDir(): Directory
{
  if (!meals) {
    const dir = new Directory(Paths.document, "meals");
    dir.create({ idempotent: true, intermediates: true });
    meals = dir;
  }
  return meals;
}

export async function keepMealPhoto(mealId: string, uri: string): Promise<void>
{
  try {
    const target = new File(mealsDir(), `${mealId}.jpg`);
    await new File(uri).copy(target, { overwrite: true });
  } catch {
    // A missing thumbnail is cosmetic; never fail a log over it.
  }
}

export function mealPhotoUri(mealId: string): string | null
{
  try {
    const file = new File(mealsDir(), `${mealId}.jpg`);
    return file.exists ? file.uri : null;
  } catch {
    return null;
  }
}

export function dropMealPhoto(mealId: string): void
{
  try {
    const file = new File(mealsDir(), `${mealId}.jpg`);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Nothing to clean up.
  }
}
