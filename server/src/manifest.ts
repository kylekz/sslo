import { config } from "./config";

/** The first file the game fetches. It decides which server the rest of the session talks to. */
export function manifest(version: string) {
  return {
    ActiveVersion_Android: version,
    ActiveVersion_IOS: version,
    ServerUrl: `${config.publicUrl}/api`,
    /** The terms screen appears when this is newer than the last version accepted, so 0 means there are none. */
    TermsVersion: "0",
    MusicRankServerUrl: `${config.publicUrl}/ranking`,
    /** Tells the client our replies are plain JSON. */
    Cryption: "0",
    OfferwallSuffix: "",
    /** Any value here puts the game into maintenance mode. */
    MaintenanceUrl: "",
    ProbabilityUrl: `${config.publicUrl}/probability`,
    DateOfBirth: "0",
    TesterIp: [],
    TitleBackgroundUrl: "",
    TitleBackgroundCount: "0",
    TitleBackgroundVideoUrl: "",
    DalcomAccountDev: "0",
    AssetLoadingVersion: "1",
  };
}
