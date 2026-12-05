import { isDatabaseConnected } from "../config/database.js";
import { ChatMessage } from "../models/ChatMessage.js";
import { Conversation } from "../models/Conversation.js";
import { Dataset } from "../models/Dataset.js";
import {
  MAX_CONVERSATIONS_PER_DATASET,
  MAX_MESSAGES_PER_CONVERSATION,
  conversationError,
} from "../utils/conversationErrors.js";
import { datasetError } from "../utils/datasetErrors.js";
import { requireConversationId } from "./ai/conversationRequest.js";
import { isConnectionProblem, requireValidId, run } from "./dbGuards.js";

// Conversation service (Day 10): stores and reads the chat history of a dataset in MongoDB.
// Every lookup uses BOTH the dataset id and the conversation id, so a conversation can never be
// read or deleted through another dataset. Models, connection check and logger can be replaced
// in tests (D31).
//
// Failed questions are never stored: the question and its answer are saved together, only after
// Gemini answered (saveExchange), so a failed request cannot leave a half conversation or a
// duplicate when the user retries.

export const HISTORY_MESSAGES_FOR_AI = 6; // the last 3 questions and answers
const TITLE_MAX = 80;

const toIso = (value) => (value instanceof Date ? value.toISOString() : value);

const toConversationDto = (doc) => ({
  conversationId: String(doc._id),
  datasetId: String(doc.datasetId),
  title: doc.title,
  messageCount: doc.messageCount,
  createdAt: toIso(doc.createdAt),
  lastMessageAt: toIso(doc.lastMessageAt),
});

const toMessageDto = (doc) => ({
  messageId: String(doc._id),
  role: doc.role,
  content: doc.content,
  createdAt: toIso(doc.createdAt),
  ...(doc.role === "assistant"
    ? {
        answerable: doc.answerable,
        groundedFacts: [...(doc.groundedFacts ?? [])],
        limitations: doc.limitations ?? null,
        calculations: doc.calculations ?? [],
        model: doc.model ?? null,
        analysisVersion: doc.analysisVersion ?? null,
      }
    : {}),
});

// The first question, on one line, shortened: the title shown in the history list.
const makeTitle = (question) => {
  const oneLine = question.replace(/\s+/g, " ").trim();
  return oneLine.length > TITLE_MAX ? `${oneLine.slice(0, TITLE_MAX - 1)}…` : oneLine;
};

export function createConversationService({
  conversationModel = Conversation,
  messageModel = ChatMessage,
  datasetModel = Dataset,
  isConnected = isDatabaseConnected,
  logger = console,
  clock = () => Date.now(),
} = {}) {
  const assertConnected = () => {
    if (!isConnected()) throw datasetError("DATABASE_UNAVAILABLE");
  };

  const ensureDataset = async (datasetId) => {
    const record = await run(() => datasetModel.findById(datasetId));
    if (!record) throw datasetError("DATASET_NOT_FOUND");
    return record;
  };

  // The ONE place a conversation is looked up: always restricted to its dataset.
  const findConversation = async (datasetId, conversationId) => {
    const doc = await run(() => conversationModel.findOne({ _id: conversationId, datasetId }));
    if (!doc) throw conversationError("CONVERSATION_NOT_FOUND");
    return doc;
  };

  // Best effort: a failed undo is only logged, it must never hide the original error.
  const attempt = async (label, operation) => {
    try {
      await operation();
    } catch (error) {
      logger.error(`Chat cleanup failed (${label}): ${error.message}`);
    }
  };

  return {
    /** Conversations of a dataset, most recently active first (at most 50 exist). */
    async listConversations(datasetId) {
      requireValidId(datasetId);
      assertConnected();
      await ensureDataset(datasetId);
      const docs = await run(() =>
        conversationModel
          .find({ datasetId })
          .sort({ lastMessageAt: -1, _id: -1 })
          .limit(MAX_CONVERSATIONS_PER_DATASET)
          .exec(),
      );
      return { datasetId, conversations: docs.map(toConversationDto), total: docs.length };
    },

    /** One conversation with all its messages, oldest first. */
    async getConversation(datasetId, conversationId) {
      requireValidId(datasetId);
      requireConversationId(conversationId);
      assertConnected();
      await ensureDataset(datasetId);
      const conversation = await findConversation(datasetId, conversationId);
      const messages = await run(() =>
        messageModel
          .find({ conversationId: conversation._id, datasetId })
          .sort({ seq: 1 })
          .limit(MAX_MESSAGES_PER_CONVERSATION)
          .exec(),
      );
      return { datasetId, conversation: toConversationDto(conversation), messages: messages.map(toMessageDto) };
    },

    /** Deletes a conversation and its messages. Messages go first, so a retry always works. */
    async deleteConversation(datasetId, conversationId) {
      requireValidId(datasetId);
      requireConversationId(conversationId);
      assertConnected();
      await ensureDataset(datasetId);
      const conversation = await findConversation(datasetId, conversationId);
      await run(() => messageModel.deleteMany({ conversationId: conversation._id, datasetId }));
      await run(() => conversationModel.deleteOne({ _id: conversation._id, datasetId }));
      return { conversationId: String(conversation._id), deleted: true };
    },

    /** Dataset deletion: removes every conversation and message of one dataset (idempotent). */
    async deleteForDataset(datasetId) {
      await run(() => messageModel.deleteMany({ datasetId }));
      await run(() => conversationModel.deleteMany({ datasetId }));
    },

    /**
     * Called by chatService BEFORE spending a Gemini request. Checks the limits and returns the
     * conversation (null = a new one will be created) and the last messages as plain history
     * for follow-up questions.
     */
    async prepareExchange(datasetId, conversationId) {
      if (conversationId) {
        const conversation = await findConversation(datasetId, conversationId);
        if (conversation.messageCount + 2 > MAX_MESSAGES_PER_CONVERSATION) throw conversationError("CONVERSATION_FULL");
        const recent = await run(() =>
          messageModel
            .find({ conversationId: conversation._id, datasetId })
            .sort({ seq: -1 })
            .limit(HISTORY_MESSAGES_FOR_AI)
            .exec(),
        );
        const history = recent.reverse().map((m) => ({ role: m.role, content: m.content }));
        return { conversation, history };
      }
      const existing = await run(() => conversationModel.countDocuments({ datasetId }));
      if (existing >= MAX_CONVERSATIONS_PER_DATASET) throw conversationError("CONVERSATION_LIMIT_REACHED");
      return { conversation: null, history: [] };
    },

    /**
     * Saves a question and its successful answer as two messages (and the conversation itself when
     * it is new). The two sequence numbers are reserved with ONE atomic update, so two requests
     * at the same time can never write the same position.
     * @returns {{conversation, userMessage, assistantMessage}}
     */
    async saveExchange({ datasetId, conversation, question, reply, askedAt }) {
      const now = new Date(clock());
      let target = conversation;
      const isNew = !target;
      if (isNew) {
        target = await run(() =>
          conversationModel.create({
            datasetId,
            title: makeTitle(question),
            messageCount: 0,
            lastMessageAt: now,
          }),
        );
      }

      const undoNew = () => attempt("remove empty conversation", () => conversationModel.deleteOne({ _id: target._id, datasetId }));

      const reserved = await run(() =>
        conversationModel.findOneAndUpdate(
          { _id: target._id, datasetId, messageCount: { $lte: MAX_MESSAGES_PER_CONVERSATION - 2 } },
          { $inc: { messageCount: 2 }, $set: { lastMessageAt: now } },
          { new: true },
        ),
      ).catch(async (error) => {
        if (isNew) await undoNew();
        throw error;
      });

      if (!reserved) {
        // Deleted or filled by a request at the same moment.
        const stillThere = await run(() => conversationModel.findOne({ _id: target._id, datasetId }));
        throw conversationError(stillThere ? "CONVERSATION_FULL" : "CONVERSATION_NOT_FOUND");
      }

      const firstSeq = reserved.messageCount - 2;
      try {
        const [userDoc, assistantDoc] = await run(() =>
          messageModel.insertMany([
            { conversationId: reserved._id, datasetId, seq: firstSeq, role: "user", content: question, createdAt: askedAt ?? now },
            {
              conversationId: reserved._id,
              datasetId,
              seq: firstSeq + 1,
              role: "assistant",
              content: reply.answer,
              answerable: reply.answerable,
              groundedFacts: reply.groundedFacts,
              limitations: reply.limitations ?? undefined,
              calculations: reply.calculations,
              model: reply.model,
              analysisVersion: reply.analysisVersion,
              createdAt: now,
            },
          ]),
        );
        return {
          conversation: toConversationDto(reserved),
          userMessage: toMessageDto(userDoc),
          assistantMessage: toMessageDto(assistantDoc),
        };
      } catch (error) {
        // Nothing was stored: give the reserved positions back (or drop the new conversation).
        if (isNew) await undoNew();
        else {
          await attempt("release reserved positions", () =>
            conversationModel.findOneAndUpdate({ _id: reserved._id, datasetId }, { $inc: { messageCount: -2 } }),
          );
        }
        throw isConnectionProblem(error) ? datasetError("DATABASE_UNAVAILABLE") : error;
      }
    },
  };
}
