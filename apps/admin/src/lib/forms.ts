import { Schema } from "effect";

/** What a server function gets as a form. Fields without a value are left out. */
export type Fields = { readonly [name: string]: string | File | Fields | undefined };

const encode = Schema.encodeSync(Schema.fromFormData(Schema.Unknown));

/** Makes a form out of values and files. Nested ones become fields such as normal[small]. */
export const formOf = (fields: Fields): FormData => encode(fields);
