# Rupok for Android

The web board (`apps/board`) full screen in a WebView, for Android smartboards
and tablets. One APK for every processor. Android 7 or later, with Android
System WebView 111 or later.

## Build

Needs the Android SDK (`ANDROID_HOME`) and a JDK 17+; takes a few seconds.

```sh
apps/android/build.sh                 # uses apps/board/dist
apps/android/build.sh path/to/dist    # e.g. the rupok-web-dist artifact of the "Web build" workflow
apps/android/test/run.sh              # file saving and sign-in, no device needed
```

The APK is signed with your debug key unless `RUPOK_KEYSTORE`,
`RUPOK_KEY_ALIAS` and `RUPOK_KEYSTORE_PASS` are set. Android only updates an
app signed with the same key, and uninstalling deletes its lessons, so give
teachers only APKs signed with the release key.

## How it works

- The APK carries the board and serves it at `https://rupok.app/board/`, so it
  starts without internet. Everything else (Rupok Cloud, embeds) is the network.
- Updates: the site's service worker installs new versions, as on the web
  (`docs/offline.md`). A new APK is needed only when this folder changes.
- Opening and saving use Android's file picker, so USB sticks work.
- Google does not allow sign-in in a WebView: it happens in the browser, with
  the desktop app's flow.

## Not there yet

- Voice typing (WebView has no speech recognition), drawing over other apps,
  Connect AI through a program on the same device.
- Opening an `.rpk` from a file manager: use Open in Rupok.
