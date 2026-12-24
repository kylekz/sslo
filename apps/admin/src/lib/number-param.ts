import { notFound } from "@tanstack/react-router";

/** Reads the number of something in the address of its page. With 9 digits, it always fits into the database. */
export const numberParam = (text: string, digits = 9): number => {
  if (!/^\d+$/.test(text) || text.length > digits) throw notFound();
  return Number(text);
};
