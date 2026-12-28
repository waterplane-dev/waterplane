/** `demo/media.ts` in a page that carries no demo: every address stays what it was. */
type Real = typeof import("../../demo/media.ts");

export const DEMO_MEDIA_ROOT: Real["DEMO_MEDIA_ROOT"] = "";
export const rememberDemoUpload: Real["rememberDemoUpload"] = () => {};
export const bundledSegment: Real["bundledSegment"] = (seg) => seg;
export const bundledRel: Real["bundledRel"] = (rel) => rel;
export const demoMediaUrl: Real["demoMediaUrl"] = (url) => url;
