import { createCsrfMiddleware, createStart } from "@tanstack/react-start";
import { errorMaskingMiddleware, sessionMiddleware } from "./lib/server/middlewares";

/** Another website must not be able to use an admin's cookie to change the game. */
const csrfMiddleware = createCsrfMiddleware({
  filter: (context) => context.handlerType === "serverFn",
});

export const startInstance = createStart(() => ({
  requestMiddleware: [csrfMiddleware, sessionMiddleware],
  functionMiddleware: [errorMaskingMiddleware],
}));
