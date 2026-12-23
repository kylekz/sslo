import { type Admin, AdminSessions } from "@sslo/auth/AdminSessions";
import { isNotFound, isRedirect, redirect } from "@tanstack/react-router";
import { createMiddleware } from "@tanstack/react-start";
import { Effect } from "effect";
import { readSessionCookie } from "./cookie.server";
import { run } from "./runtime.server";

const findAdmin = async (): Promise<Admin | null> => {
  const token = readSessionCookie();
  if (token === undefined) return null;
  const admin = await run(Effect.flatMap(AdminSessions, (sessions) => sessions.find(token)));
  return admin ?? null;
};

/** Everything a page needs is answered within one request, which only has to look up the admin once. */
export const sessionMiddleware = createMiddleware({ type: "request" }).server(({ next }) => {
  let admin: Promise<Admin | null> | undefined;
  return next({ context: { getAdmin: () => (admin ??= findAdmin()) } });
});

/** Every server function that is not about signing in has to use this. The pages only hide things. */
export const adminMiddleware = createMiddleware({ type: "function" })
  .middleware([sessionMiddleware])
  .server(async ({ next, context }) => {
    const admin = await context.getAdmin();
    if (admin === null) throw redirect({ to: "/sign-in" });
    return next({ context: { admin } });
  });

/** Messages of unexpected errors can hold database queries, so the browser only learns that something failed. */
export const errorMaskingMiddleware = createMiddleware({ type: "function" }).server(
  async ({ next }) => {
    try {
      return await next();
    } catch (error) {
      if (isRedirect(error) || isNotFound(error)) throw error;
      console.error("[server function]", error);
      // oxlint-disable-next-line preserve-caught-error -- the cause would be sent to the browser
      throw new Error("Something went wrong on the server.");
    }
  },
);
