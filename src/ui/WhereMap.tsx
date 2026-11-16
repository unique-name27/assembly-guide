/**
 * The small "where it sits" drawing for the selected part: the whole machine from above and from
 * the side, with the part's seat marked by a filled shape and, when it is small, a ring. It is a
 * picture of what the "Where" line already says in words, so screen readers skip it.
 */
import type { PartEntry, PartsFile } from '../schema/parts';
import { MAP_WORDS, partPlace, whereDrawing, type Ring } from './locator';

/** The plan is drawn no bigger than this: wide enough for FRONT and REAR, in 12 px words, to sit above its two ends. */
const MAP_WIDTH = 110;
const MAP_PLAN_HEIGHT = 54;

const ring = (at: Ring | null) => at && <circle class="ring" cx={at.cx} cy={at.cy} r={at.r} />;

export function WhereMap({ part, file }: { part: PartEntry; file: PartsFile }) {
  const place = partPlace(part, file);
  if (!place) return null;
  const { width, height, plan, side, planSpot, sideSpot, planRing, sideRing } = whereDrawing(place, MAP_WIDTH, MAP_PLAN_HEIGHT);
  /** Room on the right for the name of each view, in 12 px words. */
  const names = 96;
  const nameX = width + 2;
  return (
    <svg class="where-map" width={width + names} height={height} viewBox={`0 0 ${width + names} ${height}`} aria-hidden="true" focusable="false">
      <text x={plan.x} y={MAP_WORDS - 4}>
        FRONT
      </text>
      <text x={plan.x + plan.width} y={MAP_WORDS - 4} text-anchor="end">
        REAR
      </text>
      <rect class="machine" x={plan.x} y={plan.y} width={plan.width} height={plan.height} rx="2" />
      <rect class="spot" x={planSpot.x} y={planSpot.y} width={planSpot.width} height={planSpot.height} />
      {ring(planRing)}
      <text class="view" x={nameX} y={plan.y + plan.height / 2 + 4}>
        From above
      </text>
      <rect class="machine" x={side.x} y={side.y} width={side.width} height={side.height} rx="2" />
      <rect class="spot" x={sideSpot.x} y={sideSpot.y} width={sideSpot.width} height={sideSpot.height} />
      {ring(sideRing)}
      <text class="view" x={nameX} y={side.y + side.height / 2 + 4}>
        From the side
      </text>
    </svg>
  );
}
