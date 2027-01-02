# TTSNative 2.12.0 packaged Windows trial

On 2027-01-01, an offline Windows 11 guest with no previous Store registration installed a
test-signed copy from read-only optical media. The source was the unsigned MSIX from
[the protected build](https://github.com/carsonmcrae/ttsnative/actions/runs/53198514331),
attempt 1 at `95d6c440383fb586ae7d641cda3b56f741a77966`.

| Item                    | Result                                                             |
| ----------------------- | ------------------------------------------------------------------ |
| Original MSIX SHA-256   | `7ab9371cbb9b92fde1f50f12b80ec35c19c5c7f9a3d9adec070d221197519c42` |
| Guest test copy SHA-256 | `8d8fa96b4f99536bdc6a3ecc662c9c98f2c87bab44767783dc8b689053e2933e` |
| Installed full name     | `CarsonMcRae.TTSNative_2.12.0.0_x64__ecs8pz4eqe1py`                |
| Signature kind          | Developer                                                          |

The disposable guest alone held the temporary certificate. The original package stayed unchanged.
All 6,746 payload files including the manifest matched after signing. All 6,741 installed runtime
files matched the attested Store inventory. The bundled voice produced a 148,204-byte WAV.
The app imported six DOCX and EPUB fixtures, reopened each one after restart and stopped the
backend on close. The guest shut down with its local test copy retained.

The [production run](https://github.com/carsonmcrae/ttsnative/actions/runs/53219672520)
promoted the same unsigned `TTSNative-2.12.0.msix`. The downloaded 477,026,699-byte file
matched the original SHA-256 and the accompanying checksum.

On 2027-01-02 UTC, a separate copy of the installed guest ran the Store app offline. The
first upload of a short synthetic clip lost its connection. A retry returned HTTP 422.
The app accepted a longer synthetic clip and saved a 16.5-second voice profile. A matched
voice produced a 106,764-byte WAV. After the app closed and reopened, the same matched
voice produced a 151,148-byte WAV for a different sentence.

The guest then connected to the internet for the optional Chatterbox CPU installation.
The installation job succeeded and the app reported the engine ready. The original
synthetic profile produced a 66,284-byte WAV through Chatterbox. The guest went offline
again during this last check. The app and its local server closed normally.

These trials do not establish a Store upgrade, Microsoft certification or delivery through
a customer account. Audio checks were automated without a listening test.
