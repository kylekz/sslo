import { ADMIN_SESSION_COOKIE, ADMIN_SESSION_LIFETIME } from "@sslo/auth/AdminSessions";
import { deleteCookie, getCookie, setCookie } from "@tanstack/react-start/server";
import { Duration } from "effect";

export const readSessionCookie = () => getCookie(ADMIN_SESSION_COOKIE);

export const writeSessionCookie = (token: string) =>
  setCookie(ADMIN_SESSION_COOKIE, token, {
    httpOnly: true,
    // Browsers drop secure cookies at an http:// address, such as one on Tailscale
    secure: !process.env.ADMIN_URL?.startsWith("http://"),
    sameSite: "strict",
    path: "/",
    maxAge: Duration.toSeconds(ADMIN_SESSION_LIFETIME),
  });

export const clearSessionCookie = () => deleteCookie(ADMIN_SESSION_COOKIE, { path: "/" });
