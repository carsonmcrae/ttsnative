# On-device phone previews

These are internal iPhone and Android projects. They run without a paired desktop or a TTSNative
account. The existing phone browser on a home network still connects to the user's computer.
These are separate libraries. There is no synchronization service.

## What runs on the phone

| Capability                                                                      | Light    | Pro      |
| ------------------------------------------------------------------------------- | -------- | -------- |
| Paste and read text, change speed, choose installed voices                      | Included | Included |
| Open UTF-8 text, Markdown or a reader copy, jump between passages, enlarge text | Included | Included |
| Export drafts, open, export or remove a previously saved book                   | Included | Included |
| Save to library, resume at the saved passage, add bookmarks                     | —        | Included |
| Find passages, navigate Markdown headings, set a sleep timer                    | —        | Included |

One free listing per store keeps existing books in the same app when access changes.
The two phone targets run the same reader. Pro controls require a current entitlement.
The iPhone preview uses StoreKit 2. The standard Android preview exposes only Light. A separate test-only app can exercise Pro offline.
There is no way to buy access in the Android preview. Web tests can simulate both tiers.

Speech uses the system synthesizer in the foreground. Pause restarts the passage on resume.
Install the voice first and test in airplane mode. Android requests voices advertised as
local. Check your selected engine's privacy settings. Switching apps stops narration.
No app-hosted server, cloud library, analytics, microphone or desktop model download is needed.
A document provider, share destination or system backup can use the network at the user's direction.
Subscriptions use the platform store. Store purchases do not cross between vendors.

The desktop has more import formats, a full manuscript editor, Kokoro, voice cloning,
audiobook export, automatic external backups and managed recovery. These need dedicated
phone implementations and device testing. No phone preview makes a desktop library compatible
by copying its files.

## Protect a book

A draft or opened file is temporary. Save a book in Pro to keep it in the app's local IndexedDB.
To move a book or keep it outside the app, open it and choose **Export reader copy**. Store
the JSON file separately and reopen it on the other phone before removing the original.
Test a restore by checking title, text, position and bookmarks. A copy gets a new local identity.
Declining a purchase, loss of access and app updates must leave existing books accessible.
Reader copies are unencrypted. Anyone with the file can read it. Uninstalling or clearing
app storage can erase the library.

The `ttsnative-reader/1` format contains plain text, title, cursor and bookmark offsets in UTF-16
code units. The limits are 500,000 code units for text, 10,000 bookmarks and 4 MB for a file.
Unknown formats and invalid offsets are rejected. This format cannot recover desktop manuscript
history, formatting, recordings or metadata. Keep the original document and desktop backups.

## Build and check

1. From a clean checkout run `npm ci`, `npm run setup` and `npm run mobile:build`.
2. Run `node --test "scripts/mobile/*.test.mjs"` and `npm run mobile:test` with the project's
   Chromium and WebKit versions installed. These tests simulate phone messages and purchases.
3. On macOS open `apps/mobile/ios/TTSNative.xcodeproj` in Xcode, select the TTSNative scheme
   and run on an iPhone simulator with iOS 16 or later. The Debug scheme points to
   [a local StoreKit configuration](../../apps/mobile/ios/Preview.storekit). Its sample prices
   are only for Xcode testing. Confirm the test environment before initiating a transaction.
   The build generates the icon catalog and version settings from the repository.
4. For Android use JDK 17, Gradle and the installed Android SDK platform 36 with Build Tools
   36.0.0. Set ANDROID_HOME and run `gradle --offline -p apps/mobile/android assemble`.
   For Pro device testing run the same command with `-PproPreview=true`. The APKs are in
   `apps/mobile/android/build/light` and `apps/mobile/android/build/test-pro`. Sign a copy of
   each TTSNative.apk with an isolated development key. Install on Android 11 or later with
   `adb install` for Light or `adb install -t` for the separate test-only package.
   The latter has its own storage and requires both the test application ID and Android test-only
   flag. It cannot sell a subscription or transfer Pro access to the standard app.

The Mobile workflow compiles both previews, checks their embedded reader and runs CodeQL.
Keep shared behavior in `apps/mobile/src` and isolate platform APIs in the two native targets.
Use shared, portable web utilities for desktop and mobile. See [feature declarations](../../.changes/README.md#native-previews).
A green workflow does not publish a build or prove device parity.

## Before external testing

- Confirm the provisional identifier `com.ttsnative.reader` and select the maintainer's Apple team.
  In App Store Connect create a single subscription group with monthly and yearly auto-renewing
  products `com.ttsnative.reader.pro.monthly` and `com.ttsnative.reader.pro.annual`.
  Choose prices and territories there. Verify localized prices, restore, pending transactions,
  upgrades, cancellation, expiry, refunds and grace periods with StoreKit testing and sandbox accounts.
- Before enabling Android Pro, review and pin Google Play Billing and its transitive inventory,
  configure monthly and annual base plans, verify store purchases, acknowledge completed purchases,
  handle pending purchases and test restoration and revocation. Prepare an Android App Bundle
  and use internal testing. An offline-only entitlement design limits independent fraud checks.
- Supply store artwork, privacy policy, subscription terms and disclosures, signing identities,
  accessibility review and licenses. Run real device tests for voice availability, interruptions,
  airplane mode, restart, upgrade, full storage, large books, export and restore. Use synthetic
  text. Check that no document is sent to an app server. Obtain approval before publication.
