# Kokoro punctuation listening review

On December 3, 2026, Carson listened to all six Kokoro WAVs. He heard George say
“Exclamation Question mark” in one sample and identified no other audible problems.
The matching file is `before-unicode-bm_george.wav` at 0:00. Its transcript is the only
George transcript in the set with the phonemes for those spoken words.

| Sample                                   | Displayed sentence    | Kokoro input            | UK English phoneme ending            |
| ---------------------------------------- | --------------------- | ----------------------- | ------------------------------------ |
| `before-unicode-bm_george.wav`, legacy   | “Is that your book⁉”  | `"Is that your book⁉"`  | `bˈʊk ɛksklɐmˈeɪʃən kwˈɛstʃən mˈɑːk` |
| `after-unicode-bm_george.wav`, corrected | “Is that your book⁉”  | `"Is that your book!?"` | `bˈʊk!?`                             |
| ASCII control in both Unicode WAVs       | “Is that your book!?” | `"Is that your book!?"` | `bˈʊk!?`                             |

Markdown extraction and display cleanup preserve `⁉` and the curly quotes. The old
speech normalizer converted the quotes to straight quotes and passed the raw U+2049 to
Kokoro. Its English eSpeak phonemizer expanded the mark into the words for its name.
Commit `1c2c8cc` recognizes the original mark when segmenting sentences and translates
it to `!?` for speech. It also translates other Unicode question combinations, including
`‽` to `?!`, while the displayed text keeps its original punctuation. The human report
matches the legacy example.

The follow-up ran installed Kokoro v1.0 at 1× on CPU with George and Heart. The exact
Markdown fixture reproduced the punctuation names when using the legacy text-preparation
functions from `94ff292`. The current path yielded the same speech input and phonemes as
the ASCII control for both voices. The corrected and ASCII clips also matched sample for
sample. Fresh WAV exports matched their concatenated playback clips. The focused
inference test covers quoted questions, the singular/plural pair, Unicode forms, and
an ordinary exclamation.

The local review bundle contains the six original WAVs, time-stamped phoneme manifests,
source Markdown and a reproducer in `data/kokoro-punctuation-review`. Penguin’s original
passage and voice settings were unavailable, so the reported question-mark-as-S problem
remains unverified.
