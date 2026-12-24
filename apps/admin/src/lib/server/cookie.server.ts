import { ADMIN_SESSION_COOKIE, ADMIN_SESSION_LIFETIME } from "@sslo/auth/AdminSessions";
import { deleteCookie, getCookie, setCookie } from "@tanstack/react-start/server";
import { Duration } from "effect";

export const readSessionCookie = () => getCookie(ADMIN_SESSION_COOKIE);

export const writeSessionCookie = (token: string) =>
  setCookie(ADMIN_SESSION_COOKIE, token, {
    httpOnly: true,
    // The development server has no HTTPS
    secure: import.meta.env.PROD,
    sameSite: "strict",
    path: "/",
    maxAge: Duration.toSeconds(ADMIN_SESSION_LIFETIME),
  });

export const clearSessionCookie = () => deleteCookie(ADMIN_SESSION_COOKIE, { path: "/" });
