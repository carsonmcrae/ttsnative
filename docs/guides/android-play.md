# Google Play preview

Use the [on-device reader](mobile.md) without a TTSNative account or a hosted TTSNative server.
Light remains available when Google Play cannot connect. Both tiers can read and export
previously saved books. An expired subscription must never trigger deletion of a book.

## Choose a build

| Build               | Use                                                     | Purchase behavior                                                |
| ------------------- | ------------------------------------------------------- | ---------------------------------------------------------------- |
| SDK-only Light      | Local speech and reading tests                          | No billing library or network permissions                        |
| SDK-only Pro test   | Exercise library tools on an isolated test installation | Test-only app ID and flag, no payments                           |
| Play release bundle | Internal Play testing after setup                       | Google Play Billing 9.2.1 with a configured licensing public key |

The ordinary Light APK and the Play release share the same provisional application ID.
Use a disposable Android user profile for development. Keep an external reader copy of every
book before replacing a build signed with a different key. Do not use a real library for testing.

## Build from the repository root

Use JDK 17 or 21, Gradle 9.9.3, Android SDK platform 36 and Build Tools 36.0.0. Set
`ANDROID_HOME` to the SDK directory. After `npm ci` and `npm run setup`, run

```sh
npm run mobile:build
npm run mobile:test
npm run security
gradle -p apps/mobile/android-play resolvePlayLibraries assembleRelease bundleRelease lintRelease
```

Find the unsigned bundle under `.tools/android-play/outputs/bundle/release/`.
The companion unsigned APK is for inspection. A build without a configured key hides
purchase controls and never connects the billing client. The public CI build intentionally
uses this configuration. No Play account credentials, signing files or console secrets belong
in the checkout or the build.

The separate Gradle project locks the compile and runtime dependency graphs. For an approved
SDK update resolve both graphs with `resolvePlayLibraries --write-locks`, review the complete
diff and licences, and run the advisory audit and both Android builds before merging.
Regular CI must resolve the existing locks without rewriting them.

## Configure internal testing

1. Confirm the application ID `com.ttsnative.reader` and Play App Signing setup in the
   maintainer's Play Console. Keep the upload key under owner control.
2. Create one auto-renewing subscription `ttsnative_pro` with base plans `monthly`
   (one month) and `annual` (one year). Configure local prices, territories, taxes,
   renewal and cancellation disclosures. The app offers only a single recurring price per
   base plan. It filters out trials, promotional offers, installments and unknown periods.
3. For a protected build only, supply the app's **public licensing key** from Play Console
   as unwrapped base64 in `TTSNATIVE_PLAY_PUBLIC_KEY` at build time. It is embedded in the
   app. Never use a private key, service account or upload credential as this value.
4. Test the signed build on the Play internal track with license testers. Test both
   plans, localized pricing, user cancellation, delayed payment approval and rejection,
   account changes, interrupted acknowledgments, restore after reinstall, suspension,
   refund, grace periods, expiry, offline startup and loss of connectivity during checkout.
   Use settings to open subscription management. Confirm switching accounts removes
   access on the next successful check without destroying books.
5. Before distribution review the store SDK's data disclosures, notices and privacy policy,
   restrictions on device backups and the app's subscription terms. Record real test evidence
   and obtain separate approval for any store upload.

## Trust and recovery

Only the platform client contacts Google Play. No document text is passed to the billing SDK.
The embedded reader is limited to its packaged assets and network loads are blocked. The
three builds use the Android foreground service and media playback permissions for optional
[background narration](mobile.md#listen-with-the-screen-locked). The playback service is private.
The store variant's merged manifest also requests billing, internet and network state permissions
and an application-scoped non-exported receiver permission. It requests no location permission.
All Android variants disable automatic backups and explicitly exclude private data from Android
12+ cloud backups and device transfers. Use **Export reader copy** before changing devices.

The native adapter rechecks ownership before checkout and on return to the app. It fetches
current offers and requires another tap if the displayed price has changed. It verifies
the Play signature on the original purchase data, package, product, completed state and
suspension status before unlocking Pro. The reader never receives a receipt or purchase token.
A cancellation or pending payment cannot grant access. The app acknowledges verified purchases
after granting access, retries transient acknowledgment failures and checks again at startup
or restore. Never repeat a charge automatically.

Google Play may refund a purchase if it is not acknowledged in time. An on-device check
cannot provide the independent verification or continuous notification handling of a trusted
backend. The store can return cached ownership while offline. New sessions start in Light
until the platform reports a valid purchase. Within a session, a failed refresh does not
erase a previously verified entitlement. Use **Restore purchases** after reconnecting.
See [Google's integration guide](https://developer.android.com/google/play/billing/integrate)
and [purchase security guidance](https://developer.android.com/google/play/billing/security).
