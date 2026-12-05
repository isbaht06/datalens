// Pure logic of the AI Data Assistant screen (no React, no network), tested with node --test.
// The screen's state lives in one reducer so that every state of the HUD (welcome, thinking,
// answer, error, empty history) can be checked without a browser.

export const MAX_MESSAGE_LENGTH = 1000; // same limit as the server (chatRequest.js)

export const initialState = {
  token: 0, // set by the hook whenever the open conversation changes; answers for an old token are ignored
  boot: "loading", // loading | ready | error: the first load of the history list
  bootError: null,
  list: [], // conversation summaries, newest activity first
  conversationId: null, // null = a new conversation (nothing saved yet)
  messages: [],
  opening: false, // a saved conversation is being loaded
  openError: null,
  sending: false, // a question is being answered ("thinking")
  pending: null, // the question being answered, shown in the thread while thinking
  sendError: null,
  lastQuestion: null, // what "Try again" sends
  deleteError: null,
};

// The newest activity goes first; an existing entry is replaced, not duplicated.
export function upsertConversation(list, conversation) {
  return [conversation, ...list.filter((item) => item.conversationId !== conversation.conversationId)];
}

export function chatReducer(state, action) {
  switch (action.type) {
    case "BOOT_OK":
      return { ...state, boot: "ready", bootError: null, list: action.list };
    case "BOOT_FAIL":
      return { ...state, boot: "error", bootError: action.error };
    case "LIST_OK":
      return { ...state, list: action.list };

    case "NEW":
      return {
        ...state, token: action.token, conversationId: null, messages: [], opening: false, openError: null,
        sending: false, pending: null, sendError: null, lastQuestion: null,
      };
    case "OPEN_START":
      return {
        ...state, token: action.token, conversationId: action.conversationId, messages: [], opening: true,
        openError: null, sending: false, pending: null, sendError: null, lastQuestion: null,
      };
    case "OPEN_OK":
      return action.token !== state.token ? state : { ...state, opening: false, messages: action.messages };
    case "OPEN_FAIL":
      return action.token !== state.token ? state : { ...state, opening: false, openError: action.error };

    case "SEND_START":
      return { ...state, sending: true, pending: action.question, lastQuestion: action.question, sendError: null };
    case "SEND_OK": {
      if (action.token !== state.token) return state; // the user moved to another conversation
      const { conversation, userMessage, assistantMessage } = action.result;
      return {
        ...state, sending: false, pending: null, sendError: null,
        conversationId: conversation.conversationId,
        messages: [...state.messages, userMessage, assistantMessage],
        list: upsertConversation(state.list, conversation),
      };
    }
    case "SEND_FAIL":
      return action.token !== state.token ? state : { ...state, sending: false, pending: null, sendError: action.error };
    case "DISMISS_ERROR":
      return { ...state, sendError: null, openError: null, deleteError: null };

    case "DELETE_OK": {
      const list = state.list.filter((item) => item.conversationId !== action.conversationId);
      return action.conversationId === state.conversationId
        ? { ...chatReducer(state, { type: "NEW", token: action.token }), list, deleteError: null }
        : { ...state, list, deleteError: null };
    }
    case "DELETE_FAIL":
      return { ...state, deleteError: action.error };
    default:
      return state;
  }
}

/** Can this text be sent right now? (no duplicate submissions while an answer is pending) */
export function canSend(text, sending) {
  const trimmed = text.trim();
  return !sending && trimmed.length > 0 && trimmed.length <= MAX_MESSAGE_LENGTH;
}

/** Enter sends, Shift+Enter makes a new line; Enter while composing text (IME) does nothing. */
export function enterKeyAction({ key, shiftKey = false, isComposing = false }) {
  return key === "Enter" && !shiftKey && !isComposing ? "send" : null;
}

/**
 * Turns an API error ({ code, message }) into what the screen shows:
 * action = retry | analyze | new | none; `title` names the problem, `error.message` stays the detail.
 */
export function describeChatError(error) {
  switch (error?.code) {
    case "ANALYSIS_REQUIRED":
      return { title: "Run the analysis first", action: "analyze" };
    case "AI_NOT_CONFIGURED":
      return { title: "The AI assistant is not set up", action: "none" };
    case "AI_RATE_LIMITED":
      return { title: "The AI service is busy", action: "retry" };
    case "AI_TIMEOUT":
    case "TIMEOUT":
      return { title: "The answer took too long", action: "retry" };
    case "AI_UNAVAILABLE":
    case "AI_BAD_RESPONSE":
      return { title: "The AI service could not answer", action: "retry" };
    case "NETWORK_ERROR":
      return { title: "Cannot reach the server", action: "retry" };
    case "DATABASE_UNAVAILABLE":
      return { title: "The database is not available", action: "retry" };
    case "CONVERSATION_FULL":
      return { title: "This conversation is full", action: "new" };
    case "CONVERSATION_LIMIT_REACHED":
      return { title: "Too many conversations", action: "none" };
    case "CONVERSATION_NOT_FOUND":
      return { title: "This conversation no longer exists", action: "new" };
    case "INVALID_CHAT_MESSAGE":
      return { title: "This message cannot be sent", action: "none" };
    default:
      return { title: "Something went wrong", action: "retry" };
  }
}

const formatNumber = (value) =>
  typeof value === "number" ? new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 }).format(value) : String(value);

const AGGREGATION_WORDS = { count: "Count", sum: "Sum", mean: "Average", median: "Median", min: "Minimum", max: "Maximum" };

/**
 * One server-side calculation (what Gemini asked DataLens to compute) as plain text:
 * { title, lines[] }. Never invents numbers: it only re-words the stored result.
 */
export function formatCalculation(calc) {
  const { tool, input = {}, result, error } = calc ?? {};
  if (error) return { title: tool === "count_rows" ? "Row count" : "Calculation", lines: [`Could not be calculated: ${error}`] };
  if (result?.truncated) return { title: "Calculation", lines: ["The result is too large to show here."] };

  if (tool === "count_rows") {
    return {
      title: "Row count",
      lines: [`${formatNumber(result.matchingRows)} of ${formatNumber(result.totalRows)} rows match.`],
    };
  }

  const word = AGGREGATION_WORDS[result?.aggregation ?? input.aggregation] ?? "Result";
  const measure = result?.measure ? ` of ${result.measure}` : "";
  if (Array.isArray(result?.groups)) {
    const shown = result.groups.slice(0, 5).map((g) => `${g.label}: ${formatNumber(g.value)} (${formatNumber(g.count)} rows)`);
    const hidden = result.groups.length - shown.length + (result.omittedGroups ?? 0);
    if (hidden > 0) shown.push(`…and ${formatNumber(hidden)} more group(s)`);
    return { title: `${word}${measure} by ${result.groupBy}`, lines: shown };
  }
  const note = result?.skippedMissing > 0 ? `, ${formatNumber(result.skippedMissing)} missing skipped` : "";
  return {
    title: `${word}${measure}`,
    lines: [`${formatNumber(result?.value)} (from ${formatNumber(result?.usedRecords)} rows${note})`],
  };
}

/** "5 Dec 2026, 14:03", or "" when the time is missing or invalid. */
export function formatMessageTime(iso) {
  const date = new Date(iso);
  if (!iso || Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" }).format(date);
}
