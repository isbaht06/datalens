// Scripted stand-in for services/ai/geminiClient.js (decision D31: tests stay offline).
// `script` is a list of replies, one per generate() call; a reply may also be a function
// (request) => reply, or an Error to throw. Every request is recorded in `client.requests`.
// No real Gemini answer is ever produced in production code: this file is tests-only.
export function createFakeGeminiClient(script = [], { configured = true, model = "fake-model" } = {}) {
  const requests = [];
  const client = {
    model,
    isConfigured: configured,
    requests,
    async generate(request) {
      requests.push(structuredClone(request));
      const next = script[requests.length - 1];
      if (next === undefined) throw new Error("fake Gemini client: no scripted reply left");
      const reply = typeof next === "function" ? next(request) : next;
      if (reply instanceof Error) throw reply;
      return reply;
    },
  };
  return client;
}

/** A reply in which the model calls the given functions. */
export function callsReply(...calls) {
  return {
    content: { role: "model", parts: calls.map(({ name, args }) => ({ functionCall: { name, args } })) },
    functionCalls: calls.map(({ name, args }) => ({ name, args })),
    text: "",
    finishReason: "STOP",
  };
}

/** A reply that delivers the final answer. */
export function finalReply(overrides = {}) {
  return callsReply({
    name: "final_answer",
    args: { answer: "Answer.", answerable: true, groundedFacts: ["fact (statistics)"], limitations: "", ...overrides },
  });
}
