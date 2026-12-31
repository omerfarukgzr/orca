// Tells which of a conversation's pictures a terminal thumbnail shows. Pure.

export type Pixels = { width: number; height: number; data: Uint8ClampedArray }

/** A thumbnail is rounded to whole pixels, so its shape is only nearly the picture's. */
export function sameShape(
  one: { width: number; height: number },
  other: { width: number; height: number }
): boolean {
  const [ratio, otherRatio] = [one.width / one.height, other.width / other.height]
  const rounding = 2 / Math.min(one.width, one.height, other.width, other.height)
  return Math.abs(ratio / otherRatio - 1) <= 0.01 + rounding
}

/** Mean difference per colour channel, 0–255; Infinity between unlike sizes. */
export function difference(one: Pixels, other: Pixels): number {
  if (one.data.length !== other.data.length || one.data.length === 0) {
    return Infinity
  }
  let sum = 0
  for (let at = 0; at < one.data.length; at++) {
    // Alpha weighs in too: a see-through picture is not its opaque look-alike.
    sum += Math.abs(one.data[at]! - other.data[at]!)
  }
  return sum / one.data.length
}

/** Two scalers draw the same picture this much apart. */
const SAME_PICTURE = 6
/** Pictures closer than this to the best one need a finer look. */
const LOOK_ALIKE = 2

type Scored<T> = { picture: T; difference: number }

/** The pictures the thumbnail may show, best first. */
export function likely<T>(scored: readonly Scored<T>[]): T[] {
  const best = Math.min(...scored.map((one) => one.difference))
  return scored
    .filter((one) => one.difference <= SAME_PICTURE && one.difference <= best + LOOK_ALIKE)
    .sort((one, other) => one.difference - other.difference)
    .map(({ picture }) => picture)
}

/** Closer than this per channel, two candidates show the same thing at that point. */
const SAME_POINT = 12
/** The right candidate fits this many times better where the two disagree. */
const CLEARLY = 2

/** Whether `one` rather than `other` is what `shown` shows, judged only where the two disagree. */
function fitsBetter(shown: Pixels, one: Pixels, other: Pixels): boolean {
  let ofOne = 0
  let ofOther = 0
  for (let at = 0; at < shown.data.length; at++) {
    if (Math.abs(one.data[at]! - other.data[at]!) > SAME_POINT) {
      ofOne += Math.abs(shown.data[at]! - one.data[at]!)
      ofOther += Math.abs(shown.data[at]! - other.data[at]!)
    }
  }
  return ofOther > ofOne * CLEARLY
}

/** The look-alike the thumbnail shows beyond doubt; null rather than a guess. */
export function surest<T>(
  shown: Pixels,
  lookAlikes: readonly { picture: T; pixels: Pixels }[]
): T | null {
  const winner = lookAlikes.find((one) =>
    lookAlikes.every((other) => other === one || fitsBetter(shown, one.pixels, other.pixels))
  )
  return winner?.picture ?? null
}
