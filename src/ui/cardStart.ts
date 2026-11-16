/**
 * Where the step card starts when a step comes on screen, and whether the band with the tool and
 * the torque may rest along its bottom edge. Pure numbers (CSS pixels, measured from the top of
 * the card's content), so the rule can be tested without a page.
 *
 * The card holds, from the top: the title, the warnings, the cautions, then the rest. What must be
 * in view, most important first: the warnings (each with its button), the band, the title.
 *
 *   everything fits       the card starts at its top; the band rests at the foot when the step has one
 *   the title cannot fit  the card starts at its first warning (the title is one line up, reached by
 *                         scrolling); the band rests at the foot when the warnings leave it room
 *   short by a few pixels the air above the first warning gives way before the band does: the card
 *                         starts with the warning 2 px under its top edge, and the band still rests
 *   a card too short for  the card still starts at its first warning, so its heading and its button
 *   the warnings alone    are what is seen; the band then scrolls with the rest
 *   no warning            the card starts at its top; the band rests at the foot when the title leaves it room
 */
export interface CardMeasure {
  /** How much of the card shows at once. */
  room: number;
  /** Top of the first warning and bottom of the last one; with no warning, both are the bottom of the title. */
  warningsTop: number;
  warningsBottom: number;
  /** Height of the band with the tool and the torque; 0 when the step has none. */
  band: number;
  /** Room kept between the last thing that must show and the band resting under it. */
  gap: number;
  /** The air above the first line of the card (its padding). */
  air: number;
  /** Bottom of the title (the first line of the card). */
  titleBottom: number;
  hasWarning: boolean;
}

export interface CardStart {
  /** How far down the card starts scrolled; 0 is its top. */
  lead: number;
  /** Whether the band rests along the bottom edge of the card. */
  pin: boolean;
}

export function cardStart(measure: CardMeasure): CardStart {
  const under = measure.band > 0 ? measure.gap + measure.band : 0;
  // Title, warnings and band, all at once.
  if (measure.warningsBottom + under <= measure.room) return { lead: 0, pin: measure.band > 0 };
  if (!measure.hasWarning) return { lead: 0, pin: false };
  // The title gives way: from the first warning down, with the whole of the title out of sight (never half a line of it).
  const lead = Math.max(0, Math.ceil(Math.max(measure.titleBottom, measure.warningsTop - measure.air)));
  if (measure.band > 0 && measure.warningsBottom - lead + under > measure.room) {
    // Short by less than the air above the first warning (a phone held sideways, 640 x 360, after Next at the
    // warning: short by one pixel): the air gives way before the band does. The warning then starts just under
    // the top edge, and the tool and the torque stay in view.
    const tight = Math.ceil(measure.warningsTop - AIR_LEAST);
    if (tight > lead && measure.warningsBottom - tight + under <= measure.room) return { lead: tight, pin: true };
    return { lead, pin: false };
  }
  return { lead, pin: measure.band > 0 };
}

/** The least air kept above the first warning when the card starts at it, CSS pixels: its edge is never flush with the card's. */
const AIR_LEAST = 2;
