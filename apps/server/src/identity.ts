import { z } from "zod";
import {
  createMembership,
  findByToken,
  findByUsername,
  isEmailTaken,
  issueTokens,
  setEmail,
  signIn,
  verifyEmail,
  type Membership,
} from "./memberships";

/**
 * Stands in for Dalcomsoft's account service, which the game calls directly for sign-up and login.
 * The client picks its error message from the code in the body, so every reply is an HTTP 200.
 */
const Code = {
  Ok: 200,
  UsernameTaken: -104,
  EmailTaken: -105,
  WrongCredentials: -106,
  WrongVerificationCode: -109,
  NotVerified: -114,
  SessionExpired: -116,
} as const;

function reply(code: (typeof Code)[keyof typeof Code], data: object = {}): Response {
  return Response.json({ code, message: "", data });
}

const credentials = z.object({ id: z.string(), pass: z.string() });

function profile(member: Membership) {
  return {
    id: String(member.id),
    user_id: member.username,
    email: member.email ?? "",
    birth_year: "",
    gender: 0,
    mailing: false,
    is_linked: member.accountId !== null,
    enable_reward: 0,
  };
}

function tokens(member: Membership): Response {
  const issued = issueTokens(member.id);
  return reply(Code.Ok, {
    access_token: issued.access,
    token_type: "bearer",
    expires_in: issued.expiresInSeconds,
    refresh_token: issued.refresh,
  });
}

async function createAccount(body: unknown): Promise<Response> {
  const { id, pass } = credentials.parse(body);
  if (findByUsername(id) !== null) return reply(Code.UsernameTaken);
  await createMembership(id, pass);
  return reply(Code.Ok);
}

async function addEmail(body: unknown): Promise<Response> {
  const { id, pass, email } = credentials.extend({ email: z.string() }).parse(body);
  const member = await signIn(id, pass);
  if (member === null) return reply(Code.WrongCredentials);
  if (isEmailTaken(email, member)) return reply(Code.EmailTaken);
  setEmail(member.id, email);
  return reply(Code.Ok);
}

/** We send no email, so any code is accepted. */
function verify(body: unknown): Response {
  const { email } = z.object({ email: z.string() }).parse(body);
  return reply(verifyEmail(email) ? Code.Ok : Code.WrongVerificationCode);
}

async function accountState(body: unknown): Promise<Response> {
  const { id, pass } = credentials.parse(body);
  const member = await signIn(id, pass);
  if (member === null) return reply(Code.WrongCredentials);
  return reply(Code.Ok, { ...profile(member), step: signUpStep(member) });
}

/** The sign-up screen the client opens next: 0 for the email, 1 for the code, 2 when nothing is left to do. */
function signUpStep(member: Membership): 0 | 1 | 2 {
  if (member.email === null) return 0;
  return member.isVerified ? 2 : 1;
}

/** The same address serves both a password login and a token refresh. */
const tokenRequest = z.union([credentials, z.object({ refresh_token: z.string() })]);

async function token(body: unknown): Promise<Response> {
  const request = tokenRequest.parse(body);
  if ("refresh_token" in request) {
    const member = findByToken(request.refresh_token, "refresh");
    return member === null ? reply(Code.SessionExpired) : tokens(member);
  }
  const member = await signIn(request.id, request.pass);
  if (member === null) return reply(Code.WrongCredentials);
  return member.isVerified ? tokens(member) : reply(Code.NotVerified);
}

function user(url: URL): Response {
  const member = findByToken(url.searchParams.get("access_token") ?? "", "access");
  return member === null ? reply(Code.SessionExpired) : reply(Code.Ok, profile(member));
}

const posts = new Map<string, (body: unknown) => Response | Promise<Response>>([
  ["/account", createAccount],
  ["/account/state", accountState],
  ["/account/info", addEmail],
  ["/account/verify", verify],
  ["/account/verify/refresh", () => reply(Code.Ok)],
  ["/token", token],
]);

export async function identityCall(request: Request, path: string): Promise<Response> {
  if (path === "/user") return user(new URL(request.url));
  const run = posts.get(path);
  if (run === undefined) return new Response(null, { status: 404 });
  const body: unknown = await request.json();
  const response = await run(body);
  // Bodies carry passwords, so only their field names are logged
  console.log("identity", path, Object.keys(z.record(z.string(), z.unknown()).parse(body)), "->", (await response.clone().text()).slice(0, 12));
  return response;
}
