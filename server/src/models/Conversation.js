import mongoose from "mongoose";

const { Schema } = mongoose;

// Conversation (Day 10): one chat thread about ONE dataset. The messages live in ChatMessage
// documents that point back here. A conversation is created by its first successful answer,
// so there are never empty conversations. `messageCount` is the number of stored messages
// (a question and its answer count as 2); it also enforces the per-conversation limit.
const conversationSchema = new Schema(
  {
    datasetId: { type: Schema.Types.ObjectId, ref: "Dataset", required: true },
    title: { type: String, required: true, trim: true, maxlength: 80 },
    messageCount: { type: Number, required: true, min: 0, default: 0 },
    lastMessageAt: { type: Date, required: true },
  },
  { timestamps: true },
);

// "Conversations of this dataset, most recently active first".
conversationSchema.index({ datasetId: 1, lastMessageAt: -1 });

export const Conversation = mongoose.model("Conversation", conversationSchema);
