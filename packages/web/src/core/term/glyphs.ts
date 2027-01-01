/**
 * Three signs claude draws that an Android phone cannot: `⏵` has no glyph in its fonts (an empty box) and
 * `⏺` / `⏸` come out as orange emoji. Swapped for the nearest sign of the same width, as the bytes go to
 * the terminal and nowhere else: the saved tail and every reader of it keep what claude printed.
 */
const NEAR: Record<string, string> = { "⏵": "►", "⏺": "●", "⏸": "‖" };

export const drawable = (chunk: string, android: boolean): string => android ? chunk.replace(/[⏵⏺⏸]/g, (c) => NEAR[c] ?? c) : chunk;

export const onAndroid = (ua: string = navigator.userAgent): boolean => /android/i.test(ua);
