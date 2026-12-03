# Local model providers

TTSNative owns the conversation, manuscript context, model verification, application tools, and approval prompts. Built-in app commands work independently of inference. Optional providers connect chat to Ollama or an offline llama.cpp server. Those runtimes and their models are installed and maintained separately from the base app.

The llama.cpp integration expects a native `llama-server` on `127.0.0.1:8080`, running offline with one existing GGUF model. For example, start your copy with `llama-server --host 127.0.0.1 --port 8080 --offline -m "C:\Models\your-model.gguf"`. This adapter provides writing assistance. Use app-command mode for application actions. [llama.cpp server documentation](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md)

## Add an adapter

Implement the `LocalModelProvider` protocol in `apps/server/src/ltts/local_model.py`. Use a stable provider ID and implement the three methods.

| Method           | Contract                                                                                                                                                                                                                                  |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `status()`       | Report the runtime state and installed model names. Report `ready` only after the adapter can establish local-only inference. A stopped runtime and a runtime with cloud or network exposure need different setup actions.                |
| `inspect(model)` | Verify that the selected model is installed. Return its stable digest and independently supported chat, streaming, structured output, tool calling, and context-window capabilities. Never load an automatically discovered remote model. |
| `reply(request)` | Translate the bounded message list and tool schemas to the runtime format. Check the expected model digest before sending the prompt. Return `ModelReply`, deliver streaming text through the callback, and honor cancellation.           |

Register the adapter behind the provider selector and add its status and setup controls. Discover models without downloading them. Keep vendor installation and model management in the adapter's setup path. The Ollama setup flow and its official downloads live in `assistant_setup.py`.

## Keep application permissions in TTSNative

Use fixed loopback transport. Disable environment proxies and redirects. Reject cloud models and fail closed when a runtime cannot establish local inference. Advertised tool support is only an indication. TTSNative runs a writing probe and a real application tool before enabling actions for a model digest. [Assistant operations and permissions](local-assistant-tools.md)

Treat tool calls from a provider as proposals. Use TTSNative's existing registry to validate schemas, limit steps, and enforce permissions and per-action confirmation. A writing-only model receives no tool definitions and any tool call it returns is ignored. The model's context limit changes the context sent on a turn. Changing models leaves the local conversation intact.

Test a new adapter with malformed and interrupted replies, cancellation, offline mode, model selection, tool schema translation, confirmation, and switching models during a conversation. A fake transport is useful for branches such as timeout and failure. Use a real runtime to establish that a model can generate locally and call a registered tool.

For the developer smoke test, set `LTTS_ASSISTANT_LIVE_MODEL` to a compatible model already installed in a local-only Ollama instance, then run the `test_local_assistant_live.py` test with the `inference` marker. It uses a disposable Library, verifies a real writing response, and checks that a manuscript appears only after its proposal is approved. Normal developer and end-user setup require no model downloads from the test runner.
