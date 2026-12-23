import { z } from "zod";

const env = z
  .object({
    SSLO_AES_KEY: z.string().length(32),
    /** The network address to listen on. Only this computer can connect by default. */
    HOST: z.string().default("127.0.0.1"),
    PORT: z.coerce.number().int().default(8080),
    /** Address the game uses to reach this server. 10.0.2.2 is the host machine as seen from the Android emulator. */
    PUBLIC_URL: z.url().optional(),
  })
  .parse(process.env);

export const config = {
  aesKey: env.SSLO_AES_KEY,
  host: env.HOST,
  port: env.PORT,
  publicUrl: env.PUBLIC_URL ?? `http://10.0.2.2:${env.PORT}`,
};
