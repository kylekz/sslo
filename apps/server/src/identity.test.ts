import { expect, test } from "bun:test";
import { z } from "zod";
import { handle } from "./handlers";
import { identityCall } from "./identity";

const DALCOM_ID = 3;
const ANDROID = 2;
const player = { id: "orbit2026", pass: "correct-horse1" };

const reply = z.object({ code: z.number(), data: z.record(z.string(), z.unknown()) });

async function post(path: string, body: object) {
  const response = await identityCall(new Request("http://localhost", { method: "POST", body: JSON.stringify(body) }), path);
  return reply.parse(await response.json());
}

function call(name: string, ...params: unknown[]) {
  const [className = "", method = ""] = name.split(".");
  return handle({ class: className, method, params });
}

test("a player signs up, gets a game account and can only use it with a valid session", async () => {
  expect((await post("/account", player)).code).toBe(200);
  expect((await post("/account", { ...player, id: "ORBIT2026" })).code).toBe(-104);
  expect((await post("/token", player)).code).toBe(-114);
  expect((await post("/account/state", player)).data.step).toBe(0);

  await post("/account/info", { ...player, email: "orbit@example.com" });
  expect((await post("/account/state", player)).data.step).toBe(1);
  await post("/account/verify", { email: "orbit@example.com", code: "123456" });
  expect((await post("/account/state", player)).data.step).toBe(2);

  expect((await post("/token", { ...player, pass: "wrong" })).code).toBe(-106);
  const token = z.string().parse((await post("/token", player)).data.access_token);
  expect(call("Account.checkSNS", DALCOM_ID, token).result).toEqual({ isSigned: false });

  const guest = z
    .object({ userObjectID: z.number(), userID: z.string(), localPassword: z.string() })
    .parse(call("Account.createAuthentication").result);
  call("Account.createSNSAccount", 0, guest.userID, guest.localPassword, DALCOM_ID, token, "KIMLIP", 1, ANDROID);
  expect(call("Account.checkSNS", DALCOM_ID, token).result).toEqual({ isSigned: true });

  const login = call("Account.loginSNS", DALCOM_ID, token, ANDROID, "3.12.4");
  const session = login.invoke[0]?.params[0];
  expect(call("CardInventory.getCardList", guest.userObjectID, session).code).toBe(1000);
  expect(call("CardInventory.getCardList", guest.userObjectID, "made-up").code).toBe(-3000);
  expect(call("CardInventory.getCardList", guest.userObjectID + 1, session).code).toBe(-3000);
});
