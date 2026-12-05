# Writing model providers

TTSNative manages chat, manuscript context, model verification, application tools, and approval prompts. Built-in app commands work independently of inference. Ollama is the recommended local setup. Choose llama.cpp if you already run its offline server or Custom endpoint for an OpenAI-compatible Chat Completions API. Runtimes and models are installed and maintained separately from the base app.
[Provider compatibility and test procedure](writing-model-compatibility.md)

The llama.cpp integration expects a native `llama-server` on `127.0.0.1:8080`, running offline with one existing GGUF model. For example, start your copy with `llama-server --host 127.0.0.1 --port 8080 --offline -m "C:\Models\your-model.gguf"`. This adapter provides writing assistance. Use app-command mode for application actions. [llama.cpp server documentation](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md)

## Connect a custom endpoint

1. On the computer running TTSNative, open Assistant settings, choose **Custom endpoint**, and enter
   the **API base URL**. For example, use `http://127.0.0.1:1234/v1` for a compatible server on
   that computer. For a hosted service, use its HTTPS URL. A server on the same computer can still
   forward requests to another service.
2. Enter the provider’s exact **Model ID** and, if required, its **API key**. For Grok writing
   assistance, the xAI Chat Completions base is `https://api.x.ai/v1`. Choose a chat model available
   to your account. [Grok Chat Completions setup](https://docs.grok.com/developers/model-capabilities/legacy/chat-completions)
3. Choose **Test connection** to send the built-in synthetic prompt to the displayed API base, then
   **Use model** after the test succeeds.
   If testing fails, check that the server is running, the model ID is correct, and the key can use
   that model. The server needs to return text from `POST /chat/completions` under its configured
   base path.

TTSNative stores the key on the host computer and uses it to authenticate requests to the configured
endpoint. Choose **Disconnect** in the custom model settings to remove the connection and key.
Choose **Clear saved key** to keep the endpoint and model and remove its key locally. Test and select
the model again before sending writing. The first external turn requires choosing **Send writing
prompts to this endpoint** for the displayed, verified base. The service receives the current
prompt and anything you enter through **Add manuscript excerpt**. **Include recent chat, including earlier
local turns** starts off. Turn it on only when you want to share recent chat with that endpoint.
When restoring to a separate library or another computer, enter the endpoint and key again and
test the connection. Portable backups exclude the host connection file.
Choose app-command mode to run in-app actions. A separate assistant client can use authenticated
local [MCP or CLI operations](agent-automation.md) for library reads and changes.

## Add an adapter

Implement the `LocalModelProvider` protocol in `apps/server/src/ltts/local_model.py`. Use a stable provider ID and implement the three methods.

| Method           | Contract                                                                                                                                                                                                                                  |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `status()`       | Report the runtime state and installed model names. Report `ready` only after the adapter can establish local-only inference. A stopped runtime and a runtime with cloud or network exposure need different setup actions.                |
| `inspect(model)` | Verify that the selected model is installed. Return its stable digest and independently supported chat, streaming, structured output, tool calling, and context-window capabilities. Never load an automatically discovered remote model. |
| `reply(request)` | Translate the bounded message list and tool schemas to the runtime format. Check the expected model digest before sending the prompt. Return `ModelReply`, deliver streaming text through the callback, and honor cancellation.           |

Register the adapter behind the provider selector and add its status and setup controls. Discover models without downloading them. Keep vendor installation and model management in the adapter's setup path. The Ollama setup flow and its official downloads live in `assistant_setup.py`.

## Keep application permissions in TTSNative

Local runtime adapters use fixed loopback transport and require evidence that inference stays on
the computer. The custom writing adapter uses the owner’s configured API base, requires HTTPS for a
non-loopback address, and disables environment proxies and redirects. HTTPS uses normal DNS and
certificate validation, including for an owner-configured private network hostname. The host owner
chooses which endpoint to trust. The custom adapter verifies writing with a sample prompt.
For providers that offer built-in app actions, TTSNative verifies writing and tests a real
application tool before enabling actions for a model digest. [Assistant operations and permissions](local-assistant-tools.md)

Treat tool calls from a provider as proposals. Use TTSNative's existing registry to validate schemas, limit steps, and enforce permissions and per-action confirmation. A writing-only model receives no tool definitions and any tool call it returns is ignored. The model's context limit changes the context sent on a turn. Changing models leaves the local conversation intact.

Test a new adapter with malformed and interrupted replies, cancellation, offline mode, model selection, tool schema translation, confirmation, and switching models during a conversation. A fake transport is useful for branches such as timeout and failure. Use a real runtime to establish that a model can generate locally and call a registered tool.

For the developer smoke test, set `LTTS_ASSISTANT_LIVE_MODEL` to a compatible model already installed in a local-only Ollama instance, then run the `test_local_assistant_live.py` test with the `inference` marker. It uses a disposable Library, verifies a real writing response, and checks that a manuscript appears only after its proposal is approved. Normal developer and end-user setup require no model downloads from the test runner.
