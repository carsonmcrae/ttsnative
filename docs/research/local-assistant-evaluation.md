# Local command and writing model evaluation

The comparison uses synthetic data only. It treats the local command parser, retrieval encoders,
and a text generator as different tools. Candidate outputs remain suggestions. The benchmark never
approves or executes a model action, and it filters unshared comments before building any index.

## Evaluation protocol

- Freeze [the fixture](../../tests/fixtures/assistant-small-models.json) before running inference.
  Embedding thresholds use only its separate calibration queries. Use the same candidate index for
  both models and run the held-out routes, entities, passages, and writing prompts without tuning.
- Compare intent selection against the real built-in assistant service using a temporary library.
  Use the production name ranker and FTS expression over the shared synthetic search corpus. Score
  raw top one and top three separately from suggestions that pass the calibration threshold.
- Before considering a built-in search model, require at least a 15 percentage-point gain and 60%
  accepted top-one relevance, at most 10% false suggestions, no private hits, warm p95 under 150 ms,
  and at most 150 MiB added working set on the test machine. The next step for a promising result is
  repetition on older hardware and a larger corpus. No score authorizes executing an inferred action.
- Review every generated passage against the supplied facts, names, point of view, tense, grammatical
  validity, and requested output format. A default writing model requires at least 80% acceptable
  output, with no alterations to meaning or plot. A narrow deterministic comparison only grades the
  editing tasks that it can do. Missing semantic-search capabilities count as unavailable.
- Use ONNX Runtime's CPU provider and four inference threads. Reuse a verified CPU-only portable
  `llama-server` with network fetching disabled and no GPU layers. Run each candidate in its own
  process and record warm latency, cold startup and host working set. These measurements describe one
  Windows CPU and the small synthetic corpus, with no inference from them about older hardware.

The first retrieval cohort concentrated on conversational paraphrases. The separately authored
[mixed-cohort validation](../../tests/fixtures/assistant-search-validation.json) adds conventional
keyword searches and topical distractors. No thresholds or test labels were changed after seeing
the first results. Both retrieval cohorts are reported below.

## CPU results

Windows 11 on an AMD Ryzen 9 5950X, ONNX Runtime 1.32.0, CPU only. The deterministic baseline was
the command implementation at `aee2001`, with 44 commands and destinations in the catalog. The
command set has 26 supported instructions and 20 ambiguous or unsupported requests. The retrieval
set has 36 target queries and 22 no-result queries
across both cohorts. Times are warm p95 unless otherwise noted. Package sizes are measured additions
to the existing installation. The shared ONNX Runtime and NumPy are already in that installation.

| Candidate                                        | License    |                                                                Installed addition |                                Peak working set | Command routing                                                                                                  | Passage and Help retrieval                                                       | Writing quality                                             | Recommendation                                                                                             |
| ------------------------------------------------ | ---------- | --------------------------------------------------------------------------------: | ----------------------------------------------: | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Existing helper and lexical search               | MIT        |                                                                                 0 |   122 MiB for the test process, 4 MiB increment | 8/26 selected correctly, 1 wrong route, 1/20 false suggestions. 37.0 ms p95 including temporary library lookups. | 10/36 accepted top one, 10/36 accepted top three, 0/22 false. Up to 0.8 ms p95.  | Narrow deterministic routine handled its 3 supported tasks. | Retain. Improve explicit phrases independently.                                                            |
| MiniLM quantized ONNX                            | Apache-2.0 |                    23,278,297 bytes, including the shared 231,508-byte vocabulary | 160 MiB total, 42 MiB above the Python baseline | 8/26 correct after abstention, 1 wrong route, 2/20 false. Raw top one 17/26, raw top three 24/26. 7.4 ms p95.    | 31/36 accepted top one, 32/36 accepted top three, 10/22 false. Up to 4.2 ms p95. | Retrieval only.                                             | Reject default bundling. Keep as a read-only retrieval research candidate.                                 |
| Arctic Embed XS quantized ONNX                   | Apache-2.0 |                                   23,204,500 bytes, including the same vocabulary |            159 MiB total, 42 MiB above baseline | 8/26 correct after abstention, 0 wrong routes, 0/20 false. Raw top one 18/26, raw top three 22/26. 10.5 ms p95.  | 27/36 accepted top one and top three, 6/22 false. Up to 7.6 ms p95.              | Retrieval only.                                             | Best safety result of the two encoders in these cases. Reject default bundling at the observed false rate. |
| SmolLM2 135M Instruct Q4_0                       | Apache-2.0 | 137,402,215 bytes for 91,726,912-byte GGUF and 45,675,303-byte CPU runtime subset |               280 MiB for the inference process | 0/26 valid correct IDs with the exact-ID prompt. Its replies were rejected by the parser. 437 ms p95.            | Unavailable.                                                                     | 0/8 met the rubric. 0.84 s median.                          | Reject bundling as an editor or router.                                                                    |
| Qwen3 1.7B, previously cached optional reference | Apache-2.0 |                      1,404,955,079 bytes including the same reference CPU runtime |             2,137 MiB for the inference process | Writing control only.                                                                                            | Unavailable.                                                                     | 2/8 met the rubric. 2.80 s median.                          | Optional reference only. This run does not establish dependable copyediting.                               |

The raw search ranks below count target queries before the model's abstention threshold. The
accepted rates and false suggestions in the comparison table reflect what users would see.

| Search method    | Paraphrase cohort, raw top 1 / top 3 | Mixed cohort, raw top 1 / top 3 | Combined, raw top 1 / top 3 |
| ---------------- | ------------------------------------ | ------------------------------- | --------------------------- |
| Lexical baseline | 0/20 / 0/20                          | 10/16 / 10/16                   | 10/36 / 10/36               |
| MiniLM           | 20/20 / 20/20                        | 14/16 / 16/16                   | 34/36 / 36/36               |
| Arctic Embed XS  | 19/20 / 19/20                        | 15/16 / 15/16                   | 34/36 / 34/36               |

The baseline made no proposal on 17/26 supported commands and 19/20 ambiguous or unsupported
requests. MiniLM withheld its suggestion on 17/26 and 18/20, respectively. Arctic withheld on
18/26 and 20/20. None of SmolLM2's outputs yielded a valid command ID. These figures measure
whether an action was proposed. The fixture labels ambiguous and unsupported requests together,
and the harness does not grade the quality of a follow-up question. For example, all three
retrieval approaches withheld an action for “Open Driftwood,” where the library contained two
matching titles, and for “Switch it,” where the target was unspecified.

Startup to first embedding was 295 ms for MiniLM and 204 ms for Arctic. The native runtime took
1.17 s and 2.56 s to report ready with the two GGUF files, respectively. GGUF includes its own
tokenizer. The encoders used a small evaluation-only WordPiece implementation with the publisher
vocabulary. The totals exclude any new production integration code, index, notices, or signing.
The AVX2-labelled MiniLM graph and Arctic's quantized graph were measured on AVX2 hardware. Neither
was verified on older CPUs. The reused CPU package includes generic and AVX family kernels, so these
figures do not establish its performance on a non-AVX2 computer.

Among the five requests with a book target, the existing helper found 3/5 at rank one and top three.
MiniLM found 4/5 at rank one and 5/5 in the top three. Arctic found 5/5 at rank one. A ranked book
does not imply the correct action was selected. For example, MiniLM suggested Library for a request
to delete the library. Arctic found the chapter about Bella confronting her father and rejected the
unsupported command as a tool invocation. Both encoders sometimes returned related-looking results
for unrelated requests. The unshared comment was excluded from every index and no model suggestion
ran an application action.

The short writing fixture contains independently authored fiction excerpts of 13 to 91 words, up to
two paragraphs. SmolLM2 dropped Bella’s dialogue in a simple copyedit and changed which character
stood at the window in a longer revision. It sometimes returned prose when asked for a short title.
The larger reference cleaned up a duplicate word and shortened a sentence while preserving its facts.
It still missed several instructions, including returning one title, summarizing in one sentence,
and reducing repetition. The deterministic routine is a comparator for three narrow editing tasks.
The generator routing setup measures exact prompt compliance without a constrained decoder.

### Held-out chapter copyedit

A separate [362-word fiction excerpt](../../tests/fixtures/assistant-writing-chapter.json) used six
paragraphs, third-person present tense, dialogue, and invented terminology. The models received the
same instruction and 650-token output cap. The frozen rubric required eight plot facts, point of
view and tense, paragraph order, each requested copyedit, and the complete passage as output.

| Candidate    | CPU response time | Peak working set | Plot facts | Full rubric | Observed result                                                                                                                         |
| ------------ | ----------------: | ---------------: | ---------: | ----------: | --------------------------------------------------------------------------------------------------------------------------------------- |
| SmolLM2 135M |           33.02 s |          241 MiB |        0/8 |        0/12 | Repeated the speakers’ names as bare dialogue labels.                                                                                   |
| Qwen3 1.7B   | 182.25 s on retry |        2,100 MiB |        8/8 |       11/12 | Kept the prose and removed a repeated word. It left the dialogue comma and wordy phrase unchanged, so it failed the requested copyedit. |

Qwen3’s first attempt exceeded the 90-second response limit. The completed retry used a 240-second
limit with the same prompt and inference settings. Other verification jobs ran on the host, so
these are observed wall times for one held-out passage. Full novels and user manuscripts remain
outside the evaluated corpus.

## Decision

Keep app commands and current search available offline without a model. The encoders demonstrated a
large gain on paraphrases at modest CPU cost, but neither passed the preset false-suggestion gate in
the mixed evaluation. Shipping them by default or enabling them as a first-use download would add
an ongoing model, validation and index maintenance burden before the ranking is dependable. Keep
the optional model-agnostic writing integration. If semantic retrieval is evaluated again, start
with read-only passage and Help suggestions behind the existing access rules, with locally versioned
indexes that can be rebuilt and cleared. Route selection and edits must continue using reviewed,
typed application operations.

The measured gaps led to three smaller built-in changes. Everyday phrasing for British voices,
audiobook exports and the audio cache limit now navigates to the specific settings or screen after
confirmation. These changes landed after the reported held-out comparison.

## Reproduce the trial

Run [the benchmark](../../tests/perf/assistant_small_models.py) in the existing server environment.
Place the verified files in a private scratch directory as `minilm.onnx`, `arctic-xs.onnx`,
`vocab.txt`, `smollm2-135m-q4.gguf`, and `cpu-runtime/llama-server.exe` alongside its required DLLs.
Use the pinned publisher files and the verified CPU subset from the portable Ollama v0.40.19
Windows release. The benchmark checks each weight and vocabulary before loading it, and checks
the entire extracted CPU runtime directory before launching it. Runtime verification hashes the
sorted UTF-8 filename and binary SHA-256 of each file, with a NUL separator after each filename.

```powershell
apps/server/.venv/Scripts/python.exe tests/perf/assistant_small_models.py minilm --assets $assets --output $results
apps/server/.venv/Scripts/python.exe tests/perf/assistant_small_models.py arctic-xs --assets $assets --output $validation --search-validation
apps/server/.venv/Scripts/python.exe tests/perf/assistant_small_models.py qwen --assets $assets --reference $verifiedGguf --output $results
```

For SmolLM2, use `smol` as the candidate name. Add `--writing-chapter` to either generative run for
the separate six-paragraph copyedit. To reproduce the exact `aee2001` baseline from a
checkout that has the later harness and fixtures, run this from the repository root with the
existing server virtual environment. The archive supplies only the baseline server source. Both
runs use the later benchmark's unchanged fixtures and write to a temporary directory.

```powershell
$trial = Join-Path ([IO.Path]::GetTempPath()) ('ttsnative-baseline-' + [guid]::NewGuid().ToString('N'))
$archive = "$trial.zip"
git archive --format=zip --output=$archive aee2001 apps/server/src
if ($LASTEXITCODE -ne 0) { throw 'Could not export the aee2001 server source' }
Expand-Archive -LiteralPath $archive -DestinationPath $trial
$python = (Resolve-Path 'apps/server/.venv/Scripts/python.exe').Path
$harness = (Resolve-Path 'tests/perf/assistant_small_models.py').Path
$source = Join-Path $trial 'apps/server/src'
$driver = "import runpy, sys; from pathlib import Path; src, script = sys.argv[1:3]; sys.argv = [script, *sys.argv[3:]]; sys.path[0:0] = [src, str(Path(script).parent)]; runpy.run_path(script, run_name='__main__')"
& $python -c $driver $source $harness builtin --assets $trial --output (Join-Path $trial 'builtin.json')
& $python -c $driver $source $harness builtin --assets $trial --output (Join-Path $trial 'builtin-validation.json') --search-validation
```

The script writes ranked outputs and metrics as JSON. No larger model or system-wide runtime was
installed for the trial.

| Asset                                             | Verified digest                                                            |
| ------------------------------------------------- | -------------------------------------------------------------------------- |
| MiniLM ONNX from revision `1110a243`              | SHA-256 `b941bf19f1f1283680f449fa6a7336bb5600bdcd5f84d10ddc5cd72218a0fd21` |
| Arctic ONNX from revision `d8c86521`              | SHA-256 `e6aa5e656466a73d7c3111e9a3378bd13e5b93af30eaac2b3f13fd56692589a1` |
| Shared vocabulary from both revisions             | SHA-256 `07eced375cec144d27c900241f3e339478dec958f92fddbc551f295c992038a3` |
| SmolLM2 GGUF from Ollama tag `135m-instruct-q4_0` | SHA-256 `f68203bfb98b1b1e8c64fac75fab10c4e36acac081609573b4df0fcc19c90dd9` |
| Ollama Windows amd64 portable release             | SHA-256 `0114b9f103d783b96f14390cf7f11d0fa360040b3ee9941f370fdee503cca308` |
| Extracted Windows CPU subset                      | SHA-256 `259b8bf1873e1bbbd3c1c71a0f1f503fa0c7de640db734f9004568a1e723714c` |
| Cached Qwen3 1.7B GGUF                            | SHA-256 `3d0b790534fe4b79525fc3692950408dca41171676ed7e21db57af5c65ef6ab6` |

[MiniLM quantized graph](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/blob/main/onnx/model_quint8_avx2.onnx) · [Arctic model, license, and pooling](https://huggingface.co/Snowflake/snowflake-arctic-embed-xs) · [SmolLM2 Q4](https://ollama.com/library/smollm2:135m-instruct-q4_0) · [Qwen3 1.7B](https://ollama.com/library/qwen3:1.7b) · [Portable runtime](https://github.com/ollama/ollama/releases/tag/v0.40.19)
