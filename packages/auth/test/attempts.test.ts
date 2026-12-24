import { assert, describe, it as test, layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { IpNetwork } from "effect/net";
import { RateLimiter } from "effect/persistence";
import { Attempts } from "../src/Attempts.ts";
import { CallerNetwork, clientAddress } from "../src/CallerNetwork.ts";

const TestAttempts = Attempts.layer.pipe(
  Layer.provide(RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory))),
);

layer(TestAttempts)("Attempts", (it) => {
  it.effect("cannot be used up for another network with a made-up username", () =>
    Effect.gen(function* () {
      const attempts = yield* Attempts;
      const home = "203.0.113.7";
      for (let guess = 0; guess < 20; guess++) {
        yield* attempts
          .count("signIn", `heejin01:${home}`)
          .pipe(Effect.provideService(CallerNetwork, "198.51.100.1"));
      }
      yield* attempts.count("signIn", "HeeJin01").pipe(Effect.provideService(CallerNetwork, home));
    }),
  );
});

describe("Client address", () => {
  const proxies = [IpNetwork.fromStringUnsafe("10.0.0.0/8")];

  test("only believes our own proxies", () => {
    assert.strictEqual(clientAddress("203.0.113.7", "6.6.6.6", proxies), "203.0.113.7");
    assert.strictEqual(clientAddress("10.0.0.1", "6.6.6.6", []), "10.0.0.1");
    assert.strictEqual(clientAddress("10.0.0.1", undefined, proxies), "10.0.0.1");
  });

  test("takes the last address that is not one of them", () => {
    const seen = "6.6.6.6, 198.51.100.7, 10.0.0.2";
    assert.strictEqual(clientAddress("10.0.0.1", seen, proxies), "198.51.100.7");
    assert.strictEqual(clientAddress("::ffff:10.0.0.1", seen, proxies), "198.51.100.7");
    assert.strictEqual(clientAddress("10.0.0.1", "198.51.100.7:5123", proxies), "198.51.100.7");
    assert.strictEqual(clientAddress("10.0.0.1", "6.6.6.6, unknown", proxies), "10.0.0.1");
  });
});
