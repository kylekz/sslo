import { TrustedProxies } from "@sslo/auth/CallerNetwork";
import { Config, Context, Effect, Layer } from "effect";
import { fileURLToPath } from "node:url";

const REPOSITORY = fileURLToPath(new URL("../../..", import.meta.url));

const settings = Config.unwrap({
  /** Only this computer can connect by default. A container sets 0.0.0.0. */
  host: Config.NonEmptyString("HOST").pipe(Config.withDefault("127.0.0.1")),
  port: Config.Port("PORT").pipe(Config.withDefault(8080)),
  /** How the game reaches this server. 10.0.2.2 is the host machine as seen from the Android emulator. */
  publicUrl: Config.NonEmptyString("PUBLIC_URL").pipe(Config.withDefault("http://10.0.2.2:8080")),
  /** The folder that holds work/, which the toolkit fills with the game's tables, images and songs. */
  contentRoot: Config.NonEmptyString("CONTENT_ROOT").pipe(Config.withDefault(REPOSITORY)),
  /** The key the game encrypts its requests with. Everyone with a copy of the game has it, so it protects nothing. */
  gameKey: Config.NonEmptyString("SSLO_AES_KEY"),
  trustedProxies: TrustedProxies,
  /** Set both to serve HTTPS directly instead of through a proxy. */
  tls: Config.option(
    Config.all({
      certFile: Config.NonEmptyString("TLS_CERT_FILE"),
      keyFile: Config.NonEmptyString("TLS_KEY_FILE"),
    }),
  ),
  /** A sender address that Amazon SES has verified. Without one, emails are only written to the log. */
  emailFrom: Config.option(Config.NonEmptyString("EMAIL_FROM")),
  /** Lets players give themselves diamonds, for development. Docker does not pass it on, so real servers never do. */
  testTools: Config.Boolean("TEST_TOOLS").pipe(Config.withDefault(false)),
});

export class AppConfig extends Context.Service<AppConfig, Config.Success<typeof settings>>()(
  "@sslo/server/AppConfig",
) {
  static readonly layer = Layer.effect(AppConfig, Effect.map(settings, AppConfig.of));
}
