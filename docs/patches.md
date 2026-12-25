# What we change in the game

Everything that differs from the original SuperStar LOONA 3.12.4, on Android and iPhone, and in the data tables it downloads. Compared file by file with the originals.

We replace addresses in its text, a few settings, and rows of its tables. About 15 instructions in its code are changed, to [switch off the ads and trackers](#ads-and-trackers). The iPhone version also loads a small library of ours. Everything else is decided by [our server](server.md). Windows and buttons of our own are in [mod.md](mod.md), and only in games built with `--test-tools`.

| Script in `packages/toolkit`             | Reads                                | Writes                                                 |
| ---------------------------------------- | ------------------------------------ | ------------------------------------------------------ |
| `game/android.ts` (`sslo build android`) | The Android game in `content/`       | Two signed APKs in `work/patched/android`              |
| `game/iphone.ts` (`sslo build iphone`)   | The decrypted IPA in `content/`      | `work/patched/SuperStarLOONA.ipa`, unsigned            |
| `iphone.sh` (`sslo iphone sign`)         | That IPA                             | The signed app in `work/iphone`                        |
| `game/assets.ts` (`sslo build tables`)   | The [dump](asset-tables.md#the-dump) | `work/cdn` for the game, `work/catalog` for the server |

In the tables below, **seen live** is "yes" if a doc or the git history says that the running game showed it. Everything else was read from code and files.

## Addresses

Both patchers use the same two lists in `game/addresses.ts`. They replace each address wherever it appears in the game's data files, and stop if one is not found.

**`SERVED`: addresses that now lead to our server.** `…` is `PUBLIC_URL`.

| Original                                                           | Becomes        | Times | File | Used for                                                                                                                                                             | Seen live |
| ------------------------------------------------------------------ | -------------- | ----- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| `https://s3.ap-northeast-2.amazonaws.com/superstar-loona/version/` | `…/version__/` | 1     | K    | The [manifest](boot-flow.md), which names the game server and so decides every later call                                                                            | Yes       |
| `https://d3exy8s96shf22.cloudfront.net/`                           | `…/cdn__/`     | 5     | T    | Sounds and beatmaps of the tutorial song. The app has its own copies                                                                                                 | No        |
| `http://d3exy8s96shf22.cloudfront.net/`                            | `…/cdn__/`     | 12    | T    | The 12 pictures of the [tutorial](boot-flow.md#in-game-tutorial). Without them it cannot be played                                                                   | Yes       |
| `https://sslo-login.dalcomsoft.net/`                               | `…/queue__/`   | 2     | K    | The [login queue](boot-flow.md#login-queue): `/enter` at every start, and `/leave` when the game goes to the background with a number, which our server always gives | No        |
| `https://oauth.dalcomsoft.net/v1/`                                 | `…/id__/`      | 22    | M    | Usernames and passwords, see [accounts.md](accounts.md#account-service)                                                                                              | Yes       |
| `https://account.dalcomsoft.com/`                                  | `…/p__/`       | 4     | K    | Terms and privacy policy, at the first start, in the settings and while creating an ID. Ours are in `http/InfoPages.ts`                                              | Yes       |
| `https://{0}account.dalcomsoft.com/`                               | `…/p__/`       | 1     | K    | A form for people who say that they are under 14. Ours says that an ID is only for older ones. It opens in the phone's browser                                       | Yes       |

**`BLOCKED`: Dalcomsoft's services that must not be contacted.** They become `https://______.invalid/`. The `.invalid` ending is reserved, so it never leads anywhere.

| Original                                 | Times | File | Used for                                                                                                                                                                                                          |
| ---------------------------------------- | ----- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `https://fb.dalcomsoft.net/`             | 2     | M    | Gets the push token with the player's ID, language and device ID after a login or a change of the language, and is told when a notification opened the game                                                       |
| `https://failedsong.dalcomsoft.net/`     | 1     | M    | Is told about failed and abandoned songs. The game ignores the reply                                                                                                                                              |
| `https://oauth-dev.dalcomsoft.net/`      | 22    | M    | The test version of the account service. Our manifest does not select it (`DalcomAccountDev`)                                                                                                                     |
| `http://d13i7sjdvvio90.cloudfront.net/`  | 49    | E    | One of the original CDNs. The first start asks it for the emblems of 49 other games, for the loading animation. The game goes on without them, and later starts use a list made from our tables. **Seen live**    |
| `support.superstar.loona@dalcomsoft.com` | 1     | K    | The support button in the settings wrote an email there, with the player's name and ID, and the model and language of the phone. Now the button [opens our page](#ads-and-trackers), and nothing uses the address |

[Watching the network](#watch-the-network) shows that all of them stay silent on Android.

| File | Android, below `assets/bin/Data/`                                                                       | iPhone, below `Data/`                  |
| ---- | ------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| K    | `b2b985fc229831f4183e8e523e2879de`, the `KeyVaultData` asset                                            | `resources.assets`                     |
| T    | `3e1581403ba906648b8de058d3f694c3` (song and background) and `51d5b7dfb9dd37b4c95665fbe670d077` (cards) | `resources.assets`                     |
| E    | `../../ss/image/emblem/loading.csv`                                                                     | `Raw/ss/image/emblem/loading.csv`      |
| M    | `Managed/Metadata/global-metadata.dat`, the text of the C# code                                         | `Managed/Metadata/global-metadata.dat` |

**The padding.** A new address must be exactly as long as the old one, so `pad` fills it up with underscores: `http://10.0.2.2:8080/id________/token`. `removePadding` in `apps/server/src/http/App.ts` takes them out again before the server looks for a route.

## Android

| Change                                                           | Why                                                                                                                | Without it                                                                                                         | Code                      | Seen live |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ | ------------------------- | --------- |
| `buildDate` in `assets/bin/Data/boot.config` is the current time | The game copies `global-metadata.dat` to storage at its first start, and only does so again when this date changes | After an update the game keeps its old text. New addresses have no effect, and blocked ones still reach Dalcomsoft | `renew_build_date`        | Yes       |
| Both APKs are signed with our key                                | Any change breaks the original signature, and Android wants the same one on every part                             | Android refuses to install it                                                                                      | `sign`, `create_keystore` | Yes       |

- `config.arm64_v8a.apk`, which holds the libraries, only gets the new signature.
- Signing also removes `stamp-cert-sha256`, a mark from Google Play.

## iPhone

iOS reads `global-metadata.dat` from the app itself, so there is no build date to renew. The IPA has to be decrypted first, see the [README](../README.md#iphone).

| Change                                                                                            | Why                                                                                       | Without it                                        | Code                           | Seen live |
| ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------- | ------------------------------ | --------- |
| `GADApplicationIdentifier` in `Info.plist` is Google's public test ID                             | The game's own ID brings up a consent form for ads                                        | The form covers the title screen                  | `SETTINGS` in `game/iphone.ts` | Yes       |
| `FacebookAutoLogAppEventsEnabled` and `FacebookAdvertiserIDCollectionEnabled` are false, not true | Facebook's SDK reports what happens in the app                                            | It reports to Facebook                            | `SETTINGS` in `game/iphone.ts` | No        |
| `GADDelayInitialization` is true                                                                  | Google's code looks for it at launch, and then does nothing. It is not in their documents | It checks whether `www.google.com` can be reached | `SETTINGS` in `game/iphone.ts` | No        |
| `MinimumOSVersion` is 13.0, not 12.0                                                              | The first version with scenes                                                             | iOS 12 would accept a game it cannot run          | `SETTINGS` in `game/iphone.ts` | No        |
| `UIApplicationSceneManifest` is new and names `SceneAdapter`                                      | [The iPhone Duo's screen](#filling-the-iphone-duos-screen)                                | iOS closes the game                               | `SETTINGS` in `game/iphone.ts` | Yes       |
| The SDK version in the executable `SuperStarLOONA` is 27.1, not 17.2                              | Same                                                                                      | A black strip on the outer screen                 | `adapt` in `game/iphone.ts`    | Yes       |
| The executable loads `Frameworks/SceneAdapter.dylib`, which is new                                | Same                                                                                      | iOS closes the game                               | `adapt`, `SceneAdapter.m`      | Yes       |
| The `_CodeSignature` folders are left out                                                         | They no longer fit                                                                        | Nothing. Signing replaces them                    | `change` in `game/iphone.ts`   | -         |
| `iTunesMetadata.plist` is left out                                                                | It describes the purchase, with the country and the Apple account                         | The IPA would contain private data                | `change` in `game/iphone.ts`   | -         |

`sslo iphone sign` then changes the bundle ID from `com.dalcomsoft.sslo` to `org.sslorevival.game` (or `IPHONE_BUNDLE_ID`), because only one Apple account can register an ID. It adds the developer's provisioning profile and signs every framework and the app. Only Xcode can get a profile for a free account, so the script builds the empty app in `iphone/Placeholder.xcodeproj` for it.

### Filling the iPhone Duo's screen

The game was built with the iOS 17.2 SDK, so iOS 27 treats it as an old app and leaves a black strip on the outer screen. Two parts in `packages/toolkit/iphone` fix this:

- **`game/iphone.ts`** raises the SDK version to 27.1. With 27.0 the strip stays. It also writes the command that loads the adapter into the free space before the code of the executable.
- **`SceneAdapter.m`** adds scenes. iOS closes apps with a 27 SDK that do not use them, and this version of Unity predates them.

What the adapter changes:

- **When Unity starts.** Unity stops with "No foreground window scene found at startup" if it starts before its scene is active, so the adapter holds back `application:didFinishLaunchingWithOptions:`.
- **Pausing and resuming.** iOS tells the scene about these instead of the app, so the adapter passes the four calls on to Unity.
- **Side margins that differ from each other.** The Duo's camera only adds one on its own side, which pushed dialogs off the other edge. The adapter hides both, so the camera can cover a little of the interface.
- **The size of the window after the game locks or unlocks rotation,** such as when a song starts. Unity takes the size of `UIScreen.mainScreen`. On an open Duo that is still the outer screen, so songs filled only a corner.

Seen live on iOS 27, on both screens, in both landscape directions, when closing the phone or switching apps during a paused song, and when opening the phone in the lobby. Older versions of iOS have not been tried.

## Data tables

`game/corrections.ts` changes the original tables, and `game/assets.ts` counts the notes. These are all changes to their contents:

| Table and rows                   | Column                           | Change                                                                                   | Why                                                                                                                                                                    | Code                  | Seen live |
| -------------------------------- | -------------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | --------- |
| `gcd` 50, 51, 52                 | `booleanValue`                   | true → false                                                                             | Hides the Google, Facebook and Apple buttons, which our server cannot support                                                                                          | `hide_social_login`   | Yes       |
| `add`, 2,196 new rows            | `years`                          | 2024 again for each year from 2025 to 2030                                               | The table ends in 2024, and the lobby crashes on a day without a row. **It will crash again in 2031**                                                                  | `extend_calendar`     | Yes       |
| `acd`, 360 new rows              | `year`                           | Same                                                                                     | The streak bonuses end in 2024 too. Whether the lobby also crashes without them is **unconfirmed**                                                                     | `extend_calendar`     | No        |
| `mrc`, 245 new rows              | `startAt`, `endAt`               | April 2024 again for each month from December 2026 to the end of 2030                    | The table ends there, and the game shows no reward for a month without rows                                                                                            | `extendRecords`       | Yes       |
| `wrc`, 17 new rows               | `seasonCode`, `startAt`, `endAt` | A season for each quarter from October 2026 to the end of 2030, with the numbers 7 to 23 | The last season ended in March 2024. Without one, there are no world records to see                                                                                    | `extendRecords`       | Yes       |
| `smp` 3000, 4000                 | `unLock`                         | false → true                                                                             | The "+" next to diamonds and coins hangs on a locked tab, see [shop.md](shop.md#tables-we-change)                                                                      | `CORRECTIONS`         | No        |
| `smp` 10000                      | `unLock`                         | true → false                                                                             | Removes a tab for pop-up offers that is dead                                                                                                                           | `CORRECTIONS`         | No        |
| `dis`, all 30 rows               | `sellStartAt`, `sellEndAt`       | → the year 2100, → null                                                                  | Hides diamonds, which cost real money. The rows stay, because login gives their product names to the billing library. Whether it works without them is **unconfirmed** | `withdraw`            | No        |
| `dcs` 1 to 16                    | `sellStartAt`                    | → the year 2100                                                                          | Hides the special items that our server cannot deliver, see [shop.md](shop.md#special-items)                                                                           | `withdraw`            | No        |
| `dcs` 0, the theme exchanger     | `paymentIcon1`                   | 610 → 608                                                                                | It costs diamonds, but showed the icon of an unused currency                                                                                                           | `CORRECTIONS`         | No        |
| `mss` 0 to 5, the daily missions | `conditionCode`                  | 210, 200, 256, 320, 210, 210 → 108, 106, 107, 102, 103, 105                              | The fan build changed them, which gave them the wrong link                                                                                                             |
| `mss` 2                          | `descLocale`                     | 70004106 → 70004107                                                                      | The fan build's text does not name the song                                                                                                                            |
| `lcd` 200200001, 200200002       | New rows                         | "This mission has ended. The list will be updated." and "OK" in all nine languages       | The popup for a mission that ended had no message and no text on its button (`lpd` 6058)                                                                               | `MISSING_TEXTS`       | No        |
| `lcd` 114004403                  | New row                          | "Disconnect" in all nine languages                                                       | The button that turns a member back into a guest had no text, see [account-linking.md](account-linking.md)                                                             | `MISSING_TEXTS`       | Yes       |
| `smesc`, 7 rows                  | `productImage`                   | → `cardselector_R.png`, `_S.png` or `_B.png`                                             | The pictures of these choices are lost. The ones of the usual card selectors look alike                                                                                | `SELECTOR_PICTURES`   | R only    |
| `mgd`, both rows                 | `localeName`                     | Renamed to `integrateLocale`                                                             | The client reads that name. The only copy of the table is the fan build's                                                                                              | `read_tables`         | No        |
| `msd`, 9 songs                   | The three `…PatternCount`        | 21 numbers, counted from the beatmaps                                                    | Stars depend on them                                                                                                                                                   | `correct_note_counts` | No        |

The songs are 7003, 21002, 22001, 23001 and 23002 (all three beatmaps), 24001 and 24002 (easy and normal), 1004 (easy) and 3005 (hard).

Some changes affect all tables:

- **Addresses.** Links to the four original CDNs and to the fan build's own server get our address (`CDN_HOST`). They need no padding.
- **Eight tables without data** are served empty: `hgd`, `ltp`, `und`, `php`, `fds`, `spt`, `mct` and `mc`.
- **Missing pictures and sounds** are answered with a blank picture or silence, because one failed download can stop the start (`STAND_INS`).
- **The list of download sizes** (`AssetURLData`) is made new, and the game is told that there are no zip packs (`write_files`).

Other differences from the JSON files that the fan build made itself are not ours. `sslo dump` prefers what the CDN last sent and what the client had saved, so it does not take over the fan build's edit of `gcd` 60010, for example.

Six tables already contain changes by the fan build, such as links to its own server: `tmd`, `atd`, `mgd`, `grd`, `msd` and `cdd`. We have no original versions to compare them with.

When the admin panel publishes something, the server changes some of these tables again, see [server.md](server.md#what-the-admin-panel-publishes). The format of the tables is in [asset-tables.md](asset-tables.md).

## Without the tutorial

Only with `sslo build … --skip-tutorial`, or `SKIP_TUTORIAL=true` in the settings. `TutorialControl.get_InGameTutorialDone` always answers yes, so the title screen does not ask whether to play the [tutorial](boot-flow.md#in-game-tutorial). Nothing else uses it. **Seen live** on Android.

## Ads and trackers

At its first start, before anybody accepts the terms, the original looks up about 25 addresses of advertising and tracking services. Firebase reports to Dalcomsoft's own project. We switch all of it off, in `game/code.ts`, which both patchers use.

**Seen live** on Android on December 24, 2026: from a first start through signing up, a song and the settings, the game sent about 335,000 packets to our server and none to any other address. The rest is only as sure as the code we read. **On the iPhone,** the game starts and works with these changes, and the question about tracking no longer appears (**seen live**). Its network traffic has not been watched.

**Changes in the compiled C# code** (`ANDROID_CODE` and `IPHONE_CODE`). Most make a method return at once:

| Method                                                                                                    | What it would start                                                                                                                                       |
| --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `FirebaseControl::Initialize`                                                                             | Firebase, and the title screen waits for it. Without the test whether it has started already, the game goes on at once, also without Google Play services |
| `FirebaseControl::OnDestroy`, `DeepLinkControl::Start`                                                    | Firebase too, because its classes start it when they are first used. `DeepLinkControl` only handles links with coupons                                    |
| `GoogleMobileAdsScript::InitADX`, `StartPreload`                                                          | Google ads and all networks behind AdX: AppLovin, Pangle, Fyber, Unity Ads, Meta, Kakao, AdPie, Mintegral                                                 |
| `TrackingControl::Open`, `SetUserID`, `TapjoyComponent::Start`, `ADControl.OfferwallTapjoy::SetPlacement` | Tapjoy                                                                                                                                                    |
| `AdPopcornControl::get_IsOnAdPopcorn`                                                                     | AdPopcorn, in Korea. It now answers no                                                                                                                    |
| `FacebookControl::Init`                                                                                   | Facebook. Signing in with it would crash now, but its buttons are hidden (`gcd` 51)                                                                       |
| `UnityServices::InitializeAsync`                                                                          | Reports of the billing library. It jumps to `Task.CompletedTask`, so the shop goes on                                                                     |
| `SettingAssist::OnEventSupport`                                                                           | An email to Dalcomsoft. It jumps to `OnEventTermAndCondition`, so both buttons open `/terms`                                                              |
| `+[FBUnityInterface load]`, only iPhone                                                                   | Facebook, which starts there without C#. No setting in `Info.plist` stops that                                                                            |
| `application:didFinishLaunchingWithOptions:`, only iPhone                                                 | The question whether the app may track the player                                                                                                         |

**The rest:**

- **Android's manifest** (`change_manifest`): 124 entries of these services are gone. Android starts some of them with the app, before any code of the game, such as `FirebaseInitProvider` and `FacebookInitProvider`. So are the permissions for the advertising ID, and a list of 160 other apps, such as banks, that ad networks look for on the phone.
- **Unity's own reports** (`UNITY_SETTINGS`): the first byte of `UnityConnectSettings` in `globalgamemanagers` is a switch for all of its cloud services.

**What no longer works:** push messages, coupons in links, and signing in with Google or Facebook, which was hidden already. On the iPhone, the game no longer registers for local notifications itself (**unconfirmed** whether they still appear).

**Do not patch `TapjoyUnityInit::Awake`.** Another part of Tapjoy uses what it creates in every frame.

### Watch the network

This counts what the game itself sends in the emulator, to our server and to anywhere else. Lookups of names are not in it, because Android does those. `tcpdump` shows them, together with those of all other apps.

```bash
adb root
adb shell dumpsys package com.dalcomsoft.sslo | grep -m1 userId
adb shell "iptables -N GAME; iptables -A GAME -d 10.0.2.2 -j RETURN; iptables -A GAME -j RETURN; iptables -I OUTPUT -m owner --uid-owner <userId> -j GAME"
adb shell iptables -nvL GAME     # the same with ip6tables
adb shell 'tcpdump -l -n -i any udp port 53'
```

## Not blocked

- **The store's billing service**, Google Play or the App Store. The game connects to it, but [no purchase can begin](shop.md#real-money).
- `sslo-portal.dalcomsoft.net/support` and `/forgot` are in table `erd`, rows 1101 and 1102. Nothing opens them. `/forgot` belongs to "forgot password" in the old email login, whose button is always hidden (`TitleLoginPopup.OnBuild`).
- `dn-qmtt.5dsy.cn` is in table `erd`, row 101. Nothing was found that asks for it.
- `dalcomsoft.com` is in `AndroidManifest.xml`, for web links that open the game. The game does not contact it.
- Links to the App Store, Google Play and Twitter.

The packages contain more addresses, but only in the code of services that never start, in examples, fonts and certificates.

## Building for another address

The address of the server is in the app, in every table and in the server's settings. All three have to match:

Set `PUBLIC_URL` in `.env`, and `HOST` too, so that other devices can reach the server. Then:

```bash
sslo build tables android    # or iphone
sslo up                      # the server
```

A server of your own next to the one for development has its settings in `.env.prod`, see [deployment.md](deployment.md#next-to-development-on-the-same-computer). `sslo --prod` uses them.

- **`PUBLIC_URL` can have 27 characters at most**, with `http://` and the port. The shortest limit comes from `https://sslo-login.dalcomsoft.net/`: 34 characters, minus 7 for `/queue/`. The patchers stop if it is too long.
- HTTP and HTTPS both work.
- `.env` starts with the emulator's `http://10.0.2.2:8080`. `build iphone` refuses that one, because an iPhone cannot reach it.
- A folder has the tables and games for one address at a time. `GAME_FILES` names another one.

## Adding a patch

### Choose the smallest change

1. **A reply of the server**, if the game asks for it.
2. **A row of a table.** Players get it at their next start. Add it to `CORRECTIONS`, or write a function like `withdraw` and call it in `read_tables`. What staff should decide belongs into the [admin panel](admin.md).
3. **Text or a setting in the app.** Every player has to install the new build.
4. **The game's code.** Find the method with `sslo code`, and add a change for each version in `game/code.ts`: the place in the file, the bytes that are there, and the new instructions. In `libil2cpp.so` and `UnityFramework`, the address of code is also its place in the file. Keep it to a few instructions, such as returning at once or jumping to another method with the same parameters. Methods in Objective-C, such as Unity's own on the iPhone, can also be replaced in `SceneAdapter.m`.

### Find the text

`sslo setup` puts the original files into `work/app`. This finds the files with a text:

```bash
grep -rlaF 'sslo-login' work/app/base
```

`global-metadata.dat` has all text of the code in one block, and a list with the length and position of each string. This prints whole strings, and where they are:

```bash
sslo text android oauth.dalcomsoft
```

`sslo code android 'Class::method'` shows the code of a method with the strings it uses, and with `--callers` what calls it. Both also work with `iphone`. Search for exact text, because `KeyVaultData` and the metadata also contain keys, which must not be printed.

### Change an address

1. Add it to `SERVED` with a path on our server, or to `BLOCKED`. Write it as it is in the files, with `http://` or `https://`, and end it with `/`. If both exist, add both. The patchers stop unless they find it on Android and on the iPhone.
2. For `SERVED`, add the route in `apps/server/src/http`, and the first part of the path to the pattern in `removePadding`.
3. Check that its length minus the path is at least 27. Otherwise the limit for `PUBLIC_URL` gets shorter.

**Why the length is fixed:** the metadata lists the position of every string, and Unity's assets store the length of a text before it and the size of each object. Longer or shorter text would move everything behind it. So the new text can be shorter only with padding that does no harm, and never longer. `BLOCKED` needs at least 17 characters.

**What the patchers do not reach:** they only search `assets/bin/Data/` and `assets/ss/` in the main APK, and `Data/` in the IPA, one file at a time. They do not find text in `classes.dex`, in libraries, in Android's other assets, or where Android's `.split` files cut it in two.

### Change something else

- **Another file:** add a case to `change` in `game/android.ts` or `game/iphone.ts`. It gets the name and content of each file, and returns the new content, or `"drop"` to leave the file out. `main` in `game/iphone.ts` shows how to add a file.
- **A setting on the iPhone:** add it to `SETTINGS` in `game/iphone.ts`.
- **A setting on Android:** there is no code for it yet. `AndroidManifest.xml` is in a binary format.
- **Always keep the new build date.** Without it, players who update keep the old text.

### Signing

- **Android:** the first run creates `work/debug.keystore`. Keep this file. Android does not install a build with another key over the old one, and removing the game deletes the login of a guest. The original game has to be removed first for the same reason.
- **iPhone:** `sslo iphone install` signs and installs. Any change after that needs a new signature.

### Check the result

1. List the files that differ:

   ```bash
   list() { unzip -v $1 | awk '{print $8, $7}' | sort; }
   diff <(list work/app/packages/com.dalcomsoft.sslo.apk) <(list work/patched/android/com.dalcomsoft.sslo.apk)
   ```

   Today these are `AndroidManifest.xml`, `boot.config`, `global-metadata.dat`, `loading.csv`, the three [assets](#addresses), `stamp-cert-sha256` and the signature. For the iPhone, compare the IPA in `content/` with the one in `work/patched`: `global-metadata.dat`, `resources.assets`, `loading.csv`, `globalgamemanagers`, `Info.plist`, the executable, `UnityFramework`, `SceneAdapter.dylib`, `_CodeSignature` and `iTunesMetadata.plist`.

2. Look for hosts of Dalcomsoft and its CDNs that are left. Today this only prints `dalcomsoft.com`, from the ends of email addresses:

   ```bash
   unzip -p work/patched/android/com.dalcomsoft.sslo.apk 'assets/*' | grep -aoE '[a-z0-9.-]*(dalcomsoft\.(net|com)|cloudfront\.net)' | sort | uniq -c
   ```

3. For a table, compare `work/catalog/<table>.json` from before and after `sslo build tables`.
4. Install it **over** the previous build in the emulator with `sslo emulator install`, and try it. `sslo emulator log` shows Unity's messages.
5. Add it to this document, with what happens without it and whether you saw it live.
