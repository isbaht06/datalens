import mongoose from "mongoose";

const { Schema } = mongoose;

export const REPORT_STATUSES = Object.freeze(["generating", "generated", "failed"]);

// Report (an Entity class in the UML, Day 11). One document per generated PDF report. The PDF
// itself is a file in the report folder (server/reports/<id>.pdf); this record holds the metadata:
// which dataset and which saved analysis VERSION the numbers came from, the selected sections and
// charts, the page count and the lifecycle status (generating -> generated | failed, UML item U3).
// `analysisId` makes the "AnalysisResult 1 -> 0..* Report" aggregation of the UML real (item U6).
// The dataset name is copied in, so the history still reads well if the name changes later.
const reportSchema = new Schema(
  {
    datasetId: { type: Schema.Types.ObjectId, ref: "Dataset", required: true },
    analysisId: { type: Schema.Types.ObjectId, ref: "AnalysisResult", required: true },
    analysisVersion: { type: Number, required: true, min: 1 },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    datasetName: { type: String, required: true, maxlength: 255 },
    sheetName: { type: String, default: null },
    sections: { type: [String], required: true },
    // The normalized chart requests (same fields as GET /charts) that were drawn into the PDF.
    charts: { type: [Schema.Types.Mixed], default: [] },
    status: { type: String, enum: REPORT_STATUSES, default: "generating", required: true },
    storedFileName: {
      type: String,
      default: null,
      // Only "<24-hex id>.pdf" and only the report's own id: no path can ever be stored.
      validate: {
        validator(value) {
          return value === null || value === undefined || value === `${this._id}.pdf`;
        },
        message: "storedFileName must be exactly <_id>.pdf",
      },
    },
    sizeBytes: { type: Number, default: null, min: 0 },
    pageCount: { type: Number, default: null, min: 1 },
    errorCode: { type: String, default: null },
    errorMessage: { type: String, default: null },
    generatedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// "Reports of this dataset, newest first" and "all reports, newest first".
reportSchema.index({ datasetId: 1, createdAt: -1 });
reportSchema.index({ createdAt: -1 });

export const Report = mongoose.model("Report", reportSchema);
