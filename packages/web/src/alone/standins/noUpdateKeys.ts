/**
 * `updatePins.ts` in a page that takes no code from any desktop: `pairNative.ts` asks after a pairing whether that desktop may update the app. Here none may,
 * so nothing is asked, no key is kept on the row, and none of the updater's code is in the page.
 */
type Real = typeof import("../../updatePins.ts");

export const keepKey: Real["keepKey"] = () => false;
export const dropSharedKeys: Real["dropSharedKeys"] = () => {};
export const genOf: Real["genOf"] = () => 0;
export const askShell: Real["askShell"] = async () => "later";
export const createUpdateTrust: Real["createUpdateTrust"] = () => { throw new Error("this app takes no updates from a desktop"); };
