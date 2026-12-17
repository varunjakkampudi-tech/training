/** Hand-authored contract for a JavaScript-only package with no bundled declarations. */
declare module "legacy-widget" {
  export interface DrawOptions {
    label: string;
    shade?: "cool" | "warm";
  }

  export function draw(options: DrawOptions): string;
}
