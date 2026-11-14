import { describe, expect, it } from "vitest";
import type { QuestionTurn } from "../../contracts/interview";
import {
  calculateOfferIndex,
  calculateRadar,
  handbookTurnIds,
} from "../services/report";
import type { DimensionScores } from "../services/schemas";

const scores = (value: 0 | 1 | 2 | 3 | 4 | 5): DimensionScores => ({
  professional: value,
  logic: value,
  pressure: value,
  honesty: value,
  communication: value,
});

describe("report scoring", () => {
  it("calculates deterministic radar and offer index", () => {
    const radar = calculateRadar([scores(2), scores(4)]);
    expect(radar).toEqual({
      professional: 3,
      logic: 3,
      pressure: 3,
      honesty: 3,
      communication: 3,
    });
    expect(calculateOfferIndex(radar)).toBe(60);
  });

  it("rejects a report without any evaluated answer", () => {
    expect(() => calculateRadar([])).toThrowError(
      expect.objectContaining({ code: "E_SESSION_NOT_READY" }),
    );
  });

  it("selects low-scoring turns for the handbook", () => {
    const turns = [
      { id: "low", evaluation: { score: 2 } },
      { id: "high", evaluation: { score: 5 } },
      { id: "unanswered" },
    ] as QuestionTurn[];
    expect(handbookTurnIds(turns)).toEqual(["low"]);
  });
});
