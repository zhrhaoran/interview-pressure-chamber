import { buildShareCardData, drawShareCard } from "../src/api/share";
import type { RenderShareCard } from "./contracts";

export { buildShareCardData };

export const renderShareCard: RenderShareCard = (data) => drawShareCard(data);
