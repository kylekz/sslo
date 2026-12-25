/** Changes in the compiled code of the game: no ads, trackers and support emails, and if wanted, no tutorial. */

/** Instructions of arm64, which both versions run on. */
const RETURN = "c0035fd6";
const RETURN_FALSE = `00008052${RETURN}`;
const RETURN_TRUE = `20008052${RETURN}`;
const NOTHING = "1f2003d5";

const jump = (start: number, target: number): string => {
  const instruction = Buffer.alloc(4);
  instruction.writeUInt32LE((0x14000000 | (((target - start) / 4) & 0x3ffffff)) >>> 0);
  return instruction.toString("hex");
};

/** Instructions to replace, in hexadecimal. Both versions of the game are final, so the places are fixed. */
interface CodeChange {
  /** For whoever looks it up with `sslo code`. */
  readonly method: string;
  readonly offset: number;
  readonly before: string;
  readonly after: string;
}

interface GameCode {
  readonly always: ReadonlyArray<CodeChange>;
  readonly withoutTutorial: ReadonlyArray<CodeChange>;
}

export const ANDROID_CODE: GameCode = {
  always: [
    // The title screen waits for this. Without the test for it, Firebase counts as started, and the game goes on
    { method: "FirebaseControl::Initialize", offset: 0xd32674, before: "08010034", after: NOTHING },
    // These would start Firebase as well
    { method: "FirebaseControl::OnDestroy", offset: 0xd32734, before: "f30f1ef8", after: RETURN },
    { method: "DeepLinkControl::Start", offset: 0x1250674, before: "f44fbea9", after: RETURN },
    // Google ads and all networks behind AdX
    {
      method: "GoogleMobileAdsScript::InitADX",
      offset: 0xd45bac,
      before: "f50f1df8",
      after: RETURN,
    },
    {
      method: "GoogleMobileAdsScript::StartPreload",
      offset: 0xd45dec,
      before: "08c44039",
      after: RETURN,
    },
    { method: "TrackingControl::Open", offset: 0x14e32a4, before: "f30f1ef8", after: RETURN },
    { method: "TrackingControl::SetUserID", offset: 0x14e38a0, before: "f44fbea9", after: RETURN },
    { method: "TapjoyComponent::Start", offset: 0x24ff860, before: "f44fbea9", after: RETURN },
    {
      method: "ADControl.OfferwallTapjoy::SetPlacement",
      offset: 0xce778c,
      before: "f44fbea9",
      after: RETURN,
    },
    {
      method: "AdPopcornControl::get_IsOnAdPopcorn",
      offset: 0x122da10,
      before: "fd7bbfa9fd030091",
      after: RETURN_FALSE,
    },
    { method: "FacebookControl::Init", offset: 0xd2d7d0, before: "f657bda9", after: RETURN },
    // Unity's services only report about the billing library, which works without them: answers Task.CompletedTask
    {
      method: "UnityServices::InitializeAsync",
      offset: 0x259e644,
      before: "ff8303d1",
      after: jump(0x259e644, 0x1e53e74),
    },
    // The support button opens the page with the terms, OnEventTermAndCondition, instead of an email to Dalcomsoft
    {
      method: "SettingAssist::OnEventSupport",
      offset: 0xfe127c,
      before: "f30f1ef8",
      after: jump(0xfe127c, 0xfe1720),
    },
  ],
  // The title screen asks whether to play the tutorial until this says that it is done. Nothing else asks for it
  withoutTutorial: [
    {
      method: "TutorialControl::get_InGameTutorialDone",
      offset: 0x14e60ac,
      before: "f30f1ef8fd7b01a9",
      after: RETURN_TRUE,
    },
  ],
};

/** The same changes in the iPhone version, and two for what starts there without C#. */
export const IPHONE_CODE: GameCode = {
  always: [
    {
      method: "FirebaseControl::Initialize",
      offset: 0x270d898,
      before: "08010034",
      after: NOTHING,
    },
    { method: "FirebaseControl::OnDestroy", offset: 0x270d954, before: "fa67bba9", after: RETURN },
    { method: "DeepLinkControl::Start", offset: 0x26d1d4c, before: "f85fbca9", after: RETURN },
    {
      method: "GoogleMobileAdsScript::InitADX",
      offset: 0x2212d70,
      before: "f657bda9",
      after: RETURN,
    },
    {
      method: "GoogleMobileAdsScript::StartPreload",
      offset: 0x2212fac,
      before: "f44fbea9",
      after: RETURN,
    },
    { method: "TrackingControl::Open", offset: 0x248c038, before: "fc6fbaa9", after: RETURN },
    { method: "TrackingControl::SetUserID", offset: 0x248c65c, before: "f44fbea9", after: RETURN },
    { method: "TapjoyComponent::Start", offset: 0x37ba86c, before: "f44fbea9", after: RETURN },
    {
      method: "ADControl.OfferwallTapjoy::SetPlacement",
      offset: 0x250f844,
      before: "f657bda9",
      after: RETURN,
    },
    {
      method: "AdPopcornControl::get_IsOnAdPopcorn",
      offset: 0x21cb31c,
      before: "fd7bbfa9fd030091",
      after: RETURN_FALSE,
    },
    { method: "FacebookControl::Init", offset: 0x2708fdc, before: "f657bda9", after: RETURN },
    {
      method: "UnityServices::InitializeAsync",
      offset: 0x37dc6e4,
      before: "ff8303d1",
      after: jump(0x37dc6e4, 0x39e4a94),
    },
    {
      method: "SettingAssist::OnEventSupport",
      offset: 0x23ecb70,
      before: "f44fbea9",
      after: jump(0x23ecb70, 0x23ed044),
    },
    { method: "+[FBUnityInterface load]", offset: 0x1f85e8, before: "f44fbea9", after: RETURN },
    // Skips the question whether the app may track the player, which comes up at the first start
    {
      method: "application:didFinishLaunchingWithOptions:",
      offset: 0x14aa8,
      before: "c0000034",
      after: jump(0x14aa8, 0x14ac0),
    },
  ],
  withoutTutorial: [
    {
      method: "TutorialControl::get_InGameTutorialDone",
      offset: 0x248ef48,
      before: "f44fbea9fd7b01a9",
      after: RETURN_TRUE,
    },
  ],
};

/** What someone can choose for a build. */
export interface BuildOptions {
  /** Where the game finds the server, such as http://10.0.2.2:8080. */
  readonly server: string;
  readonly isSkippingTutorial: boolean;
  /** Adds our own library with shortcuts for development. Only on Android. */
  readonly hasTestTools: boolean;
}

export const changeCode = (
  program: Buffer,
  { always, withoutTutorial }: GameCode,
  { isSkippingTutorial }: BuildOptions,
): Buffer => {
  const changed = Buffer.from(program);
  for (const { method, offset, before, after } of [
    ...always,
    ...(isSkippingTutorial ? withoutTutorial : []),
  ]) {
    if (program.toString("hex", offset, offset + before.length / 2) !== before)
      throw new Error(`${method} is not where it should be. Is this version 3.12.4?`);
    changed.write(after, offset, "hex");
  }
  return changed;
};
