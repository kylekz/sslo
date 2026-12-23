import { Config, Effect, Layer, Logger, Option } from "effect";
import { FetchHttpClient } from "effect/http";
import { Otlp, OtlpSerialization } from "effect/observability";

/** Readable lines while developing, and one JSON object per line for log collectors in production. */
const LoggerLive = Layer.unwrap(
  Effect.map(Config.String("NODE_ENV").pipe(Config.withDefault("development")), (environment) =>
    Logger.layer([environment === "production" ? Logger.consoleJson : Logger.consolePretty()]),
  ),
);

/** Sends traces, metrics and logs to a collector when the standard OTEL_* variables name one. */
const TelemetryLive = Layer.unwrap(
  Effect.map(Config.option(Config.String("OTEL_EXPORTER_OTLP_ENDPOINT")), (endpoint) =>
    Option.isNone(endpoint)
      ? Layer.empty
      : Otlp.layerFromConfig({ resource: { serviceName: "sslo-server" } }).pipe(
          Layer.provide([OtlpSerialization.layerJson, FetchHttpClient.layer]),
        ),
  ),
);

export const ObservabilityLive = Layer.provideMerge(TelemetryLive, LoggerLive);
