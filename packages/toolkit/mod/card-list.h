#pragma once
#include "game.h"

/** Opens a list of every card. A tap gives the player that card. */
void openCards(Handler *handler);
/** The window of the list has no plain buttons, so it copies this one. */
void keepButton(Object *button);
/** Fills the list when its window starts. Does nothing for other windows. */
void fillCards(Object *popup);
/** Shows other cards when the list was scrolled. Does nothing for others. */
void moveCards(Object *scroller);
