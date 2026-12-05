import { useCallback, useEffect, useReducer, useRef } from "react";
import {
  askAssistant,
  deleteConversation,
  getConversation,
  getConversations,
} from "../../services/api";
import { chatReducer, initialState } from "./chatLogic";

// All behaviour of the AI Assistant screen: loads the saved history, opens / starts / deletes
// conversations and sends questions. State changes happen only in the reducer (chatLogic.js);
// nothing is set synchronously inside an effect.
//
// `initialConversationId` (from the URL) is opened after the history list has loaded; without it
// the most recently used conversation is opened, so a refresh shows the previous chat.
// `onConversationChange(id | null)` lets the page keep the URL in step with the open conversation.
export function useAssistant(datasetId, { initialConversationId = null, onConversationChange } = {}) {
  const [state, dispatch] = useReducer(chatReducer, initialState);
  const latest = useRef({ state, onConversationChange }); // the newest values, for async handlers
  useEffect(() => {
    latest.current = { state, onConversationChange };
  });
  const tokenRef = useRef(0); // bumped whenever the open conversation changes (see chatReducer)
  const sendingRef = useRef(false); // blocks a second submit within the same tick
  const initialIdRef = useRef(initialConversationId);
  const notify = useCallback((id) => latest.current.onConversationChange?.(id), []);

  // Loads one saved conversation. `token` makes sure a slow answer cannot overwrite a newer choice.
  const openLoaded = useCallback(
    async (conversationId) => {
      tokenRef.current += 1;
      const token = tokenRef.current;
      dispatch({ type: "OPEN_START", conversationId, token });
      try {
        const data = await getConversation(datasetId, conversationId);
        dispatch({ type: "OPEN_OK", token, messages: data.messages });
        notify(conversationId);
      } catch (error) {
        dispatch({ type: "OPEN_FAIL", token, error });
      }
    },
    [datasetId, notify],
  );

  const boot = useCallback(async () => {
    try {
      const { conversations } = await getConversations(datasetId);
      dispatch({ type: "BOOT_OK", list: conversations });
      const wanted = initialIdRef.current ?? conversations[0]?.conversationId ?? null;
      initialIdRef.current = null;
      if (wanted) await openLoaded(wanted);
    } catch (error) {
      dispatch({ type: "BOOT_FAIL", error });
    }
  }, [datasetId, openLoaded]);

  useEffect(() => {
    boot();
  }, [boot]);

  const open = useCallback(
    (conversationId) => {
      const { conversationId: current, openError } = latest.current.state;
      if (conversationId === current && !openError) return undefined;
      return openLoaded(conversationId);
    },
    [openLoaded],
  );

  const startNew = useCallback(() => {
    tokenRef.current += 1;
    dispatch({ type: "NEW", token: tokenRef.current });
    notify(null);
  }, [notify]);

  /** Sends a question. Resolves to true when the answer was received and saved. */
  const send = useCallback(
    async (question) => {
      if (sendingRef.current) return false;
      sendingRef.current = true;
      const token = tokenRef.current;
      const { conversationId } = latest.current.state;
      dispatch({ type: "SEND_START", question });
      try {
        const result = await askAssistant(datasetId, { message: question, conversationId });
        dispatch({ type: "SEND_OK", token, result });
        notify(result.conversationId);
        return true;
      } catch (error) {
        dispatch({ type: "SEND_FAIL", token, error });
        return false;
      } finally {
        sendingRef.current = false;
      }
    },
    [datasetId, notify],
  );

  const remove = useCallback(
    async (conversationId) => {
      try {
        await deleteConversation(datasetId, conversationId);
      } catch (error) {
        // Already gone counts as deleted; any other failure is shown and can be retried.
        if (error?.code !== "CONVERSATION_NOT_FOUND") {
          dispatch({ type: "DELETE_FAIL", error });
          return false;
        }
      }
      const wasOpen = latest.current.state.conversationId === conversationId;
      if (wasOpen) tokenRef.current += 1; // an answer still on its way belongs to the deleted chat
      dispatch({ type: "DELETE_OK", conversationId, token: tokenRef.current });
      if (wasOpen) notify(null);
      return true;
    },
    [datasetId, notify],
  );

  const dismissError = useCallback(() => dispatch({ type: "DISMISS_ERROR" }), []);

  return { state, open, startNew, send, remove, dismissError, retryBoot: boot };
}
