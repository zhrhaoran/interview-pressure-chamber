import {
  DIMENSIONS,
  type Dimension,
  type QuestionTurn,
  type Radar,
} from "../../contracts/interview";
import { EngineError } from "../errors";
import type { DimensionScores } from "./schemas";

export const DIMENSION_WEIGHTS: Record<Dimension, number> = {
  professional: 0.2,
  logic: 0.2,
  pressure: 0.2,
  honesty: 0.2,
  communication: 0.2,
};

export function calculateRadar(scoreHistory: DimensionScores[]): Radar {
  if (!scoreHistory.length) {
    throw new EngineError(
      "E_SESSION_NOT_READY",
      "至少完成一道问答后才能生成复盘报告",
      false,
    );
  }

  const radar = {} as Radar;
  for (const dimension of DIMENSIONS) {
    const total = scoreHistory.reduce(
      (sum, scores) => sum + scores[dimension],
      0,
    );
    radar[dimension] = Math.round((total / scoreHistory.length) * 10) / 10;
  }
  return radar;
}

export function calculateOfferIndex(radar: Radar): number {
  const weighted = DIMENSIONS.reduce(
    (sum, dimension) =>
      sum + (radar[dimension] / 5) * DIMENSION_WEIGHTS[dimension] * 100,
    0,
  );
  return Math.round(weighted);
}

export function handbookTurnIds(turns: QuestionTurn[]): string[] {
  return turns
    .filter((turn) => turn.evaluation && turn.evaluation.score <= 3)
    .map((turn) => turn.id);
}
