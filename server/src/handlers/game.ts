import { z } from "zod";
import { koreanMonth } from "../koreanTime";
import { completePlay, startPlay } from "../plays";
import { Code, fail, ok, route, type Handler, type Handlers } from "../protocol";

const start: Handler = route(z.tuple([z.number(), z.unknown(), z.number(), z.number()]).rest(z.unknown()), (params) => {
  const [id, , musicCode, difficulty] = params;
  const play = startPlay(id, musicCode, difficulty);
  return ok({
    /** Despite its name, the client stores this as the session ID and sends it back with the result. */
    musicID: play.id,
    challenge: null,
    yearMonth: koreanMonth(),
    startedAt: play.startedAt,
    simpleNotice: [],
    version: 0,
  });
});

const stageResult = z
  .tuple([
    z.number(),
    z.unknown(),
    z.number(), // session
    z.number(), // score
    z.number(), // miss
    z.number(), // good
    z.number(), // perfect
    z.number(), // superPerfect
    z.number(), // maxCombo
  ])
  .rest(z.unknown());

const complete: Handler = route(stageResult, (params) => {
  const [id, , session, score, miss, good, perfect, superPerfect, maxCombo] = params;
  if (!completePlay(id, session, { score, miss, good, perfect, superPerfect, maxCombo })) return fail(Code.UnknownPlay);
  return ok({
    firstClearReward: null,
    gotchaCardObjectID: 0,
    challenge: null,
    transactionID: session,
    ticketCount: 0,
    reward: [],
  });
});

export const game: Handlers = {
  "Game.getStageStatus": () => ok({ musicList: [], challenge: null, yearMonth: koreanMonth() }),
  "Game.getFavorites": () =>
    ok({
      code: 0,
      linkeds: [],
      groups: [],
      plays: [],
      prevPlayGroups: [],
      prevPlays: [],
      prevPlayAlls: [],
      prevLinkedAlls: [],
    }),
  "Game.stageStart": start,
  "Game.rehearsalStageStart": start,
  "Game.stageComplete": complete,
  "Game.rehearsalStageComplete": complete,
};
