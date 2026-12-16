import { draw, type DrawOptions } from "legacy-widget";

const options: DrawOptions = { label: "Loading", shade: "cool" };
const picture: string = draw(options);
// @ts-expect-error The authored declaration restricts shade to its documented literals.
draw({ label: "Loading", shade: "neon" });
// @ts-expect-error The required label is part of the package contract.
draw({ shade: "warm" });
export const declaredWidgetResult: string = picture;
export type DeclaredWidgetFunction = typeof draw;
