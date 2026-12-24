import { assert, layer } from "@effect/vitest";
import { CallerNetwork } from "@sslo/auth/CallerNetwork";
import { Database } from "@sslo/database/Database";
import { mail, memberships } from "@sslo/database/schema";
import { eq } from "drizzle-orm";
import { Effect, Schema } from "effect";
import { TestClock } from "effect/testing";
import { GameCode } from "../src/game/GameError.ts";
import { Memberships } from "../src/identity/Memberships.ts";
import {
  call,
  codeOf,
  createGuest,
  getPlayer,
  login,
  newPlayer,
  Outbox,
  playerFrom,
  resultOf,
  TestApp,
  type TestPlayer,
} from "./TestApp.ts";

const PASSWORD = "Correct-horse1";
const DALCOM_ID = 3;

/**
 * A member with a confirmed address, and an access token for the game. Everyone signs up at home, because one network
 * can only send a few emails.
 */
const newMember = (username: string) =>
  Effect.gen(function* () {
    const members = yield* Memberships;
    const email = `${username}@example.com`;
    yield* members.register(username, PASSWORD);
    yield* members.setEmail(yield* members.signIn(username, PASSWORD), email);
    yield* members.verifyEmail(email, /\d{6}/.exec((yield* Outbox.last).text)?.[0] ?? "");
    const { id } = yield* members.signIn(username, PASSWORD);
    return { id, token: (yield* members.issueTokens(id)).access };
  }).pipe(Effect.provideService(CallerNetwork, `home of ${username}`));

const linkedPlayer = Effect.fnUntraced(function* (id: number) {
  const { db } = yield* Database;
  const [member] = yield* db.select().from(memberships).where(eq(memberships.id, id));
  return member?.playerId ?? null;
});

const memberLogin = (token: string) => call("Account.loginSNS", DALCOM_ID, token, 2, "3.12.4");
const link = (player: TestPlayer, token: string) =>
  codeOf(player.call("Account.conversion", DALCOM_ID, token));

const GuestLogin = Schema.Struct({
  provider: Schema.Int,
  userID: Schema.String,
  localPassword: Schema.String,
});

layer(TestApp)("Account linking", (it) => {
  it.effect("keeps the guest login until the member logs in for the first time", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("HeeJin");
      const member = yield* newMember("HeeJin01");
      assert.strictEqual(yield* link(player, member.token), GameCode.Ok);
      const Gifts = Schema.Array(Schema.Struct({ provideItem: Schema.Int, quantity: Schema.Int }));
      assert.deepStrictEqual(yield* resultOf(player.call("PostBox.getMessageList"), Gifts), [
        { provideItem: 9, quantity: 50 },
      ]);

      // The client repeats the request if the reply got lost
      assert.strictEqual(yield* link(player, member.token), GameCode.Ok);
      assert.strictEqual(yield* codeOf(login(player.guest)), GameCode.Ok);
      assert.strictEqual(yield* linkedPlayer(member.id), player.id);

      const { authObjectID } = yield* resultOf(
        memberLogin(member.token),
        Schema.Struct({ authObjectID: Schema.Int }),
      );
      assert.strictEqual(authObjectID, player.id);
      assert.strictEqual(yield* codeOf(login(player.guest)), GameCode.UnknownCredentials);
    }),
  );

  it.effect("links one member to one player, even when two try at once", () =>
    Effect.gen(function* () {
      const [first, second] = [yield* newPlayer("HyunJin"), yield* newPlayer("HaSeul")];
      const [member, other] = [yield* newMember("HyunJin1"), yield* newMember("Other001")];
      const codes = yield* Effect.all([link(first, member.token), link(second, member.token)], {
        concurrency: "unbounded",
      });
      assert.deepStrictEqual(
        codes.toSorted((a, b) => a - b),
        [GameCode.AlreadyLinked, GameCode.Ok],
      );
      const winner = (yield* linkedPlayer(member.id)) === first.id ? first : second;
      assert.strictEqual(yield* link(winner, other.token), GameCode.AlreadyLinked);
    }),
  );

  it.effect("only ends a link when the new guest login is used", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("YeoJin");
      const member = yield* newMember("YeoJin01");
      yield* link(player, member.token);
      yield* resultOf(memberLogin(member.token), Schema.Unknown);
      const session = yield* playerFrom(memberLogin(member.token), player.id);

      // The first reply is lost, so the device still logs in as the member and nothing changes
      yield* resultOf(session.call("Account.disconnectDalcomSSO", member.token), GuestLogin);
      const again = yield* playerFrom(memberLogin(member.token), player.id);
      assert.strictEqual(yield* linkedPlayer(member.id), player.id);

      const guest = yield* resultOf(
        again.call("Account.disconnectDalcomSSO", member.token),
        GuestLogin,
      );
      assert.strictEqual(yield* codeOf(login({ userObjectID: player.id, ...guest })), GameCode.Ok);
      assert.isNull(yield* linkedPlayer(member.id));
      assert.strictEqual(yield* codeOf(memberLogin(member.token)), GameCode.PlayerNotNamed);
      assert.strictEqual((yield* getPlayer(player.id)).nickname, "YeoJin");
    }),
  );

  it.effect("gives out a guest login only to a device that is signed in as the member", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("Chuu");
      const [member, stranger] = [yield* newMember("Chuu0001"), yield* newMember("Thief001")];
      yield* link(player, member.token);
      const session = yield* playerFrom(memberLogin(member.token), player.id);
      const disconnect = (...params: ReadonlyArray<unknown>) =>
        codeOf(session.call("Account.disconnectDalcomSSO", ...params));
      assert.notStrictEqual(yield* disconnect(), GameCode.Ok);
      assert.strictEqual(yield* disconnect("made-up"), GameCode.NotDisconnected);
      assert.strictEqual(yield* disconnect(stranger.token), GameCode.NotDisconnected);
      assert.strictEqual(yield* linkedPlayer(member.id), player.id);
      assert.strictEqual(yield* codeOf(memberLogin(member.token)), GameCode.Ok);
    }),
  );

  it.effect("deletes a guest only with their own login, and frees the nickname", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("ViVi");
      const other = yield* newPlayer("KimLip");
      const leave = (guest: typeof player.guest) =>
        codeOf(player.call("Account.leave", 0, guest.userID, guest.localPassword));
      assert.strictEqual(yield* leave(other.guest), GameCode.WrongAccount);
      assert.strictEqual(yield* leave(player.guest), GameCode.Ok);
      assert.strictEqual(
        yield* codeOf(player.call("CardInventory.getCardList")),
        GameCode.SessionExpired,
      );
      assert.strictEqual(yield* codeOf(login(player.guest)), GameCode.UnknownCredentials);
      yield* newPlayer("ViVi");
    }),
  );

  it.effect("deletes a member together with their game", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("JinSoul");
      const member = yield* newMember("JinSoul1");
      yield* link(player, member.token);
      const members = yield* Memberships;
      yield* members.remove(yield* members.signIn("JinSoul1", PASSWORD));
      assert.strictEqual(yield* codeOf(memberLogin(member.token)), GameCode.MemberTokenExpired);
      assert.strictEqual(
        yield* codeOf(player.call("CardInventory.getCardList")),
        GameCode.SessionExpired,
      );
    }),
  );

  it.effect("asks the client to renew an old member token instead of signing out", () =>
    Effect.gen(function* () {
      const member = yield* newMember("Choerry1");
      yield* TestClock.adjust("32 days");
      assert.strictEqual(yield* codeOf(memberLogin(member.token)), GameCode.MemberTokenExpired);
    }),
  );

  it.effect("finds players by the start of their name", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("Yves");
      yield* newPlayer("yvette");
      const search = (text: string) =>
        resultOf(
          player.call("Account.searchUser", text),
          Schema.Array(Schema.Struct({ nickname: Schema.String })),
        );
      assert.deepStrictEqual(
        (yield* search("YV")).map(({ nickname }) => nickname),
        ["Yves", "yvette"],
      );
      assert.deepStrictEqual(yield* search("%v"), []);
      assert.deepStrictEqual(yield* search("ves"), []);
    }),
  );

  it.effect("always leaves a way in when both logins are used at the same moment", () =>
    Effect.gen(function* () {
      for (let round = 0; round < 10; round++) {
        const player = yield* newPlayer(`Round${round}`);
        const member = yield* newMember(`Round00${round}`);
        yield* link(player, member.token);
        const session = yield* playerFrom(memberLogin(member.token), player.id);
        const guest = yield* resultOf(
          session.call("Account.disconnectDalcomSSO", member.token),
          GuestLogin,
        );
        const asGuest = login({ userObjectID: player.id, ...guest });
        yield* Effect.all([asGuest, memberLogin(member.token)], { concurrency: "unbounded" });
        const codes = [yield* codeOf(asGuest), yield* codeOf(memberLogin(member.token))];
        assert.isTrue(codes.includes(GameCode.Ok), codes.join());
      }
    }),
  );

  it.effect("lets two devices log in at the same moment", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("GoWon");
      const codes = yield* Effect.all(
        Array.from({ length: 6 }, () => codeOf(login(player.guest))),
        { concurrency: "unbounded" },
      );
      assert.isTrue(
        codes.every((code) => code === GameCode.Ok),
        codes.join(),
      );
    }),
  );

  it.effect("ends a waiting guest login when the password is reset", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("Olivia");
      const member = yield* newMember("Olivia01");
      yield* link(player, member.token);
      const thief = yield* playerFrom(memberLogin(member.token), player.id);
      const guest = yield* resultOf(
        thief.call("Account.disconnectDalcomSSO", member.token),
        GuestLogin,
      );

      const members = yield* Memberships;
      yield* members.sendPasswordReset("Olivia01@example.com");
      yield* members.resetPassword(
        /reset#(\S+)/.exec((yield* Outbox.last).text)?.[1] ?? "",
        "New-password9",
      );
      assert.strictEqual(
        yield* codeOf(login({ userObjectID: player.id, ...guest })),
        GameCode.UnknownCredentials,
      );
      assert.strictEqual(yield* linkedPlayer(member.id), player.id);
    }),
  );

  it.effect("signs a member up completely or not at all, and gives the gift once", () =>
    Effect.gen(function* () {
      const member = yield* newMember("HyeJoo01");
      const signUp = (
        guest: Pick<typeof GuestLogin.Type, "userID" | "localPassword">,
        nickname: string,
      ) =>
        call(
          "Account.createSNSAccount",
          0,
          guest.userID,
          guest.localPassword,
          DALCOM_ID,
          member.token,
          nickname,
          1,
          2,
        );
      const guest = yield* createGuest;
      yield* Effect.all(
        Array.from({ length: 5 }, () => signUp(guest, "HyeJoo")),
        { concurrency: "unbounded" },
      );
      const { db } = yield* Database;
      assert.strictEqual(yield* db.$count(mail, eq(mail.playerId, guest.userObjectID)), 1);

      // The member already has a player, so this fails and must not keep the nickname
      assert.strictEqual(
        yield* codeOf(signUp(yield* createGuest, "Unused")),
        GameCode.AlreadyLinked,
      );
      yield* newPlayer("Unused");
    }),
  );
});
