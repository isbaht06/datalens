import { ParserCreator } from "./ParserCreator.js";
import { XlsxParser } from "./XlsxParser.js";

// CONCRETE CREATOR in the Factory Method pattern: its factory method returns an XlsxParser.
// All validation and shaping (headers, limits, blank rows) is inherited from ParserCreator.
export class XlsxParserCreator extends ParserCreator {
  createParser() {
    return new XlsxParser();
  }
}
