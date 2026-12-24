#!/bin/zsh
# Drives the game in the emulator. Usage: phone.sh boot | install | start | stop | reset | shot <file> | tap <x> <y> | type <text> | log
source ${0:A:h}/env.sh
root=${0:A:h:h:h}
game=com.dalcomsoft.sslo
# "bun run prod packages/toolkit/phone.sh install" installs the one for the server in .env.prod
game_files=$(sed -n 's/^GAME_FILES=//p' $root/${COMPOSE_ENV_FILES:-.env})
patched=$root/${game_files:-work}/patched
# Granting these up front keeps the system dialogs from covering the game
grant() { for name in POST_NOTIFICATIONS READ_PHONE_STATE READ_MEDIA_{IMAGES,VIDEO,AUDIO}; do adb shell pm grant $game android.permission.$name; done }
case $1 in
  boot)
    emulator -avd sslo -no-snapshot-save -no-boot-anim >/dev/null 2>&1 &!
    adb wait-for-device shell 'while [ "$(getprop sys.boot_completed)" != 1 ]; do sleep 1; done' ;;
  install)
    adb install-multiple -r $patched/$game.apk $patched/config.arm64_v8a.apk && grant ;;
  start) adb logcat -c; adb shell monkey -p $game -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1 ;;
  # The game only remembers which files it has when it goes to the background. Otherwise it may keep outdated ones
  stop) adb shell input keyevent KEYCODE_HOME; sleep 1; adb shell am force-stop $game ;;
  reset) adb shell pm clear $game; grant ;;
  shot) adb exec-out screencap -p > $2 && sips -Z ${3:-1000} $2 >/dev/null ;;
  # Coordinates are in the 1000 pixel wide screenshots that "shot" takes
  tap) adb shell input tap $(( $2 * 2400 / 1000 )) $(( $3 * 2400 / 1000 )) ;;
  # Into the field that was tapped before. Closes the keyboard afterwards
  type) adb shell input text $2; sleep 0.5; adb shell input keyevent KEYCODE_ENTER ;;
  log) adb logcat -d -s Unity:V AndroidRuntime:E DEBUG:F libc:F -v brief | sed -E 's/^.\/[A-Za-z]+ *\( *[0-9]+\): ?//' | grep -Ev '^$|^[A-Za-z0-9_.<>`]+(\.[A-Za-z0-9_<>`]+)*:[A-Za-z0-9_.<>`|]+\(|AVProVideo' ;;
esac
