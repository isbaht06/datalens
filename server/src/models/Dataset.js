import mongoose from "mongoose";

const { Schema } = mongoose;

// Dataset record (an Entity class in the UML). MongoDB stores METADATA only (decision D29):
// the dataset rows stay in the original uploaded file and are re-read from it when needed.

// One column of the dataset. Shape comes from the parser's header mapping (decision D18).
const columnSchema = new Schema(
  {
    index: { type: Number, required: true, min: 0 },
    name: { type: String, required: true }, // unique working name, e.g. "Column 3"
    originalName: { type: String, default: "" }, // header text exactly as in the file
    renamed: { type: Boolean, default: false },
    reason: { type: String, enum: ["blank", "duplicate", null], default: null },
    // Filled in at upload by type inference (Step 9). null = unknown (all cells missing,
    // or a dataset saved before Step 9). "identifier" marks label-like numbers (ids, codes,
    // zip, phone) that must be excluded from numeric statistics.
    type: {
      type: String,
      enum: ["numeric", "identifier", "date", "boolean", "categorical", null],
      default: null,
    },
  },
  { _id: false },
);

const datasetSchema = new Schema(
  {
    // Display only. NEVER used to build a file path (decision D30).
    originalName: { type: String, required: true, trim: true, maxlength: 255 },

    // Must be exactly "<this dataset's _id>.<fileType>", for example "65f...a1.csv".
    // Rule 1 (pattern) blocks path traversal; rule 2 ties the name to this dataset.
    storedFileName: {
      type: String,
      required: true,
      match: [/^[a-f0-9]{24}\.(csv|xlsx)$/, "Invalid stored file name."],
      validate: {
        // A normal function (not an arrow) so `this` is the document being validated.
        validator: function (value) {
          return value === `${this._id}.${this.fileType}`;
        },
        message: "storedFileName must be exactly <_id>.<fileType>.",
      },
    },

    fileType: { type: String, required: true, enum: ["csv", "xlsx"] },
    sheetName: { type: String, default: null }, // worksheet that was read (null for CSV)
    sheetNames: { type: [String], default: [] }, // all worksheet names (empty for CSV)

    sizeBytes: { type: Number, required: true, min: 0 },
    rowCount: { type: Number, required: true, min: 1 },
    columnCount: { type: Number, required: true, min: 1 },
    columns: { type: [columnSchema], default: [] },

    // Limits in force at upload time, so older datasets can still be re-parsed (D29).
    limits: {
      type: new Schema(
        {
          maxRows: { type: Number, required: true, min: 1 },
          maxColumns: { type: Number, required: true, min: 1 },
        },
        { _id: false },
      ),
      required: true,
    },

    status: {
      type: String,
      enum: ["uploaded", "analyzing", "analyzed", "failed"],
      default: "uploaded",
    },
  },
  { timestamps: true }, // adds createdAt and updatedAt
);

// Column consistency rules (decision D33). They are PATH validators, not a pre('validate')
// hook, because validateSync() skips hooks and these rules must also run in offline tests.
// Each one skips when columnCount is missing: "required" already reports that problem.
const hasColumnCount = (doc) => typeof doc.columnCount === "number";

datasetSchema.path("columns").validate({
  validator: function (columns) {
    return !hasColumnCount(this) || columns.length === this.columnCount;
  },
  message: "The number of columns must equal columnCount.",
});

datasetSchema.path("columns").validate({
  validator: function (columns) {
    // Column positions must be exactly 0, 1, 2, ... in order.
    return columns.every((column, position) => column.index === position);
  },
  message:
    "Column indexes must be 0, 1, 2, ... in order, with no gaps or repeats.",
});

datasetSchema.path("columns").validate({
  validator: function (columns) {
    return (
      new Set(columns.map((column) => column.name)).size === columns.length
    );
  },
  message: "Column working names must be unique.",
});

// The dataset history lists newest first.
datasetSchema.index({ createdAt: -1 });

export const Dataset = mongoose.model("Dataset", datasetSchema);
