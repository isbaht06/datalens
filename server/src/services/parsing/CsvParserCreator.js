import { ParserCreator } from "./ParserCreator.js";
import { CsvParser } from "./CsvParser.js";

// CONCRETE CREATOR in the Factory Method pattern: its factory method returns a CsvParser.
// All validation and shaping (headers, limits, blank rows) is inherited from ParserCreator.
export class CsvParserCreator extends ParserCreator {
  createParser() {
    return new CsvParser();
  }
}
