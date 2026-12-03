# Model provenance

Every file the app can download is listed in
[`manifest.json`](../../apps/server/src/ltts/modelstore/manifest.json) with an exact URL, size and
SHA-256. Kokoro and Chatterbox hashes were confirmed against publisher metadata and a local
download on 2026-10-19. The optional Piper packs' checksum sources are documented below.

## Kokoro-82M v1.0 (default)

|                 |                                                                                                                            |
| --------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Model           | [hexgrad/Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) — 82M parameters, StyleTTS2 + ISTFTNet, 24 kHz             |
| Weights licence | Apache-2.0                                                                                                                 |
| Training data   | Permissive and public-domain sources; CC-BY 3.0/4.0 corpora (Koniwa, SIWIS) since v0.19                                    |
| ONNX export     | [thewh1teagle/kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) release `model-files-v1.1` (MIT)                   |
| Files           | `kokoro-v1.0.onnx` 325,505,369 B `beb0d184…df3a`; `voices-v1.0.bin` 28,214,398 B `bca610b8…7d`                             |
| Checksum source | GitHub release asset `digest` fields + local SHA-256                                                                       |
| Format risk     | ONNX graph (data, no code). Voices are a NumPy archive loaded with `allow_pickle=False`.                                   |
| Runtime         | onnxruntime, pinned to `CPUExecutionProvider` (the default provider list on some builds includes a remote Azure provider). |

## Chatterbox Turbo (optional)

|                          |                                                                                                                                                                                                         |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Model                    | [ResembleAI/chatterbox-turbo](https://huggingface.co/ResembleAI/chatterbox-turbo) at revision `749d1c1a46eb10492095d68fbcf55691ccf137cd`                                                                |
| Code and weights licence | MIT                                                                                                                                                                                                     |
| Files                    | `t3_turbo_v1.safetensors`, `s3gen_meanflow.safetensors`, `ve.safetensors`, `conds.pt`, tokenizer JSON/text files — 2,987,680,596 B total                                                                |
| Checksum source          | Hugging Face LFS `oid` (SHA-256) for large files; local SHA-256 for small tokenizer files                                                                                                               |
| Format risk              | safetensors (data). `conds.pt` is a PyTorch pickle loaded with `torch.load(weights_only=True)`, which blocks arbitrary code. The worker runs with `HF_HUB_OFFLINE=1`, so it cannot fetch anything else. |
| Output                   | Every clip carries Resemble AI's imperceptible Perth watermark (resemble-perth, MIT).                                                                                                                   |
| Environment              | `apps/chatterbox-worker/uv.lock`: chatterbox-tts 0.1.7, torch 2.11.0 (+cpu or +cu126 from download.pytorch.org), transformers 5.11.0, gradio removed via override.                                      |

## Piper US English voices (optional)

The pack contains the single-speaker 22,050 Hz **Kristin** and **Norman** voice models. Bryce
Beattie trained both from scratch on LibriVox readings and publishes them as public-domain
models. The cards describe about 11.5 hours of training audio for Kristin and 15.5 hours for
Norman. LibriVox's public-domain policy describes the status of its recordings in the United
States. [Trainer's release](https://brycebeattie.com/files/tts/),
[LibriVox recording policy](https://librivox.org/pages/public-domain/).

| Voice   | Immutable Piper model card                                                                                                                     | Files and bytes                    |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Kristin | [Kristin medium](https://huggingface.co/rhasspy/piper-voices/blob/bae641dcb5a608cff81ccaf7ff018baaca1a33e1/en/en_US/kristin/medium/MODEL_CARD) | ONNX 63,531,379 B and JSON 4,968 B |
| Norman  | [Norman medium](https://huggingface.co/rhasspy/piper-voices/blob/e70533d22ac02da609b7427dd1a8bd5349295e98/en/en_US/norman/medium/MODEL_CARD)   | ONNX 63,531,379 B and JSON 4,968 B |

The ONNX SHA-256 and byte counts come from the pinned Hugging Face file-tree API's LFS entries.
The two JSON checksums were computed from the exact response bytes on 2026-11-30. Each response
matched the file size and Git blob ID in its pinned tree. The application verifies all four
files against the manifest when it installs the pack. The two ONNX graphs carry synthesis
weights and the JSON files provide the voice configurations. TTSNative uses its existing ONNX
Runtime and eSpeak NG dependencies to synthesize audio on the computer. The pack is a separate
download from **Settings → Engines & models**.

## Piper Russian (optional)

The separate Russian pack contains **Denis**, a single-speaker 22,050 Hz Russian-language voice.
It pins the late-2026 checkpoint fine-tuned from the CC0 Piper rdh voice using CC0 Russian recordings
from the Open Home Foundation. The [pinned model card](https://huggingface.co/rhasspy/piper-voices/blob/cf910fb59f1d79ab3b625a63993a108751c6c25d/ru/ru_RU/denis/medium/MODEL_CARD)
and [upstream training provenance](https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/COMMERCIAL_USE.md#voices-fine-tuned-from-rdh)
identify this checkpoint and its base.

The 63,221,984-byte ONNX file matched the SHA-256 published in the pinned Hugging Face LFS pointer.
The 5,464-byte configuration was downloaded from that revision and hashed locally. Both files are
verified before installation. The voice runs locally with the existing CPU ONNX Runtime and eSpeak
NG dependencies.

## Qwen Voice Designer (optional)

The app pins the [Qwen3-TTS VoiceDesign checkpoint](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign/tree/5ecdb67327fd37bb2e042aab12ff7391903235d3)
and [Qwen3-TTS Base checkpoint](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-0.6B-Base/tree/5d83992436eae1d760afd27aff78a71d676296fc).
The Qwen team publishes both under Apache-2.0. The pack verifies each artifact's size and SHA-256.
The worker loads the verified model files from disk with Hugging Face offline mode enabled. The
optional Windows runtime uses an isolated Python 3.11 environment with individually pinned package
hashes. Its downloaded packages carry their upstream license notices, including the notices shipped
with PyTorch and the NVIDIA CUDA libraries.

## Reference audio and samples

The bundled **Harbor Narrator** reference is synthetic audio generated by Qwen3-TTS VoiceDesign
during the local trial. The sample is 4.72 seconds long, and its SHA-256 is
`957c91b05591b02a5c1417d447acd405742d8a6f2216a8a3d26f36adba46b499`. It was generated from a
written description and has no recording of a real person. Its transcript and audio ship with
TTSNative. The models and their runtime are a separate download. Tests that need a "speaker"
generate one with a built-in Kokoro voice.
