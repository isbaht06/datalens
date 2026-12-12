import { AppError } from "../../../utils/AppError.js";
import { INVALID_CHART_REQUEST } from "../../../utils/chartErrors.js";
import { INVALID_EXPLORER_QUERY } from "../../../utils/explorerErrors.js";
import { createDefaultChartBuilder } from "../../charts/index.js";
import { AGGREGATE_DECLARATION, runAggregate } from "./aggregateTool.js";
import { COUNT_ROWS_DECLARATION, runCountRows } from "./countRowsTool.js";
import { ToolInputError } from "./columnLookup.js";

// The deterministic tools Gemini may call (PRD FR-08: "calculate deterministically with server
// code"). Gemini only chooses WHICH tool and its arguments; every number comes from the same
// server code the Visualizations and Data Explorer use. A bad argument is not a crash: the
// message goes back to Gemini, which may correct the call (within the per-question tool budget).

export function createToolbox({
  chartBuilder = createDefaultChartBuilder(),
} = {}) {
  const tools = {
    aggregate: (args, dataset) => runAggregate(args, dataset, { chartBuilder }),
    count_rows: (args, dataset) => runCountRows(args, dataset),
  };

  return {
    declarations: [AGGREGATE_DECLARATION, COUNT_ROWS_DECLARATION],
    names: Object.keys(tools),

    /**
     * @returns {{ok: true, result: object} | {ok: false, error: string}}
     * Only mistakes in Gemini's arguments become {ok:false}; real bugs still throw.
     */
    run(name, args, dataset) {
      if (!Object.hasOwn(tools, name)) {
        return { ok: false, error: `Unknown tool "${name}".` };
      }
      const tool = tools[name];
      try {
        return { ok: true, result: tool(args ?? {}, dataset) };
      } catch (error) {
        const isInputProblem =
          error instanceof ToolInputError ||
          (error instanceof AppError &&
            (error.code === INVALID_CHART_REQUEST ||
              error.code === INVALID_EXPLORER_QUERY));
        if (isInputProblem) return { ok: false, error: error.message };
        throw error;
      }
    },
  };
}
