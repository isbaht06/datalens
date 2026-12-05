import mongoose from "mongoose";

const { Schema } = mongoose;

// ChatMessage (an Entity class in the UML). One document per message, so a question and its
// answer are two documents with role "user" and "assistant" (UML item U5: the submitted diagram
// shows question + answer in one object). `seq` is the position inside the conversation and is
// the only ordering that is trusted. The assistant fields mirror the Day 9 chat response.
const chatMessageSchema = new Schema(
  {
    conversationId: { type: Schema.Types.ObjectId, ref: "Conversation", required: true },
    // Stored on every message so a lookup can always be restricted to one dataset.
    datasetId: { type: Schema.Types.ObjectId, ref: "Dataset", required: true },
    seq: { type: Number, required: true, min: 0 },
    role: { type: String, required: true, enum: ["user", "assistant"] },
    content: { type: String, required: true, maxlength: 4000 },

    // Assistant messages only:
    answerable: { type: Boolean },
    groundedFacts: { type: [String], default: undefined },
    limitations: { type: String, default: undefined },
    calculations: { type: Schema.Types.Mixed, default: undefined },
    model: { type: String },
    analysisVersion: { type: Number },
  },
  { timestamps: true },
);

chatMessageSchema.index({ conversationId: 1, seq: 1 }, { unique: true });
chatMessageSchema.index({ datasetId: 1 }); // used when a dataset is deleted

export const ChatMessage = mongoose.model("ChatMessage", chatMessageSchema);
