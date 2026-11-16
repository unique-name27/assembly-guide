/**
 * The selected part's card in the corner of a wide window has two layouts: a roomy one, and a
 * tighter one (a little wider, less air between its lines) for when it has little room, so that
 * every fact and both drawings still show whole with nothing to scroll (see app.css).
 *
 * Which one is decided for the window, not per part, so the card does not change shape from one
 * part to the next: tight on every window that is not tall, and on a taller one whose card has
 * less room than the roomy layout needs for the tallest card (the move buttons open above the
 * dock at 1280 x 720). Should one card still not fit the roomy layout (a very long name), that
 * card alone is tightened, by measuring it as it is drawn.
 *
 * Where even the tight card has no room above the open move buttons (they were opened by hand in
 * a short window: 960 x 540, 1280 x 600), the card does not stay above them and scroll: it moves
 * to stand beside them, to their left, and runs down to the dock. It then has the whole height
 * above the dock again, and both drawings show.
 *
 * Where the card has too little height wherever it is placed (a window narrower than about 940 px
 * whose dock stands on three rows: 900 x 540, 800 x 500, with the move buttons open or put away),
 * it is not left to cut its drawings off: it becomes the short strip along the top that short
 * windows and phones already have (name, "Show where it goes", "More" for the rest, "Clear").
 * That is decided from the height the card really gets after it is placed.
 */

/** A window this tall or shorter always gets the tight card (it is the layout 960 x 540 was tuned for). */
export const TIGHT_WINDOW_PX = 640;
/** The roomy layout needs up to about 455 px for the tallest card of the stand-in; with less room than this the card is tight. */
export const ROOMY_NEEDS_PX = 480;
/** The tight layout needs up to 372 px for the tallest card of the stand-in; with less room than this above the move buttons the card stands beside them. */
export const TIGHT_NEEDS_PX = 380;
/** The air the card keeps above and below itself (the page's --edge, twice). */
const CARD_AIR_PX = 24;
/** The tight card's width, and the gap it keeps from the move buttons and from the panel when it stands beside the buttons. */
const TIGHT_WIDTH_PX = 300;
const BESIDE_GAP_PX = 8;

/** Where the card of the selected part goes, for a window: how it is laid out, where it has to stop, and how far from the window's right edge it stands (null: at the edge, as usual). */
export interface CardPlace {
  layout: 'roomy' | 'tight' | 'strip';
  floorPx: number;
  rightPx: number | null;
}

/**
 * `dockTopPx`: the top of the dock. `pad`: the move buttons when they are open above the dock
 * (their top and their left edge), else null. `panelRightPx`: where the panel at the left ends.
 * The card stands above the open move buttons when the tight card fits there; otherwise beside
 * them, when there is the width for that and more height to be had; otherwise above them as
 * before. `stripAllowed`: the window has the card in the corner and may swap it for the short
 * strip; the card becomes the strip when the place it was given still leaves the tight card too
 * little height (without it, the card scrolls there as before).
 */
export function placeCard(windowHeightPx: number, dockTopPx: number, pad: { topPx: number; leftPx: number } | null, panelRightPx: number, stripAllowed = false): CardPlace {
  const above = pad ? Math.min(dockTopPx, pad.topPx) : dockTopPx;
  let place: CardPlace = { layout: cardIsTight(windowHeightPx, above) ? 'tight' : 'roomy', floorPx: above, rightPx: null };
  if (pad && above - CARD_AIR_PX < TIGHT_NEEDS_PX && dockTopPx > above) {
    const right = pad.leftPx - BESIDE_GAP_PX;
    if (right - TIGHT_WIDTH_PX >= panelRightPx + BESIDE_GAP_PX) place = { layout: 'tight', floorPx: dockTopPx, rightPx: right };
  }
  // The height the card really gets where it now stands. Too little even for the tight card: the strip, along the top.
  // It keeps the place the card had: beside the open move buttons (so that what "More" opens has the height down
  // to the dock), else across the whole width, stopping above the buttons.
  if (stripAllowed && place.floorPx - CARD_AIR_PX < TIGHT_NEEDS_PX) return { layout: 'strip', floorPx: place.floorPx, rightPx: place.rightPx };
  return place;
}

/** `floorPx` is where the card has to stop: the top of the dock, or of the move buttons when they are open above it. */
export function cardIsTight(windowHeightPx: number, floorPx: number): boolean {
  return windowHeightPx <= TIGHT_WINDOW_PX || floorPx - CARD_AIR_PX < ROOMY_NEEDS_PX;
}

/** Tightens the card that is on the page when, in the roomy layout, it does not fit the room it has. */
export function fitDetailsCard(): void {
  const card = document.querySelector<HTMLElement>('.details');
  if (!card) return;
  if (card.dataset.tight === 'true') card.dataset.tight = 'false';
  // (Only the roomy card: the tight one has nothing tighter, and the strip scrolls what "More" opens.)
  if (document.documentElement.dataset.card === 'roomy' && card.scrollHeight > card.clientHeight + 1) card.dataset.tight = 'true';
}
