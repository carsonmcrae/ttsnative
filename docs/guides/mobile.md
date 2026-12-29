# On-device phone previews

These are internal iPhone and Android projects. They run without a paired desktop or a TTSNative
account. The existing phone browser on a home network still connects to the user's computer.
These are separate libraries. There is no synchronization service.

## What runs on the phone

| Capability                                                                      | Light    | Pro      |
| ------------------------------------------------------------------------------- | -------- | -------- |
| Paste and read text, change speed, choose installed voices                      | Included | Included |
| Use lock-screen controls and continue reading in the background                 | Included | Included |
| Open UTF-8 text, Markdown or a reader copy, jump between passages, enlarge text | Included | Included |
| Open text PDFs locally on iPhone and Android 15 or later                        | Included | Included |
| Export drafts, open, export or remove a previously saved book                   | Included | Included |
| Edit and replay a passage in a temporary copy and export plain text             | Included | Included |
| Save to library, resume at the saved passage, add bookmarks                     | —        | Included |
| Find passages, navigate Markdown headings, set a sleep timer                    | —        | Included |

One free listing per store keeps existing books in the same app when access changes.
The two phone targets run the same reader. Pro controls require a current entitlement.
The iPhone preview uses StoreKit 2. The standard Android preview exposes only Light. A separate test-only app can exercise Pro offline.
The [Google Play build](android-play.md) is separate from both offline packages. It supports
monthly and annual subscriptions after store configuration. Web tests simulate both tiers.

Speech uses the system synthesizer. By default, it stops when you switch apps or lock the screen.
Install the voice first and test in airplane mode. Android requests voices advertised as
local. Check your selected engine's privacy settings.
No app-hosted server, cloud library, analytics, microphone or desktop model download is needed.
A document provider, share destination or system backup can use the network at the user's direction.
Subscriptions use the platform store. Store purchases do not cross between vendors.

The desktop has more import formats, a full manuscript editor, Kokoro, voice cloning,
audiobook export, automatic external backups and managed recovery. These need dedicated
phone implementations and device testing. No phone preview makes a desktop library compatible
by copying its files.

## Listen with the screen locked

In **Speak**, switch on **Background playback** before tapping **Read aloud**. It starts
off each time the app launches. Use the phone's media controls to pause, resume or skip
passages. Tap **Stop playback** in the reader to end the session. Changing the voice or speed also stops it. Toggling the
mode while listening restarts the current passage. The system player receives the app name and passage
numbers. Book titles, filenames and passage text stay out of the media display.

A phone call or disconnecting headphones pauses narration. Resume when you are ready.
After a pause, speech restarts at the most recent word boundary reported by the voice,
or at the start of the passage if the voice did not supply one. An untimed paused session
expires after ten minutes. A Pro sleep timer continues to count down while paused or locked.
A saved book resumes at passage precision when you reopen it.

The native queue is held in memory and handles up to 20,000 passages within the normal
text limit. For longer books, turn off **Background playback** or open a smaller excerpt.
Closing the app or the operating system reclaiming it can stop speech. Open the reader
again to check your position. Save or export text before leaving a draft unattended.
Android uses a foreground media playback service with a notification. The offline
packages still have no internet permission.

## Read a PDF on the phone

In **Speak**, choose **Open TXT, Markdown, PDF or reader copy**. Pick a local PDF with
selectable text. Light and Pro open a temporary plain-text copy. Moving to the next passage
continues through the pages in order. Check columns, footnotes and headings before saving.
The system text extractor can rearrange columns and omit material stored only in pictures.
No PDF layout, links, embedded media, forms or annotations are carried into the copy.
Your source PDF stays untouched. Android sends imported text as data to the bundled reader
through a channel specific to that page. Text that looks like HTML or JavaScript stays plain text.

- Use iOS 16 or later, or Android 15 or later with S SDK extension 13 or newer. If PDF reading
  is unavailable on Android 15 or later, check for a Google Play system update. On Android 11
  through 14 or devices without the required components, open a UTF-8 text export instead.
- A file can contain up to 4,000,000 bytes. A PDF can have up to 500 pages and 500,000
  UTF-16 units of text, including separators. Export a shorter range if the file exceeds a limit.
- Blank pages, picture covers and other pages without readable text are skipped. The reader shows
  how many were skipped and keeps the original page numbers as you move between passages. For
  example, a blank third page takes you from page 2 to page 4. These page labels apply only to the
  temporary reading copy. Saved books and exported copies retain text and reading positions.
- A scan with no readable text cannot be opened. To include text stored only in pictures, use OCR
  before importing. A page read failure or a limit error rejects the whole file.
  If a PDF requires a password or blocks extraction, use an unrestricted copy you are allowed to read.
- An error leaves the current draft in place. Choose **Choose another file** to retry.
  A delayed result from a timed-out attempt cannot replace a later import.

Extraction runs locally with [Apple PDFKit](https://developer.apple.com/documentation/pdfkit/pdfdocument)
or [Android PdfRenderer](<https://developer.android.com/reference/android/graphics/pdf/PdfRenderer.Page#getTextContents()>).
The app requests access only to the selected document. iOS releases its security-scoped access
after the bounded read. Android gives a fresh isolated service a read-only snapshot and a fixed-size
buffer for text and page positions. No broad storage permission, retained access grant, OCR service or PDF upload is required.
An operating system file provider may download the source if you choose a cloud location.

## Correct a passage

In the 2.10.0 development previews, **Edit passage** stops speech and opens the current
passage in **Speak**. Choose **Apply and replay** to listen from the correction or
**Apply edit** to stay paused. **Cancel** leaves the text alone. Bookmarks in the changed
passage move to its start. Later bookmarks and temporary PDF page labels move with the text.

Edits are temporary. Use **Export plain text** to save a UTF-8 text file for an editor, or
**Export reader copy** to keep the position and bookmarks too. In Pro, **Save to library**
keeps a separate book when you edit a saved title. Your original book stays available.
Save or export before leaving the copy. This reader has no desktop edit history or batch
library controls. The [paired browser](../wiki/Reading-Documents.md#your-library) uses
the computer's library and can select matching documents there.

Before distribution, use both editions offline to edit a saved and an imported passage,
check replay and cancel, and reopen both export formats. Verify the original, shifted
bookmarks and PDF page numbers. Test the iOS share sheet and Android file picker, including
cancel and insufficient space, with a disposable local destination.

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

## Browse a book in Pro

Open a book or start reading a draft. Under **Browse book**, choose **Chapters** for Markdown
headings or **Bookmarks** for saved passages. Type in **Find in book** to search the whole book
without matching case. Each matching passage appears once, even if the word occurs twice in it.
Clear the search or select either list to return to browsing.

Each page shows up to 20 results in reading order. Use the arrows or enter a page number and tap
**Go**. Selecting a result pauses narration and moves focus to that passage. You can return to
**Find in book** immediately to start another search. Tap **Read aloud** to continue.

**Previous chapter** and **Next chapter** jump to the start of the neighboring chapter.
If narration was playing, it continues from there. A heading such as `# The journey` starts a chapter.
Light still offers passage controls and the position slider.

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

The Mobile workflow exercises the Android and iOS speech queues with generated passages.
It checks Android playback permissions, the private media service and the iPhone background
audio declaration. Before distribution, run both editions on physical phones. Lock during
startup, skip while paused, unplug headphones, interrupt with a call, let a timer expire
while locked, reopen a saved book and verify the notification clears after stopping.
Confirm the media display never shows the document or its filename.

The Mobile workflow runs PDF page boundary checks on the JVM and reads generated sample PDFs
with PDFKit on a Mac. It compiles both previews, checks their embedded reader and runs CodeQL.
Before distribution test an actual device picker offline with a multipage text PDF, a mixed
text and scan file, a scan with no text, a protected file, a truncated file and a file over the limit.
Check original page numbers, the skipped count, cancellation, retry, draft preservation, reading
order, speech and relaunch with and without Pro.
Keep shared behavior in `apps/mobile/src` and isolate platform APIs in the two native targets.
Use shared, portable web utilities for desktop and mobile. See [feature declarations](../../.changes/README.md#native-previews).
A green workflow does not publish a build or prove device parity.

## Before external testing

- Confirm the provisional identifier `com.ttsnative.reader` and select the maintainer's Apple team.
  In App Store Connect create a single subscription group with monthly and yearly auto-renewing
  products `com.ttsnative.reader.pro.monthly` and `com.ttsnative.reader.pro.annual`.
  Choose prices and territories there. Verify localized prices, restore, pending transactions,
  upgrades, cancellation, expiry, refunds and grace periods with StoreKit testing and sandbox accounts.
- Complete the [Play configuration and test plan](android-play.md#configure-internal-testing)
  on a licensed internal test account before enabling Android purchases for users.
- Supply store artwork, privacy policy, subscription terms and disclosures, signing identities,
  accessibility review and licenses. Run real device tests for voice availability, interruptions,
  airplane mode, restart, upgrade, full storage, large books, export and restore. Use synthetic
  text. Check that no document is sent to an app server. Obtain approval before publication.
