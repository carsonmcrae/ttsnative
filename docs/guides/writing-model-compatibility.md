# Writing model compatibility

TTSNative recommends Ollama for guided local setup. The built-in llama.cpp adapter also runs on the
host. **Custom endpoint** uses the OpenAI-compatible Chat Completions protocol for a server you
choose. Use the runtime or provider documentation to get the exact model ID your server accepts.
No provider needs app-operation access to supply writing help.
[Connection setup](local-model-providers.md#connect-a-custom-endpoint)

## Provider matrix

The protocol descriptions below were reviewed on December 3, 2026. **Unverified** means the provider
and model were not exercised from the TTSNative interface in this round. Documentation of compatible
inputs and outputs is evidence for trying a connection. Model access, response shape, routing policy,
and time to first visible text still depend on the selected model and provider.

The default loopback health checks on the development host produced no HTTP response from Ollama
on port 11434, llama.cpp on 8080, or LM Studio on 1234. No hosted provider credentials were supplied
for live testing. Automated fixture responses exercise the adapter and its failure paths independently
of those runtime and account checks.

| Provider   | TTSNative setup and model ID                                                                                                                                                | Authentication, output and known differences                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Live evidence            |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| Ollama     | Choose **Ollama (recommended)**. Select an installed tag such as `name:tag` in local-only mode.                                                                             | The built-in adapter uses loopback `/api/chat`, with `options.num_predict`, newline-delimited JSON and a terminal `done` field. Ollama can return an error object mid-stream. [Chat API](https://docs.ollama.com/api/chat) · [Errors](https://docs.ollama.com/api/errors) · [Local-only settings](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features)                                                                                                                                                | Unverified in this round |
| llama.cpp  | Choose **llama.cpp** and start the supported offline loopback server with one local GGUF. TTSNative reads its advertised ID, which can be a model path or configured alias. | The built-in adapter uses unauthenticated loopback Chat Completions with `max_tokens`, JSON or SSE. A server can return HTTP 503 while the model loads. [llama-server reference](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md)                                                                                                                                                                                                                                                            | Unverified in this round |
| LM Studio  | Choose **Custom endpoint**. For its default local port use `http://127.0.0.1:1234/v1`. Copy the ID of a text model from the server's model list.                            | Use the server token when authentication is enabled. The compatible `/v1` API documents `max_tokens` and `stream`. LM Studio's separate native `/api/v1` API has its own response shape. [Chat Completions](https://lmstudio.ai/docs/developer/openai-compat/chat-completions) · [Authentication](https://lmstudio.ai/docs/developer/core/authentication)                                                                                                                                                             | Unverified               |
| OpenAI     | Choose **Custom endpoint** with `https://api.openai.com/v1` and an API project model ID supported by Chat Completions.                                                      | Bearer API key. Chat output uses JSON or SSE. OpenAI deprecates `max_tokens` and excludes it for o-series models. `max_completion_tokens` counts visible text and reasoning tokens, so a reasoning model can exhaust the limit before returning visible text. [Chat Completions](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create) · [Streaming](https://developers.openai.com/api/docs/guides/streaming-responses)                                                 | Unverified               |
| xAI / Grok | Choose **Custom endpoint** with `https://api.x.ai/v1` and an account-enabled Grok ID that supports legacy Chat Completions.                                                 | Bearer API key. Chat Completions uses `max_tokens`; streaming visible text arrives as `delta.content`. Reasoning text can arrive separately and slow models can exceed the app's timeout. Grok multi-agent requires the Responses API. [Chat Completions](https://docs.grok.com/developers/model-capabilities/legacy/chat-completions) · [Streaming](https://docs.grok.com/developers/model-capabilities/text/streaming) · [Multi-agent limits](https://docs.grok.com/developers/model-capabilities/text/multi-agent) | Unverified               |
| OpenRouter | Choose **Custom endpoint** with `https://openrouter.ai/api/v1`. Copy the catalog's exact model ID, including its provider prefix and any variant suffix.                    | Bearer API key. Chat Completions defines `max_tokens`; the router can select upstream providers. HTTP 402 can indicate insufficient credit. A request can also fail inside an HTTP 200 JSON body or SSE stream. [API overview](https://openrouter.ai/docs/api_reference/overview) · [Error formats](https://openrouter.ai/docs/api_reference/errors-and-debugging)                                                                                                                                                    | Unverified               |
| Groq       | Choose **Custom endpoint** with `https://api.groq.com/openai/v1` and an active ID from its model catalog.                                                                   | Bearer API key. Chat Completions documents JSON, streaming, `max_completion_tokens`, and the older `max_tokens`. Per-model context and output limits still apply. [API reference](https://console.groq.com/docs/api-reference) · [Model catalog](https://console.groq.com/docs/models)                                                                                                                                                                                                                                | Unverified               |

Other servers can use the same adapter if they accept ordinary text messages and a bearer token when
authentication is required. They need to return visible text from the documented Chat Completions
shape. Endpoints that only implement Responses, Anthropic Messages, special headers or OAuth need
a compatible service that translates the protocol.

## Smoke-test a provider

1. Use a disposable TTSNative profile with a synthetic draft. Pick an existing approved account
   or installed model. Confirm that any usage of a hosted endpoint is authorized first.
2. Follow the connection setup for that provider. Test with the built-in sample, then choose
   **Use model**. A connection test checks an ordinary text reply. Send a separate chat turn to
   exercise streaming.
3. In a new conversation, review the displayed API base under **External writing connection**.
   Choose **Send writing prompts to this endpoint**. Send “Write two sentences about an imaginary
   harbor. Include the phrase cedar lantern.” Check that visible text reaches the chat and that the
   turn completes. To exercise an explicitly shared excerpt, choose **Add manuscript excerpt**,
   enter “The test boat carried a paper map” in **Manuscript excerpt**, and ask for a rewrite.
4. In another synthetic turn, select **Stop reply** as text arrives. Check that the app returns to an idle
   composer and can answer a new turn. The client can close its connection. If the provider measures
   canceled compute or charges for accepted requests, use its own usage records to check that behavior.
5. Record the date, TTSNative commit or release, runtime version or exact model ID, visible output
   and stream completion, cancellation result, and observed error category. Leave API keys, request
   headers, provider error bodies, and any private text out of the record.

TTSNative's custom adapter supports ordinary JSON and server-sent events from Chat Completions.
It requests up to 2,048 output tokens, reads at most 2 MiB, and keeps up to 8,000 reply characters.
A request, including any parameter fallback, has a two-minute deadline. The app tries the alternate
output-limit field once when the provider explicitly rejects the original. Transport, rate-limit,
and usage errors end the request. Stopping a hosted request or replacing its connection aborts the
local HTTP exchange. A provider can keep processing a request it already received.
Check the base path and exact model ID on a missing model or route. Check the key and account model
permissions on authentication failure. For a rate, usage, or timeout error, check the provider status
and test a shorter synthetic turn or a quicker model. An HTTP loopback address identifies where
TTSNative sends the request. A locally running server can forward that request.

## Automated transport checks

The request fixture checks the full JSON body. Verification sends a synthetic lighthouse prompt.
Writing sends the app's writing instruction, current prompt, and excerpt added for that turn, with
the selected model, streaming flag, and output limit. The synthetic saved history and unrelated
library, voice, backup, and log markers stay on the host. The request contains no app tools or
library identifiers. The credential travels as the configured endpoint's bearer header when needed.
[Outbound payload assertions](../../apps/server/tests/test_custom_assistant_lifecycle.py)

The lifecycle tests check that a replacement destination receives no previous key, that validation
messages and logs omit submitted credentials, and that portable backups omit the endpoint and key.
Paired and foreign web requests are denied. Socket-level cancellation tests use a local synthetic
server that stalls before headers, before the first token, or after a token. They check for an
actual connection close in each case. [Credential and cancellation tests](../../apps/server/tests/test_custom_assistant_lifecycle.py)
