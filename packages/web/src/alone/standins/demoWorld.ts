/** `demo/world.ts` in a page that carries no demo: the storage is never swapped. */
type Real = typeof import("../../demo/world.ts");

export const prefixedStorage: Real["prefixedStorage"] = (real) => real;
export const installDemoWorld: Real["installDemoWorld"] = () => false;
