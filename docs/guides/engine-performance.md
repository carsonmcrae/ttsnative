# Engine performance

Open **Settings → Engines & models → Performance & hardware acceleration** on the computer running TTSNative. The panel shows detected hardware, installed inference runtimes, initialized devices and where each engine last generated speech. A graphics adapter can be present even when the engine has no matching runtime.

Kokoro uses the packaged CPU runtime by default. Compatible Windows x64 PCs can add its optional NVIDIA CUDA runtime under **Performance & hardware acceleration**. Chatterbox can use its CUDA installation or run on the CPU. **Automatic** and **Prefer GPU** can fall back to CPU after a CUDA failure. A notice stays visible in Settings, where **Retry on next generation** clears the failure and allows another attempt. **Require NVIDIA CUDA** reports failure when the requested device is unavailable. Device preferences apply to newly generated speech. Previously generated audio can play from the cache.

Kokoro’s optional runtime downloads 1,351,072,800 bytes from the official package registry after confirmation. It requires approximately 2.0 GB once installed and 3.35 GB temporarily while unpacking, plus the app’s normal disk reserve. The CUDA 13 libraries require a GPU with compute capability 7.5 or newer and driver version 580 or newer. TTSNative blocks the download when every detected NVIDIA adapter has a known incompatible card or driver. If the driver cannot report those details, the real speech check still has to pass before activation. The existing NVIDIA driver stays in place and the runtime lives inside TTSNative’s data folder. Windows S mode blocks this optional download. Reinstalling stages and tests a replacement before switching. Removal restores CPU processing.

The CPU-only Chatterbox installation remains the universal option. On Windows and Linux, a detected NVIDIA adapter also makes the optional CUDA installation available for compatible cards. CUDA availability is confirmed when the worker loads. The Apple Silicon install option currently uses the CPU, and voice fine-tuning still requires the NVIDIA CUDA path.

## Waiting for Chatterbox

In Simple TTS, the Library player and voice previews, the timer shows how long you have
waited for speech. A cold start verifies the model files and loads them on the selected
device before generating speech. On slower drives that can take several minutes. If playback
fails, retry from the player and include the error ID when reporting a repeated failure.

On the host computer, open **Settings → Engines & models → Performance & hardware acceleration**.
Under Chatterbox, **Keep Chatterbox loaded after use** offers the system default (normally ten
minutes), 30 minutes or one hour. A longer interval avoids some repeated cold starts while
keeping memory occupied. Closing the app or changing devices can still unload the model.
File integrity checks always run before a cold load. A paired phone shows progress and uses
the host's choice.

## Provider compatibility and qualification

| Engine     | Backend                     | Platform scope                                                                                                                          | Qualification status                                                                                                                                     |
| ---------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kokoro     | ONNX Runtime CPU            | Windows, Linux, macOS                                                                                                                   | Existing production path. Real Kokoro benchmark repeated on Windows for this change.                                                                     |
| Kokoro     | CUDA                        | Qualified on an RTX 3080 on Windows x64 with driver 621.40. Linux is a separate qualification target.                                   | Implemented optional Windows runtime. Real model, CPU fallback and removal verified from source. Direct installer and Store validation remain open.      |
| Kokoro     | DirectML                    | Compatible DirectX 12 devices on Windows, including AMD, Intel and NVIDIA                                                               | Candidate. Microsoft maintains DirectML and directs new work to Windows ML. Benchmark with sequential session execution and memory patterns disabled.    |
| Kokoro     | Windows ML                  | CPU and legacy DirectML on supported Windows versions. Hardware-specific catalog providers require compatible Windows 11 24H2 or later. | Candidate. Confirm exact runtime and provider acquisition, licensing, offline operation and package containment in both installers.                      |
| Kokoro     | OpenVINO                    | Intel GPU on supported Windows and Linux versions                                                                                       | Candidate. Qualify Intel’s maintained execution provider and explicitly select GPU. The built-in ONNX Runtime implementation is deprecated.              |
| Kokoro     | CoreML                      | macOS systems with supported CoreML devices                                                                                             | Candidate. Model compatibility and actual hardware placement require validation on Apple hardware. CoreML can decide to run work on CPU.                 |
| Kokoro     | MIGraphX                    | Supported AMD GPUs and ROCm releases on Linux                                                                                           | Candidate. ONNX Runtime removed its legacy ROCm provider in 1.23.                                                                                        |
| Kokoro     | Native WebGPU               | Supported Dawn adapters and native ONNX Runtime builds                                                                                  | Candidate. Verify distribution and operator coverage before measuring latency.                                                                           |
| Chatterbox | PyTorch CPU and NVIDIA CUDA | The app's existing CPU installations and compatible Windows/Linux CUDA installations                                                    | Existing production runtimes. The added settings, failure handling and device-switch serialization have targeted tests.                                  |
| Chatterbox | PyTorch Metal/MPS           | Apple Silicon on supported macOS builds                                                                                                 | Experimental worker code exists. The packaged install path currently uses CPU. Real-model clone, Studio Voice and performance qualification remain open. |
| Chatterbox | ROCm/HIP                    | Supported Linux distributions and driver/GPU combinations. AMD lists a separate restricted Windows 11 matrix.                           | Research only. PyTorch HIP uses CUDA-shaped APIs. Keep backend identity distinct and validate model and Studio Voice behavior before allowing it.        |
| Chatterbox | XPU                         | Intel GPUs supported by PyTorch XPU                                                                                                     | Research only. Validate the locked worker, inference and Studio Voice before adding another optional runtime.                                            |

Primary sources for the Kokoro candidates include [ONNX Runtime CUDA requirements](https://onnxruntime.ai/docs/execution-providers/CUDA-ExecutionProvider.html), [DirectML requirements](https://onnxruntime.ai/docs/execution-providers/DirectML-ExecutionProvider.html), [Windows ML provider requirements](https://learn.microsoft.com/en-us/windows/ai/new-windows-ml/supported-execution-providers), [OpenVINO provider status](https://onnxruntime.ai/docs/execution-providers/OpenVINO-ExecutionProvider.html), [CoreML compute units](https://onnxruntime.ai/docs/execution-providers/CoreML-ExecutionProvider.html), [AMD MIGraphX](https://onnxruntime.ai/docs/execution-providers/MIGraphX-ExecutionProvider.html), [ROCm provider retirement](https://onnxruntime.ai/docs/execution-providers/ROCm-ExecutionProvider.html) and [native WebGPU requirements](https://onnxruntime.ai/docs/execution-providers/WebGPU-ExecutionProvider.html).

Primary sources for Chatterbox include [PyTorch MPS](https://docs.pytorch.org/docs/stable/notes/mps.html), [PyTorch HIP device semantics](https://docs.pytorch.org/docs/stable/notes/hip.html), [AMD Radeon ROCm for Windows](https://rocm.docs.amd.com/projects/radeon-ryzen/en/latest/docs/compatibility/compatibilityrad/windows/windows_compatibility.html) and [PyTorch Intel GPU guidance](https://docs.pytorch.org/docs/stable/notes/get_start_xpu.html).

## Running the benchmark

Use existing installed model assets in the workspace. Keep the model store read-only and use temporary test data. Setting `LTTS_BENCHMARK=quick` exercises cold initialization, first audio and a warm sentence. Setting it to `full` also runs a paragraph and 96 consecutive sentences. Run the benchmark from `apps/server`.

```text
uv run --frozen pytest -m inference -n 0 -s tests/test_inference_acceleration.py
```

Set `LTTS_BENCHMARK_MODELS` to override the pinned model asset directory. To benchmark Chatterbox, set `LTTS_BENCHMARK_CHATTERBOX_PYTHON` to the existing repository-managed worker interpreter. Use `LTTS_BENCHMARK_CHATTERBOX_RUNTIME=cpu` for a CPU-only PyTorch build and select the CPU test case. On an existing CUDA build the benchmark tests CPU and CUDA separately in fresh worker sessions. Explicit CUDA fails the test if it cannot initialize or synthesize. Set `LTTS_BENCHMARK_CLONING=1` on a CUDA test host to validate a clone with a synthetic reference and the CPU fallback when the test worker loses access to CUDA.

To qualify a Kokoro GPU provider, run the benchmark with an independently provisioned and verified test interpreter that has exactly one ONNX Runtime distribution. Set `LTTS_KOKORO_BENCHMARK_PROVIDER` to the provider ID. The test checks that the provider initializes, that real Kokoro audio is produced and that the runtime profile attributes executed model nodes to the requested provider. CPU node counts remain visible for mixed execution. The app offers the verified Windows CUDA pack. Other Kokoro GPU runtimes are qualification candidates.

Compare the same workloads against CPU on the same computer and record cold first audio, model load time, warm latency, real-time factor and memory snapshots. For release qualification, also capture process and adapter utilization, peak memory, thermals where possible, and performance while exporting. Listen to matching samples for omitted words, distortion and timing regressions. The automatic checks cover audio duration, finite samples, audible signal and Kokoro timing bounds. Review Chatterbox voice cloning, Studio Voice and fine-tuning separately.

## Windows bench results

Measured using a Ryzen 9 5950X, RTX 3080 with 10 GiB VRAM and NVIDIA driver 621.40. Both Chatterbox runs used the same installed PyTorch 2.11.0 cu126 build and model, with a fresh worker for each device. These figures describe this run and workload.

| Engine and device        | Initialization | Cold first audio | Warm sentence | Warm audio duration | Warm real-time factor | Process resident memory after workload |
| ------------------------ | -------------- | ---------------- | ------------- | ------------------- | --------------------- | -------------------------------------- |
| Kokoro CPU               | 1.08 s         | 1.91 s           | 0.49 s        | 2.12 s              | 0.231                 | 573 MiB                                |
| Chatterbox CPU           | 27.62 s        | 36.75 s          | 9.24 s        | 2.04 s              | 4.532                 | 3.77 GiB                               |
| Chatterbox RTX 3080 CUDA | 35.57 s        | 39.25 s          | 2.00 s        | 1.91 s              | 1.049                 | 2.10 GiB                               |

The Kokoro cold benchmark began after model file verification. The ordinary engine took 3.54 seconds to produce the first audio including verification. The Kokoro paragraph produced 9.84 seconds of audio in 2.22 seconds. The 96-sentence sample produced 236.24 seconds in 54.94 seconds. The benchmark found all six timing spans for the short sentence and 71% timing coverage across the paragraph and sustained sample. The pinned phonemizer reported a word-count mismatch on one of the four sentences. All tested clips had finite, non-silent audio.

In a separate same-host Kokoro CPU/CUDA comparison with ONNX Runtime 1.32.0, the warm sentence median was 0.480 seconds on CPU and 0.099 seconds on CUDA. CUDA took 0.832 seconds to generate the same four-sentence paragraph that CPU generated in 2.154 seconds. The profile recorded 2,248 CUDA and 229 CPU kernel records. CPU and CUDA produced matching sample counts and timing coverage, with waveform cosine similarity of 0.989–0.997. Direct cold first audio, including model verification, took 1.938 seconds on CPU and 2.660 seconds on CUDA. The production worker’s separately observed cold launch with its provider probe took 8.068 seconds and its warm sentence took 0.146 seconds. Reported free VRAM fell by about 751 MiB during the provider comparison. The source-based integration also verified recovery to the packaged CPU runtime after CUDA was hidden from the test worker.

The one-sentence Chatterbox CUDA run produced warm audio about 4.6 times sooner than the CPU run. The CPU worker delivered cold first audio 2.50 seconds sooner. The real clone test generated usable audio from a synthetic reference on CUDA and again on CPU when CUDA was hidden from the test worker. Longer Chatterbox workloads, additional GPUs and operating systems, peak utilization, power, thermals and listening comparisons remain to be measured.

Before exposing another optional runtime, validate checksum-pinned packages in an isolated worker, explicit consent with accurate size, safe cancellation and rollback, app updates, removal, and direct Windows installer and Microsoft Store behavior. Confirm that CPU playback works when the new worker cannot start and that runtime maintenance leaves library content and voices intact.
