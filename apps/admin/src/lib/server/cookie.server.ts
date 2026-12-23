import { ADMIN_SESSION_LIFETIME } from "@sslo/auth/AdminSessions";
import { deleteCookie, getCookie, setCookie } from "@tanstack/react-start/server";
import { Duration } from "effect";

const NAME = "sslo_admin";

export const readSessionCookie = () => getCookie(NAME);

export const writeSessionCookie = (token: string) =>
  setCookie(NAME, token, {
    httpOnly: true,
    // The development server has no HTTPS
    secure: import.meta.env.PROD,
    sameSite: "strict",
    path: "/",
    maxAge: Duration.toSeconds(ADMIN_SESSION_LIFETIME),
  });

export const clearSessionCookie = () => deleteCookie(NAME, { path: "/" });
