/** What somebody has filled in so far in a window. */
export type Finished<Design> =
  | { readonly kind: "ready"; readonly design: Design }
  /** Says what it still needs. */
  | { readonly kind: "missing"; readonly what: string };

export const missing = (what: string) => ({ kind: "missing", what }) as const;
