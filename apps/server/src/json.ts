/** What can be sent as JSON. Keys that are undefined are left out. */
export type Json = string | number | boolean | null | undefined | ReadonlyArray<Json> | JsonObject;

export type JsonObject = { readonly [key: string]: Json };
