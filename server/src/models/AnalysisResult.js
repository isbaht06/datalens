import mongoose from "mongoose";

const { Schema } = mongoose;

// AnalysisResult (an Entity class in the UML). One document per analysis run of a dataset.
// Re-analyzing never overwrites: it adds version 2, 3, ... and the newest version is shown.
//
// `results` holds one entry per analysis strategy, keyed by the strategy key, for example
// { statistics: {...} } on Day 5. Days 6 and 7 add keys (quality, outliers, patterns, ...)
// without changing this schema.
const analysisResultSchema = new Schema(
  {
    datasetId: {
      type: Schema.Types.ObjectId,
      ref: "Dataset",
      required: true,
      index: true,
    },
    version: { type: Number, required: true, min: 1 },
    strategies: { type: [String], default: [] }, // keys of the strategies that ran
    results: { type: Schema.Types.Mixed, required: true },
    durationMs: { type: Number, required: true, min: 0 },
    computedAt: { type: Date, required: true },
  },
  { timestamps: true },
);

// One version number per dataset; also makes "latest version" a fast lookup.
analysisResultSchema.index({ datasetId: 1, version: -1 }, { unique: true });

export const AnalysisResult = mongoose.model(
  "AnalysisResult",
  analysisResultSchema,
);
