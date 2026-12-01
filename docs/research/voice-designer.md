# Voice Designer feasibility

TTSNative should create a new speaker from a description, then reuse that speaker across chapters and
exports. The text description guides candidate generation. Once the author chooses a candidate, the
saved identity comes from that candidate's generated audio and its transcript. Calling a design
model with the same description for every sentence can change the speaker.

## Foundation to test first

Start with Qwen3-TTS 1.7B VoiceDesign and its 0.6B Base model. Qwen demonstrates this exact workflow:
create a short reference clip from an instruction, pass that clip and its transcript to Base, then
reuse the conditioning across passages. Keep the generated reference WAV, transcript, language,
model revisions and checksum together. Rebuild conditioning in memory after restart. The 0.6B Base
model is the first test for sustained generation. Compare with 1.7B Base if it fails the quality bar.
The model card's results are not TTSNative measurements. [Upstream workflow](https://github.com/QwenLM/Qwen3-TTS#voice-design-then-clone)
· [Technical report](https://arxiv.org/abs/2601.15621)

| Candidate                         | Reusable identity                                                                                                                                        | Licence and provenance                                                                                                                                                                                                                                                    | Local qualification                                                                                                                                                                                                                                                                                             |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Qwen3-TTS VoiceDesign + Base      | Documented design-to-reference workflow. Keep the reference and transcript and reuse the extracted speaker conditioning.                                 | Apache-2.0 code, model weights and tokenizer. The report describes more than five million hours of training speech across ten languages. The sources reviewed did not establish rights and consent for each recording.                                                    | Publisher examples use CUDA and BF16. Try SDPA without FlashAttention in an isolated Python 3.12 and PyTorch environment. Test CPU separately. Native Windows, AMD ROCm, Intel XPU and Apple Metal must pass the actual model before they appear as supported options.                                          |
| VoxCPM2                           | One model for text-described candidates and later synthesis from a saved reference. It can apply a new delivery instruction while retaining a reference. | Apache-2.0 code and listed weights. Publisher reports over two million hours of speech, with incomplete per-recording provenance. Its card calls for AI labelling and prohibits impersonation, fraud and disinformation. Resolve release obligations before distribution. | Publisher reports about 8 GB of VRAM and 0.30 real-time factor on RTX 4090 with the standard runtime. Its download includes a PyTorch `.pth` audio VAE and a custom tokenizer. Validate the pinned loader and checkpoint before executing it. This is the main comparison for expressiveness and 48 kHz output. |
| Parler-TTS Large v1 and Mini v1.1 | Supports free-form descriptions and named trained speakers. The published interface provides no reusable conditioning from a newly designed reference.   | Apache-2.0 model cards and source. Published datasets and preprocessing give a more inspectable provenance trail. Named training speakers require separate review before bundling them as speakers.                                                                       | Publisher demonstrates CPU and CUDA. Mini provides a smaller prompt-control baseline. Use it for comparison if its output is distinctive and repeatable enough, with no claim of persistent original identity.                                                                                                  |
| MOSS-VoiceGenerator + MOSS-TTS    | VoiceGenerator makes a reference from a description. A separate MOSS-TTS model can render from a reference.                                              | Apache-2.0 source and VoiceGenerator checkpoint. Review dataset terms and consent evidence for the exact frozen pair before redistributing.                                                                                                                               | The 1.7B VoiceGenerator is worth comparing for description following. The newer 4B MOSS-TTS Local v1.5 adds explicit pauses and stable-cloning features at a greater runtime cost. A PyTorch-free runtime exists for parts of the family. Verify support for the exact design and reuse pair.                   |

Sources: [Qwen weights](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign)
· [VoxCPM2 model card](https://huggingface.co/openbmb/VoxCPM2)
· [Parler Large](https://huggingface.co/parler-tts/parler-tts-large-v1)
· [Parler Mini](https://huggingface.co/parler-tts/parler-tts-mini-v1.1)
· [MOSS VoiceGenerator](https://huggingface.co/OpenMOSS-Team/MOSS-VoiceGenerator)
· [MOSS family and runtimes](https://github.com/OpenMOSS/MOSS-TTS).

An Apache-2.0 checkpoint can be redistributed subject to its licence and applicable notices. That
does not settle the rights to an identifiable likeness, a training recording, or a particular use
of the generated audio. The first test uses fictional adult characters, original synthetic text and
model-generated references. Do not package test audio as default voices without a separate review.

## Pinned model acquisition for the first trial

The model files below come from the publisher's official Hugging Face revisions. The two snapshots
use the same `speech_tokenizer/model.safetensors`. One verified copy can serve both during staging.

| Snapshot or shared file                     | Revision                                   | Bytes for the main weight file |
| ------------------------------------------- | ------------------------------------------ | -----------------------------: |
| `Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign`      | `5ecdb67327fd37bb2e042aab12ff7391903235d3` |                  3,833,402,552 |
| `Qwen/Qwen3-TTS-12Hz-0.6B-Base`             | `5d83992436eae1d760afd27aff78a71d676296fc` |                  1,829,344,272 |
| Shared `speech_tokenizer/model.safetensors` | Same SHA-256 in both snapshots             |                    682,293,092 |

Both need `config.json`, `generation_config.json`, `merges.txt`, `preprocessor_config.json`,
`tokenizer_config.json`, `vocab.json`, and the JSON configuration in `speech_tokenizer/`. Keep the
official `qwen_tts-0.1.1-py3-none-any.whl` (113,529 bytes) and its separately verified dependencies
in an isolated trial environment. It declares Transformers 4.57.3, Accelerate 1.12.0, Gradio,
librosa, torchaudio, SoundFile, SoX bindings, ONNX Runtime and einops. Audit and lock the dependency
set before installing it. The trial does not use the upstream demo server or cloud inference.
[VoiceDesign files](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign/tree/5ecdb67327fd37bb2e042aab12ff7391903235d3)
· [Base files](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-0.6B-Base/tree/5d83992436eae1d760afd27aff78a71d676296fc)
· [Runtime package](https://pypi.org/project/qwen-tts/0.1.1/).

The available RTX 3080 has 10 GiB VRAM. Run design and rendering sequentially in separate processes
and measure peak allocated and reserved VRAM. Check free memory before each trial. Device detection
alone gives no minimum hardware specification or speed guarantee. CPU-only and lower-power users
retain the ordinary voices when the optional designer is unavailable.

## Offline trial driver

[`tests/perf/voice_design_trial.py`](../../tests/perf/voice_design_trial.py) accepts pre-provisioned,
local model directories and checks the published weight hashes. Provisioning is a separate step.
Run the two commands in separate processes using the isolated Python runtime. Use a fresh output
directory for each run and save one original passage per line in `passages.txt`.

```text
python tests/perf/voice_design_trial.py design --device cuda --model VoiceDesign --output previews --description "A mature, warm baritone with calm delivery and clear diction."
python tests/perf/voice_design_trial.py render --device cuda --model Base --output passages --voice previews/candidate-1 --passages passages.txt
```

The first command saves three clips with matching text and reference metadata. The second checks
the chosen clip's hash, extracts conditioning once and produces WAV files for the passages. Each
run writes model load time, per-clip real-time factor and CUDA memory peaks. Choose `--device cpu`
for a distinct CPU trial. The driver uses synthetic reference audio and does not contact a model host.

## Local trial results

The December 1, 2026 trial used an RTX 3080 (10 GiB, driver 621.40) on Windows, Python 3.11.16,
Qwen TTS 0.1.1, and PyTorch 2.11.0 with CUDA 12.6. Both checkpoints were pinned and verified. The
isolated runtime and generated clips are under `G:\dev\ttsnative\.tools\qwen-voice-designer`. The
dependency lock is `requirements-official.lock.txt`. The runtime used BF16 and SDPA without a
system SoX installation or FlashAttention.

VoiceDesign generated three previews using the same prompt and reference text. Its model load took
35.91 seconds, individual previews took 19.36–22.87 seconds, and peak reserved CUDA memory was
4.14 GiB. The first generated preview became the identity for all Base passages. The Base model
loaded in 17.85 seconds and used up to 3.25 GiB reserved CUDA memory.

| Clip                                    | Audio duration | Generation time | Reference cosine |
| --------------------------------------- | -------------: | --------------: | ---------------: |
| Neutral narration                       |         7.92 s |         39.91 s |           0.9926 |
| Question                                |         6.00 s |         24.18 s |           0.9929 |
| Urgent dialogue                         |         6.88 s |         27.22 s |           0.9927 |
| Longer narration                        |        22.72 s |         93.16 s |           0.9912 |
| Question regenerated in a fresh process |         5.04 s |         16.34 s |           0.9893 |

`voice-consistency-listening.wav` contains the reference, four passages, and the regenerated
question in order. The model's own speaker encoder provided the cosine scores. They complement
listening, and the repeat's different duration is audible variation to assess. This setup rendered
the full first set about 4.24 times slower than real time. Longer audiobook consistency, blind
listening, and upgrades from a published Windows build remain open.

PR #127 integrates the successful model pair into Voice Studio. Harbor Narrator ships the first
trial candidate's reference and transcript. The browser app generated two new auditions, played
one, and saved it as a reusable voice on the same RTX 3080. The voice read a document and a
character's dialogue. Its downloaded WAV matched cast playback frame for frame, and its M4B export
worked after restart. The application used a separate test library with the verified model files
and runtime from the isolated trial. The [acceptance record](../readiness/post-2.4/acceptance.md)
tracks packaging work.

## Acceptance before exposing Voice Designer

1. Generate three fictional speaker previews from the same sentence and one description. Select one
   and save its WAV and transcript. Reload it in a fresh render process and use its conditioning
   for a neutral passage, a question, emotional dialogue and a longer chapter. Repeat after restart.
2. Compare anonymous, level-matched results with the best suitable Kokoro, Piper and Chatterbox
   voices. Rate naturalness, identity consistency, delivery, pronunciation and fatigue independently.
   Inspect pauses, missing words and names using the same test passages for each engine. Record cold
   and warm latency, real-time factor, peak RAM/VRAM and failures. Publisher demos do not count.
3. After the voice passes, add an optional host-side Voice Designer within Voice Studio. Use the
   existing voice registry, synthesis queue, pronunciation mapping and export paths so preview,
   casting, presets, search, favorites, playback and supported automation all share one voice ID.
   Introduce structured controls only after listening tests show their actual effect.
4. The saved voice and its dependency metadata belong in the portable backup. Verify restoration,
   interruption, restart, application upgrade, engine reinstall and model removal. Removing a model
   preserves the saved reference and explains what is needed to synthesize again. Validate an actual
   cast and audiobook export after recovery.
5. Treat fine-tuning as a separate experiment after baseline qualification. Use consented recordings,
   hold out a test passage and keep the old variant. Compare identity drift and pronunciation before
   exposing the option. Leave training off by default.
