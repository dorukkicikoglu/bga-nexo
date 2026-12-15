/**
 *------
 * BGA framework: Gregory Isabelli & Emmanuel Colin & BoardGameArena
 * Nexo implementation : © Doruk Kicikoglu <doruk.kicikoglu@gmail.com>
 *
 * This code has been produced on the BGA studio platform for use on http://boardgamearena.com.
 * See http://en.boardgamearena.com/#!doc/Studio for more information.
 * -----
 *
 * BoardRules.ts
 */
//the board rules the draft needs (bounds, legal spots, height options, connectivity), the same as NEXOTableManager's (which
//checks the whole turn again on confirm). A board is a Map "x,y" => spot; every method is pure
class BoardRules {
    constructor(rules) {
        this.rules = rules;
    }
    static key(x, y) { return x + ',' + y; }
    static getBounds(board) {
        if (board.size === 0)
            return null;
        const spots = Array.from(board.values());
        return {
            minX: Math.min(...spots.map(spot => spot.x)),
            maxX: Math.max(...spots.map(spot => spot.x)),
            minY: Math.min(...spots.map(spot => spot.y)),
            maxY: Math.max(...spots.map(spot => spot.y)),
        };
    }
    //whether a tower at x y keeps the grid within gridSize rows and gridSize columns
    fitsGrid(board, x, y) {
        const bounds = BoardRules.getBounds(board);
        if (!bounds)
            return true;
        return Math.max(bounds.maxX, x) - Math.min(bounds.minX, x) + 1 <= this.rules.gridSize
            && Math.max(bounds.maxY, y) - Math.min(bounds.minY, y) + 1 <= this.rules.gridSize;
    }
    //empty spots where a new tower may go: orthogonally adjacent to a tower, within the grid. The first tower of the game goes at 0 0
    getLegalNewSpots(board) {
        if (board.size === 0)
            return [{ x: 0, y: 0 }];
        const spots = new Map();
        for (const spot of board.values()) {
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const x = spot.x + dx, y = spot.y + dy;
                const key = BoardRules.key(x, y);
                if (board.has(key) || spots.has(key) || !this.fitsGrid(board, x, y))
                    continue;
                spots.set(key, { x: x, y: y });
            }
        }
        return Array.from(spots.values());
    }
    //the heights a tower on this spot may have with maxHeight discs left: from 1 (a new tower) or the enemy tower's height + 1
    getHeightOptions(replacedHeight, discsLeft) {
        const minHeight = (replacedHeight === null) ? this.rules.minTowerHeight : replacedHeight + 1;
        const maxHeight = Math.min(this.rules.maxTowerHeight, discsLeft);
        const heights = [];
        for (let height = minHeight; height <= maxHeight; height++)
            heights.push(height);
        return heights;
    }
    //the keys of the spots orthogonally connected to startKey (itself included), among board's spots
    static getComponent(board, startKey) {
        const visited = new Set([startKey]);
        const queue = [startKey];
        while (queue.length > 0) {
            const spot = board.get(queue.shift());
            for (const neighborKey of [BoardRules.key(spot.x + 1, spot.y), BoardRules.key(spot.x - 1, spot.y), BoardRules.key(spot.x, spot.y + 1), BoardRules.key(spot.x, spot.y - 1)]) {
                if (board.has(neighborKey) && !visited.has(neighborKey)) {
                    visited.add(neighborKey);
                    queue.push(neighborKey);
                }
            }
        }
        return visited;
    }
    /**
     * [BGA] A player's largest areas of orthogonally connected towers (height doesn't matter): every area of the largest size, each
     * as a list of spots; empty with no tower. NEXOTableManager::getLargestGroups() mirrored (the player's own towers only,
     * grouped by getComponent()); used for the scoreboard's scoring highlight (BoardHandler.showScoringTowers) and, through
     * getLargestGroupSize, its previews. Change both together
     */
    static getLargestGroups(board, playerID) {
        const ownBoard = new Map();
        board.forEach((tower, key) => {
            if (Number(tower.player_id) === Number(playerID))
                ownBoard.set(key, tower);
        });
        const groups = [];
        const grouped = new Set();
        for (const key of ownBoard.keys()) {
            if (grouped.has(key))
                continue;
            const component = BoardRules.getComponent(ownBoard, key);
            component.forEach(componentKey => grouped.add(componentKey));
            groups.push(Array.from(component, componentKey => ({ x: ownBoard.get(componentKey).x, y: ownBoard.get(componentKey).y })));
        }
        if (groups.length === 0)
            return [];
        const largestSize = Math.max(...groups.map(group => group.length));
        return groups.filter(group => group.length === largestSize);
    }
    /**
     * [BGA] A player's score on a board: the size of their largest area (getLargestGroups), 0 with no tower. The same rule as
     * NEXOTableManager::getLargestGroupSize(); used for the scoreboard's preview of a draft (PlaceTowers.getPreviewScores)
     */
    static getLargestGroupSize(board, playerID) {
        const groups = BoardRules.getLargestGroups(board, playerID);
        return (groups.length === 0) ? 0 : groups[0].length;
    }
    /**
     * The draft after a tower of the turn is taken back: replacements stay, and a new tower stays only if it still reaches the
     * towers on the board through the turn's other new towers (the server checks the turn the same way). On an empty board,
     * the new towers reached from the earliest one left stay.
     */
    static keepConnectedPending(board, pending) {
        const newTowers = pending.filter(tower => tower.kind === 'new');
        if (newTowers.length === 0)
            return pending;
        const occupied = new Map(board);
        for (const tower of newTowers)
            occupied.set(BoardRules.key(tower.x, tower.y), tower);
        const reached = new Set();
        const startKeys = board.size > 0 ? Array.from(board.keys()) : [BoardRules.key(newTowers[0].x, newTowers[0].y)];
        for (const startKey of startKeys) {
            if (!reached.has(startKey))
                BoardRules.getComponent(occupied, startKey).forEach(key => reached.add(key));
        }
        return pending.filter(tower => tower.kind === 'replace' || reached.has(BoardRules.key(tower.x, tower.y)));
    }
}

/**
 *------
 * BGA framework: Gregory Isabelli & Emmanuel Colin & BoardGameArena
 * Nexo implementation : © Doruk Kicikoglu <doruk.kicikoglu@gmail.com>
 *
 * This code has been produced on the BGA studio platform for use on http://boardgamearena.com.
 * See http://en.boardgamearena.com/#!doc/Studio for more information.
 * -----
 *
 * UndoHoldHandler.ts
 */
/**
 * [BGA] Press and hold on the board's undo button (BoardHandler.renderPendingControls) takes the whole draft back. Pointer
 * events only, so mouse, pen and touch share one path. Released within Game.UNDO_HOLD_TAP_WINDOW: a tap, the button's own
 * click undoes the active tower as before (isTap). Held longer: a copy of the button (the ghost, .undo-hold-overlay, fixed in
 * <body>: outside the board's overflow: hidden and BGA's mobile zoom, so never clipped) takes its place, the button itself
 * hidden under it (.undo-hold-source, still taking the pointer). The copy grows from its bottom centre (Game.UNDO_HOLD_SCALE,
 * UNDO_HOLD_TOUCH_SCALE under a finger), so most of it sits above the thumb, nudged to stay inside the window, and fills bottom
 * to top (.undo-holding, Game.scss), the fill reaching the top at Game.UNDO_HOLD_DURATION, when the hold completes without
 * waiting for the release: a vibration, one pulse (.undo-hold-pulse, none with animations off or reduced motion), then onHold
 * (PlaceTowers.undoAllClicked), and the click that follows the release is swallowed. Let go before that, slide off the button,
 * or a pointercancel: nothing is undone, the fill drains and the copy shrinks back onto the button (CSS transitions, so it
 * reverses from wherever it was), then goes. Sliding off is a pointermove outside both the button and its grown copy (the
 * button's pointerleave too, before the copy shows); release and cancel are listened for on the window, since the finger may
 * be over the copy, not the button. One undo button at a time: attach() takes the new one each time the board rebuilds its
 * controls, and drops any press (and copy) on the old one.
 * [BGA] A completed hold also marks the hold as learned (localStorage), which ends the "Hold to undo all" hint
 * (BoardHandler.showUndoAllHint asks takeHintTurn)
 */
class UndoHoldHandler {
    constructor(game) {
        this.game = game;
        this.button = null;
        this.onHold = null;
        this.listeners = null;
        this.press = null;
        this.ghost = null;
        this.repositionFrame = null;
        this.suppressClick = false; //the press was a cancelled or completed hold: its click is not a tap
        this.clickSwallow = null; //after a completed hold, until the click that follows the release
        //[BGA] the "Hold to undo all" hint's bookkeeping, also kept in memory for when storage is off (private browsing): a hold that
        //undid everything (learned) ends it for good, and it shows at most Game.UNDO_ALL_HINT_MAX_SHOWS times
        this.hintLearned = UndoHoldHandler.readStorage(UndoHoldHandler.HINT_LEARNED_STORAGE_KEY) === '1';
        this.hintShows = parseInt(UndoHoldHandler.readStorage(UndoHoldHandler.HINT_SHOWN_STORAGE_KEY) ?? '0') || 0;
    }
    //the undo button just built; onHold takes the whole draft back
    attach(button, onHold) {
        this.detach();
        this.button = button;
        this.onHold = onHold;
        this.suppressClick = false;
        //inline, so the copy (cloneNode) carries them too
        button.style.setProperty('--undo-hold-fill-duration', `${Game.UNDO_HOLD_DURATION - Game.UNDO_HOLD_TAP_WINDOW}ms`);
        button.style.setProperty('--undo-hold-pulse-duration', `${Game.UNDO_HOLD_PULSE_DURATION}ms`);
        button.style.setProperty('--undo-hold-drain-duration', `${Game.UNDO_HOLD_DRAIN_DURATION}ms`);
        this.listeners = new AbortController();
        const signal = this.listeners.signal;
        button.addEventListener('pointerdown', (event) => this.onPointerDown(event), { signal });
        button.addEventListener('pointerleave', (event) => {
            if (!this.ghost)
                this.cancel(event.pointerId);
        }, { signal });
        button.addEventListener('contextmenu', (event) => event.preventDefault(), { signal }); //a long press opens no menu
        button.addEventListener('keydown', () => { this.suppressClick = false; }, { signal }); //Enter or Space is always a tap
    }
    //the board rebuilt its controls (or the draft ended): any press on the old button ends with nothing undone, its copy gone at
    //once. A completed hold's click swallow stays: its own undo is what rebuilt them
    detach() {
        this.clearPress();
        this.removeGhost();
        this.listeners?.abort();
        this.listeners = null;
        this.button = null;
        this.onHold = null;
    }
    //[BGA] asked by BoardHandler before it shows the "Hold to undo all" hint: false once learned or shown its last time; true
    //counts this showing
    takeHintTurn() {
        if (this.hintLearned || this.hintShows >= Game.UNDO_ALL_HINT_MAX_SHOWS)
            return false;
        this.hintShows++;
        UndoHoldHandler.writeStorage(UndoHoldHandler.HINT_SHOWN_STORAGE_KEY, this.hintShows.toString());
        return true;
    }
    markHintLearned() {
        this.hintLearned = true;
        UndoHoldHandler.writeStorage(UndoHoldHandler.HINT_LEARNED_STORAGE_KEY, '1');
    }
    //[BGA] the hint as on a new device: not learned, never shown (storage and memory). Game.debug_resetUndoHint (console)
    resetHint() {
        this.hintLearned = false;
        this.hintShows = 0;
        [UndoHoldHandler.HINT_LEARNED_STORAGE_KEY, UndoHoldHandler.HINT_SHOWN_STORAGE_KEY].forEach(key => {
            try {
                window.localStorage.removeItem(key);
            }
            catch (error) { }
        });
    }
    static readStorage(key) {
        try {
            return window.localStorage.getItem(key);
        }
        catch (error) {
            return null;
        }
    }
    static writeStorage(key, value) {
        try {
            window.localStorage.setItem(key, value);
        }
        catch (error) { } //storage off (private browsing): kept for this page only
    }
    //asked by the button's click listener: whether this click is a tap (undo the active tower), never one ending a hold
    isTap() {
        const tap = !this.suppressClick && !this.press;
        this.suppressClick = false;
        return tap;
    }
    onPointerDown(event) {
        const button = this.button;
        if (!button || this.press || button.disabled || (event.pointerType === 'mouse' && event.button !== 0))
            return;
        this.removeGhost(); //a cancelled hold's copy still draining
        this.suppressClick = false;
        //touch captures the pointer on the button implicitly: released, so a finger sliding off fires pointerleave. Not every
        //browser lets go of it, so a move off the button (and off its grown copy) cancels too
        if (button.hasPointerCapture(event.pointerId))
            button.releasePointerCapture(event.pointerId);
        const listeners = new AbortController();
        const signal = listeners.signal;
        const pointerID = event.pointerId;
        window.addEventListener('pointermove', (moveEvent) => {
            if (moveEvent.pointerId === pointerID && !this.isOverButton(moveEvent))
                this.cancel(pointerID);
        }, { capture: true, passive: true, signal });
        window.addEventListener('pointerup', (upEvent) => this.onPointerUp(upEvent), { capture: true, signal });
        window.addEventListener('pointercancel', (cancelEvent) => this.cancel(cancelEvent.pointerId), { capture: true, signal });
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        this.press = {
            pointerID: pointerID,
            scale: reducedMotion ? 1 : (event.pointerType === 'touch' ? Game.UNDO_HOLD_TOUCH_SCALE : Game.UNDO_HOLD_SCALE),
            completing: false,
            listeners: listeners,
            timers: [
                window.setTimeout(() => this.showGhost(), Game.UNDO_HOLD_TAP_WINDOW),
                window.setTimeout(() => this.completeHold(), Game.UNDO_HOLD_DURATION),
            ],
        };
    }
    //released within the tap window: a tap, its click undoes the active tower. Later, before the hold completes: a cancel
    onPointerUp(event) {
        if (!this.press || this.press.pointerID !== event.pointerId || this.press.completing)
            return;
        if (this.ghost)
            this.cancel(event.pointerId);
        else
            this.clearPress();
    }
    //nothing undone: the fill drains and the copy shrinks back (Game.scss transitions), and the press's click, if any, is not a tap
    cancel(pointerID) {
        if (!this.press || this.press.pointerID !== pointerID || this.press.completing)
            return;
        this.clearPress();
        this.suppressClick = true;
        this.releaseGhost();
    }
    clearPress() {
        this.press?.timers.forEach(timer => window.clearTimeout(timer));
        this.press?.listeners.abort();
        this.press = null;
        if (this.repositionFrame !== null) {
            cancelAnimationFrame(this.repositionFrame);
            this.repositionFrame = null;
        }
    }
    //the pointer (screen px) is on the button or on its copy as drawn, grown and nudged included
    isOverButton(event) {
        const boxes = [this.button, this.ghost?.copy].filter((element) => !!element).map(element => Game.getScreenRect(element));
        return boxes.some(rect => event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom);
    }
    //the tap window is over: the copy takes the button's place, then grows and fills (.undo-holding)
    showGhost() {
        const button = this.button;
        if (!this.press || !button)
            return;
        const overlay = document.createElement('div');
        overlay.className = 'undo-hold-overlay';
        const copy = button.cloneNode(true); //its inline timings come along; no listener does
        copy.removeAttribute('title');
        copy.removeAttribute('aria-label');
        copy.setAttribute('aria-hidden', 'true');
        copy.tabIndex = -1;
        copy.addEventListener('contextmenu', (event) => event.preventDefault());
        overlay.appendChild(copy);
        document.body.appendChild(overlay);
        this.ghost = { overlay: overlay, copy: copy, source: button, scale: this.press.scale, drainTimer: null };
        this.placeGhost();
        button.classList.add('undo-hold-source');
        copy.getBoundingClientRect(); //the transitions start from the button's own look
        copy.classList.add('undo-holding');
        //the copy is fixed: placed again if the page or a scrolling ancestor moves the button meanwhile, once per frame
        const reposition = () => {
            if (this.repositionFrame === null)
                this.repositionFrame = requestAnimationFrame(() => {
                    this.repositionFrame = null;
                    this.placeGhost();
                });
        };
        window.addEventListener('scroll', reposition, { capture: true, passive: true, signal: this.press.listeners.signal });
        window.addEventListener('resize', reposition, { signal: this.press.listeners.signal });
    }
    //the copy exactly over the button, in screen px (divided by the copy's own zoom, 1 unless BGA zooms <body>), and the shift
    //that keeps it, grown from its bottom centre (Game.scss: $undo-hold-origin), UNDO_HOLD_VIEWPORT_MARGIN inside the window:
    //sideways at the left and right edges, down at the top
    placeGhost() {
        const ghost = this.ghost;
        if (!ghost || !ghost.source.isConnected)
            return;
        const rect = Game.getScreenRect(ghost.source);
        const zoom = Game.getEffectiveZoom(ghost.overlay) || 1;
        const margin = Game.UNDO_HOLD_VIEWPORT_MARGIN;
        const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
        const grownWidth = rect.width * ghost.scale;
        const grownLeft = rect.left + (rect.width - grownWidth) / 2;
        const grownRight = grownLeft + grownWidth;
        let shiftX = 0;
        if (grownLeft < margin)
            shiftX = margin - grownLeft;
        else if (grownRight > viewportWidth - margin)
            shiftX = Math.max(margin - grownLeft, viewportWidth - margin - grownRight); //wider than the window: its left edge wins
        const grownTop = rect.bottom - rect.height * ghost.scale;
        const shiftY = Math.max(0, margin - grownTop);
        const style = ghost.overlay.style;
        style.left = `${rect.left / zoom}px`;
        style.top = `${rect.top / zoom}px`;
        style.width = `${rect.width / zoom}px`;
        style.height = `${rect.height / zoom}px`;
        style.setProperty('--pending-button-size', `${rect.width / zoom}px`);
        style.setProperty('--undo-hold-scale-now', ghost.scale.toString());
        style.setProperty('--undo-hold-shift-x', `${shiftX / zoom}px`);
        style.setProperty('--undo-hold-shift-y', `${shiftY / zoom}px`);
    }
    //back onto the button: the copy drains and shrinks (its transitions), then goes and the button shows again
    releaseGhost() {
        const ghost = this.ghost;
        if (!ghost || ghost.drainTimer !== null)
            return;
        ghost.copy.classList.remove('undo-holding', 'undo-hold-pulse');
        ghost.drainTimer = window.setTimeout(() => this.removeGhost(), Game.UNDO_HOLD_DRAIN_DURATION);
    }
    removeGhost() {
        const ghost = this.ghost;
        if (!ghost)
            return;
        if (ghost.drainTimer !== null)
            window.clearTimeout(ghost.drainTimer);
        ghost.overlay.remove();
        ghost.source.classList.remove('undo-hold-source');
        this.ghost = null;
    }
    //the fill has reached the top: undo everything now, without waiting for the release
    completeHold() {
        const button = this.button;
        const onHold = this.onHold;
        if (!this.press || !button || !onHold)
            return;
        this.press.completing = true;
        this.press.listeners.abort(); //full: sliding off no longer cancels, and the release does nothing more
        this.suppressClick = true;
        this.swallowNextClick(this.press.pointerID);
        this.markHintLearned(); //[BGA] the hold has been found: no more "Hold to undo all" hint
        try {
            navigator.vibrate?.(Game.UNDO_HOLD_VIBRATION);
        }
        catch (error) { } //not every browser allows it
        const finish = () => {
            this.clearPress();
            onHold(); //PlaceTowers rebuilds the controls: this button and its copy go with the drafted discs (detach)
            if (button.isConnected) //nothing was undone (the draft could not change): back to normal
                this.releaseGhost();
        };
        const animate = this.game.bga.gameui.bgaAnimationsActive() && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (!animate || !this.ghost) {
            finish();
            return;
        }
        this.ghost.copy.classList.add('undo-hold-pulse');
        this.press.timers.push(window.setTimeout(finish, Game.UNDO_HOLD_PULSE_DURATION));
    }
    //the click that follows a completed hold's release does nothing, wherever it lands (the button is gone by then); given up
    //UNDO_HOLD_CLICK_SWALLOW_WINDOW after the release if no click comes
    swallowNextClick(pointerID) {
        this.clickSwallow?.abort();
        const swallow = new AbortController();
        this.clickSwallow = swallow;
        const end = () => {
            swallow.abort();
            if (this.clickSwallow === swallow)
                this.clickSwallow = null;
        };
        document.addEventListener('click', (event) => {
            event.stopImmediatePropagation();
            event.preventDefault();
            end();
        }, { capture: true, signal: swallow.signal });
        const onRelease = (event) => {
            if (event.pointerId === pointerID)
                window.setTimeout(end, Game.UNDO_HOLD_CLICK_SWALLOW_WINDOW);
        };
        window.addEventListener('pointerup', onRelease, { capture: true, signal: swallow.signal });
        window.addEventListener('pointercancel', onRelease, { capture: true, signal: swallow.signal });
    }
}
UndoHoldHandler.HINT_LEARNED_STORAGE_KEY = 'nexo.undoAllLearned';
UndoHoldHandler.HINT_SHOWN_STORAGE_KEY = 'nexo.undoAllHintShown';

/**
 *------
 * BGA framework: Gregory Isabelli & Emmanuel Colin & BoardGameArena
 * Nexo implementation : © Doruk Kicikoglu <doruk.kicikoglu@gmail.com>
 *
 * This code has been produced on the BGA studio platform for use on http://boardgamearena.com.
 * See http://en.boardgamearena.com/#!doc/Studio for more information.
 * -----
 *
 * BoardHandler.ts
 */
/**
 * The board, with Yaxha's grid logic (reference/yaxha/src/PyramidHandler.ts): towers and legal spots sit in .board-layer at
 * their own board coordinates (--x, --y times --cell-size), in a frame anchored to the first tower (0 0) for the whole game, so
 * a tower's grid position never changes. Only the layer moves: like Yaxha's centerCubesContainer(), its translate centres the
 * bounding box of the towers plus the legal spots in the board (centerContents), sliding over BOARD_RECENTER_DURATION when
 * that box changes, at once on load; a confirmed turn slides to its final box as its discs fly, each disc aimed at where its
 * spot will be once the slide ends (applyPlacements). The legal spots count in the box for everyone but only the player drafting sees them.
 * Nothing else is drawn: no empty spots, no grid outline. The board is (gridSize + 1 + 2 * --board-edge-padding) spots across
 * and down (readBoardSize): the largest box is gridSize + 1 (4 columns of towers with a legal spot on each side; with 5, no spot
 * beyond them is legal), plus Game.scss's $board-edge-padding on each side (smaller on BGA's mobile layout). Its spot size
 * (--cell-size) comes from the window, never from the box.
 */
class BoardHandler {
    static isShowingSavedBoard() { return document.documentElement.classList.contains(BoardHandler.SAVED_BOARD_VIEW_CLASS); }
    constructor(game, towers) {
        this.game = game;
        this.towerMessage = null; //the bubble over a warning tower (showTowerWarning), one at a time
        this.undoAllHint = null; //[BGA] "Hold to undo all" (showUndoAllHint)
        this.undoAllHintFrame = null; //[BGA] that hint, decided, waiting for the frame that builds it
        this.fitFrame = 0; //the one pending fit (requestFit), 0 when none
        //what the spot size was last computed from (fitToViewport): the room for the column, in the board's own px, and its spans in spots
        this.fittedRoom = null;
        //the last time the fit shrank the board for lack of width alone, and the room it had just before: growing straight back into
        //that room soon after, with no window resize between, is the board answering its own shrink (a scrollbar going away), so it doesn't
        this.lastShrink = null;
        this.lastWindowResizeAt = 0;
        //[BGA] BGA's mobile layout held upright: the room for the board (computeMobileCellSize), taken with the page at its top within a
        //settle window (updateRoomSnapshot); a window that passed while the page was scrolled leaves it pending until the page's top
        this.setupAt = performance.now();
        this.roomSnapshot = null;
        this.snapshotPending = false;
        this.snapshotScrollListener = () => { if (window.scrollY <= 1)
            this.requestFit(); };
        this.contentsCenterX = null; //the middle of the towers' and legal spots' bounding box, in spots, once centred
        this.contentsCenterY = null;
        //[BGA] while my draft has towers, the centre is frozen where it was when the first one was drafted (centerContents), until
        //the turn is confirmed and its towers start flying (applyPlacements, which slides to the final centre meanwhile), or the
        //draft is emptied (setDraft)
        this.frozenCenter = null;
        this.boxLegalSpots = []; //the legal spots the box is centred on, shown or not (getBoxLegalSpots)
        this.towers = new Map();
        this.towerElements = new Map();
        this.pendingElements = new Map();
        this.draft = null;
        this.towerJumpEnds = new Map(); //each jumping tower's end (jumpTowers): on its animationend, its safety timeout, or stopTowerJump
        this.scoringHops = []; //[BGA] the towers the scoring highlight's hop started (hopScoringTowers), stopped when it clears
        this.draftClickHandlers = null;
        this.confirmWasFull = false; //every disc of the turn was drafted at the last render: the confirm button pulses once on reaching it
        this.ringWasFilled = null; //the confirm ring's filled segments at the last render, null when no confirm button showed
        this.applyingPlacements = false; //a confirmed turn is playing (applyPlacements): no scoring highlight until it has landed
        this.boardElement = document.getElementById('nexo-board');
        this.columnElement = document.getElementById('nexo-board-column');
        this.undoHoldHandler = new UndoHoldHandler(game);
        this.boardSize = this.readBoardSize();
        this.boardElement.style.setProperty('--board-size', this.boardSize.toString());
        this.boardElement.innerHTML = `
            <div class="board-layer">
                <div class="spots-layer"></div>
                <div class="towers-layer"></div>
                <div class="draft-controls-layer"></div>
                <div class="board-message-layer"></div>
                <div class="board-hint-layer"></div>
            </div>
        `;
        this.layerElement = this.boardElement.querySelector('.board-layer');
        this.spotsLayer = this.boardElement.querySelector('.spots-layer');
        this.towersLayer = this.boardElement.querySelector('.towers-layer');
        this.controlsLayer = this.boardElement.querySelector('.draft-controls-layer');
        this.messageLayer = this.boardElement.querySelector('.board-message-layer');
        this.hintLayer = this.boardElement.querySelector('.board-hint-layer');
        for (const tower of towers)
            this.addBoardTower(tower);
        this.fitToViewport();
        this.renderSpots();
        this.centerContents(false); //on load (F5, a replay's start): no slide
        //BGA's onScreenWidthChange (Game) only follows the width, and the page above the board is still being laid out when
        //setup measures it (a board measured too low stayed too small): fit again on every window resize and whenever the
        //layout around the board changes, one fit per frame (requestFit). Never on anything whose size follows the board's (body,
        //the page's height, the container's height, the column and the avatars' overlay): a fit there would answer its own resize.
        //So: the container's width only (the columns settling), and everything laid out before the column, whose height moves
        //its top (BGA's bars, the status bar, panels above the game area; observeLayoutAboveBoard)
        window.addEventListener('resize', () => {
            this.lastWindowResizeAt = performance.now();
            this.requestFit();
        });
        let observedContainerWidth = -1;
        const widthObserver = new ResizeObserver(entries => {
            const width = entries[entries.length - 1].contentRect.width;
            if (width !== observedContainerWidth) {
                observedContainerWidth = width;
                this.requestFit();
            }
        });
        const container = this.getContainerElement();
        if (container)
            widthObserver.observe(container);
        this.observeStatusBar();
        this.observeLayoutAboveBoard(new ResizeObserver(() => this.requestFit()));
        this.layerElement.addEventListener('click', (event) => this.onBoardClick(event));
    }
    //fits the board on the next frame, once, however many times it is asked for before then (resize, BGA's onScreenWidthChange,
    //the layout observers)
    requestFit() {
        if (this.fitFrame)
            return;
        this.fitFrame = requestAnimationFrame(() => {
            this.fitFrame = 0;
            this.fitToViewport();
        });
    }
    //[BGA] mobile: the status bar's (#page-title) height on screen, as --status-bar-height on the container, whose top padding takes
    //up what the bar is short of its tallest state (Game.scss: $status-bar-mobile-reserved-height), so the board never moves when
    //the bar changes height. A ResizeObserver runs after layout and before paint, so the padding changes in the same frame as the
    //bar, and the fit (requestFit, the next frame) finds the board's top where it was. Written on desktop too, where nothing reads it
    observeStatusBar() {
        const statusBar = document.getElementById('page-title');
        const container = this.getContainerElement();
        if (!statusBar || !container)
            return;
        const update = () => {
            const height = `${Math.round(Game.getScreenRect(statusBar).height * 100) / 100}px`; //screen px, BGA's zoom included
            if (container.style.getPropertyValue('--status-bar-height') !== height)
                container.style.setProperty('--status-bar-height', height);
        };
        update();
        new ResizeObserver(update).observe(statusBar);
    }
    //observes every element laid out before the board: the earlier siblings of the board's column and of each of its ancestors
    //up to body (BGA's top bar, the status bar, anything above the game area), never the board's own siblings (the avatars'
    //overlay, sized from the board). Their size moves the board's top, never the other way round. One added before the board later (or removed from there) is observed and fits again; anything added
    //after it (the flying copies, popins and dialogs at the end of body) is ignored
    observeLayoutAboveBoard(observer) {
        const ancestors = [];
        for (let node = this.columnElement ?? this.boardElement.parentElement; node && node !== document.documentElement; node = node.parentElement)
            ancestors.push(node);
        for (const ancestor of ancestors)
            for (let sibling = ancestor.previousElementSibling; sibling; sibling = sibling.previousElementSibling)
                observer.observe(sibling);
        const statusBar = document.getElementById('page-title');
        if (statusBar)
            observer.observe(statusBar); //already among them in BGA's layout; observing it twice does nothing
        //a node at or before the board in the page's order: it holds the board, or the board comes after it
        const isAboveBoard = (node) => !!node && (node.contains(this.boardElement) || !!(node.compareDocumentPosition(this.boardElement) & Node.DOCUMENT_POSITION_FOLLOWING));
        const childrenObserver = new MutationObserver(mutations => {
            let moved = false;
            for (const mutation of mutations) {
                mutation.addedNodes.forEach(node => {
                    if (node instanceof Element && isAboveBoard(node) && !node.contains(this.boardElement)) {
                        observer.observe(node);
                        moved = true;
                    }
                });
                if (mutation.removedNodes.length > 0 && isAboveBoard(mutation.nextSibling))
                    moved = true;
            }
            if (moved)
                this.requestFit();
        });
        for (const ancestor of ancestors)
            childrenObserver.observe(ancestor, { childList: true });
    }
    /**
     * [BGA] The board as big as the window allows: its grid square plus its top band (the players' avatars and reserves), in a
     * column padded for the avatars' parts outside the board (--board-extra-span-x / -y, in spots, so it all scales with the
     * board), from #nexo-board-container's padding under the status bar down to BOARD_VIEWPORT_MARGIN above the window's bottom
     * when the page is at its top (then the gap under it, $below-board-gap-*, and BGA's settings below), never wider than the game
     * area, nor smaller than MIN_BOARD_CELL_SIZE spots. Sized through --cell-size on #nexo-board, so the towers, spots and the
     * layer's translate scale with it, and --board-cell-size on the column, which sizes the avatars and reserves.
     * Measured on screen, converted with the container's measured zoom (BGA scales the game area down on a phone). The room is
     * measured from what doesn't follow the board's size: the container's width (html's scrollbar-gutter keeps a scrollbar from
     * changing it), and the window's height under the column's top edge (the column's padding follows the board's size, so the
     * board's top would). The spot size is only computed again when that room changed by FIT_ROOM_THRESHOLD or more
     * since the last time (or the board no longer fits across), so a few px of jitter can never make it flip between two sizes;
     * and right after a shrink, it never grows straight back into the room it shrank from unless the window was resized (a
     * board whose own size made a scrollbar come and go would otherwise flip between two sizes forever).
     * [BGA] BGA's mobile layout (body.mobile_version) takes its spot size from computeMobileCellSize instead: held upright, the
     * column's top is only measured while the page settles, so a panel shown above the board later moves it down rather than
     * shrinking it; everything else here is shared
     */
    fitToViewport() {
        const container = this.getContainerElement();
        if (!container)
            return;
        //BGA switches to and from its mobile layout as the window changes, and the edge padding with it: centre again at once
        const boardSize = this.readBoardSize();
        const boardSizeChanged = boardSize !== this.boardSize;
        if (boardSizeChanged) {
            this.boardSize = boardSize;
            this.boardElement.style.setProperty('--board-size', boardSize.toString());
        }
        const containerRect = Game.getScreenRect(container); //WebKit's zoom bug: a raw rect made the zoom 1 there if it divides sizes
        const containerWidth = parseFloat(getComputedStyle(container).width); //unrounded, unlike offsetWidth
        if (!(containerWidth > 0))
            return;
        const zoom = containerRect.width / containerWidth;
        //the column is boardSize + extra.x spots across (the avatars outside the board's sides) and boardSize + extra.y down (the
        //avatars above it and the board's top band)
        const extra = this.readColumnExtraSpans();
        //the board's own border, both sides, from its computed style: unrounded and independent of the board's width. Never
        //offsetWidth - clientWidth: both are rounded to whole px, so on a fractional board (BGA's mobile zoom) it came out 1 or 2
        //depending on the spot size, which flipped the fit between two sizes on every refit (bug #260281)
        const boardStyle = getComputedStyle(this.boardElement);
        const borders = parseFloat(boardStyle.borderLeftWidth) + parseFloat(boardStyle.borderRightWidth);
        const maxWidth = containerWidth - borders;
        const currentCellSize = parseFloat(this.boardElement.style.getPropertyValue('--cell-size'));
        let cellSize;
        if (document.body.classList.contains('mobile_version')) {
            //[BGA] mobile: its room never follows the board's own size (computeMobileCellSize: the room snapshot, the window), so
            //nothing the board does moves it and the desktop's jitter guards have nothing to guard; dropped, so a switch back to
            //desktop computes afresh
            cellSize = this.computeMobileCellSize(maxWidth, extra, zoom, borders);
            this.fittedRoom = null;
            this.lastShrink = null;
        }
        else {
            this.roomSnapshot = null; //BGA's mobile layout measures afresh when it comes back (a real resize opens a settle window)
            this.setSnapshotPending(false);
            const columnTop = Game.getScreenRect(this.columnElement ?? this.boardElement).top + window.scrollY; //on the page, in screen px
            const maxHeight = (window.innerHeight - columnTop - Game.BOARD_VIEWPORT_MARGIN) / zoom - borders;
            const fitted = this.fittedRoom;
            const roomUnchanged = !!fitted && fitted.boardSize === this.boardSize && fitted.extraX === extra.x && fitted.extraY === extra.y && currentCellSize > 0
                && Math.abs(maxWidth - fitted.width) < Game.FIT_ROOM_THRESHOLD && Math.abs(maxHeight - fitted.height) < Game.FIT_ROOM_THRESHOLD
                && (currentCellSize * (this.boardSize + extra.x) <= maxWidth + 0.5 || currentCellSize <= Game.MIN_BOARD_CELL_SIZE); //a board too wide for the container always shrinks
            cellSize = roomUnchanged ? currentCellSize : Math.max(Game.MIN_BOARD_CELL_SIZE, Math.floor(Math.min(maxHeight / (this.boardSize + extra.y), maxWidth / (this.boardSize + extra.x))));
            if (!roomUnchanged) {
                const now = performance.now();
                const shrink = this.lastShrink;
                const growsBack = cellSize > currentCellSize && !!shrink && now - shrink.at < Game.FIT_GROW_BACK_WINDOW && this.lastWindowResizeAt < shrink.at
                    && shrink.roomBefore.boardSize === this.boardSize && shrink.roomBefore.extraX === extra.x && shrink.roomBefore.extraY === extra.y
                    && Math.abs(maxWidth - shrink.roomBefore.width) < Game.FIT_ROOM_THRESHOLD && Math.abs(maxHeight - shrink.roomBefore.height) < Game.FIT_ROOM_THRESHOLD;
                if (growsBack)
                    cellSize = currentCellSize; //stays at the smaller size, which fits both rooms
                else if (cellSize < currentCellSize && fitted && Math.abs(maxHeight - fitted.height) < Game.FIT_ROOM_THRESHOLD)
                    this.lastShrink = { at: now, roomBefore: fitted }; //only a shrink the width alone caused (a scrollbar): never the status bar's height flickering
                this.fittedRoom = { width: maxWidth, height: maxHeight, boardSize: this.boardSize, extraX: extra.x, extraY: extra.y };
            }
        }
        if (this.boardElement.style.getPropertyValue('--cell-size') !== cellSize + 'px')
            this.boardElement.style.setProperty('--cell-size', cellSize + 'px');
        //the avatars' and reserves' sizes, and the column's padding, are shares of the board's spot (Game.scss: #nexo-board-column)
        if (this.columnElement && this.columnElement.style.getPropertyValue('--board-cell-size') !== cellSize + 'px')
            this.columnElement.style.setProperty('--board-cell-size', cellSize + 'px');
        //the draft's controls keep a minimum size on screen (Game.scss: $pending-undo-min-size), whatever BGA's scaling
        const boardZoom = zoom.toFixed(4);
        if (zoom > 0 && this.boardElement.style.getPropertyValue('--board-zoom') !== boardZoom)
            this.boardElement.style.setProperty('--board-zoom', boardZoom);
        //the gap under the board (Game.scss: #nexo-board-container) keeps BGA's content after the game area under the window's
        //bottom with the page at its top: the board's bottom on the page, screen px, measured at its new size
        const boardPageBottom = Math.ceil(Game.getScreenRect(this.boardElement).bottom + window.scrollY) + 'px';
        if (container.style.getPropertyValue('--board-page-bottom') !== boardPageBottom)
            container.style.setProperty('--board-page-bottom', boardPageBottom);
        this.measureForBackgroundDisc(cellSize * zoom);
        if (boardSizeChanged && this.contentsCenterX !== null) {
            this.contentsCenterX = null; //applies again, without a slide
            this.contentsCenterY = null;
            this.centerContents(false);
        }
    }
    /**
     * [BGA] The board's spot size in BGA's mobile layout. Portrait (the window no wider than tall): the container's width, limited
     * by the height so the whole column shows under what is above it with the page at its top (the room snapshot,
     * updateRoomSnapshot), but never under MOBILE_HEIGHT_FIT_MIN_SHARE of the width fit: past that the page scrolls. What is above
     * the board is only measured while the page settles (BOARD_FIT_SETTLE_WINDOW after setup, BOARD_FIT_RESIZE_SETTLE_WINDOW after a
     * real resize), so anything shown above it later (BGA's "ran out of time" panel, the red tables button wrapping the status
     * bar) moves the board without resizing it. Any value that can't be trusted (getMobileZoom, the snapshot's guards) gives the
     * width fit alone. Landscape: the window's height minus only the fixed part above the board (BGA's top bar, the status bar's
     * reserved height and the gap under it, Game.scss's --status-bar-reserved-height and --above-board-gap on the container,
     * screen px) and BOARD_VIEWPORT_MARGIN, never wider than the container; the height is the window's stable one
     * (BackgroundHandler.getStableViewportHeight), so an address bar showing or hiding never resizes the board. maxWidth and
     * borders in the board's own px (borders from the board's computed style, never its rounded offsetWidth / clientWidth, which
     * follow its size: bug #260281), rectZoom the container's measured zoom (only a fallback: WebKit's zoom bug, Game.getScreenRect);
     * extra the column's spans (readColumnExtraSpans). None of it follows the board's size, so it needs no jitter guard
     */
    computeMobileCellSize(maxWidth, extra, rectZoom, borders) {
        const widthFit = maxWidth / (this.boardSize + extra.x);
        const zoom = this.getMobileZoom();
        if (window.innerWidth <= window.innerHeight) {
            const heightFit = this.getPortraitHeightFit(zoom, extra, borders);
            if (heightFit === null)
                return Math.max(Game.MIN_BOARD_CELL_SIZE, Math.floor(widthFit)); //the width alone, as before the height limit
            const floor = Math.max(Game.MIN_BOARD_CELL_SIZE, Game.MOBILE_HEIGHT_FIT_MIN_SHARE * widthFit);
            return Math.max(Game.MIN_BOARD_CELL_SIZE, Math.floor(Math.min(widthFit, Math.max(heightFit, floor))));
        }
        const container = this.getContainerElement();
        const containerStyle = container ? getComputedStyle(container) : null;
        const read = (name) => { const value = parseFloat(containerStyle?.getPropertyValue(name) ?? ''); return value >= 0 ? value : 0; };
        const topBar = document.getElementById('topbar');
        const topBarHeight = topBar ? Game.getScreenRect(topBar).height : 0; //screen px, outside BGA's zoom
        const viewportHeight = this.game.backgroundHandler?.getStableViewportHeight() || window.innerHeight;
        const fixedAbove = topBarHeight + read('--status-bar-reserved-height') + read('--above-board-gap');
        const maxHeight = (viewportHeight - fixedAbove - Game.BOARD_VIEWPORT_MARGIN) / (zoom ?? rectZoom) - borders;
        return Math.max(Game.MIN_BOARD_CELL_SIZE, Math.floor(Math.min(maxHeight / (this.boardSize + extra.y), widthFit)));
    }
    //[BGA] BGA's zoom on the game area as computed zoom up the chain (Game.getEffectiveZoom), never a ratio of two rects, which
    //WebKit's zoom bug can skew; null when it can't be trusted: not finite, outside Game.ZOOM_MIN to ZOOM_MAX, or more than
    //ZOOM_CROSS_CHECK_TOLERANCE from BGA's own --bga-game-zoom when that is set
    getMobileZoom() {
        const container = this.getContainerElement();
        if (!container)
            return null;
        const zoom = Game.getEffectiveZoom(container);
        if (!Number.isFinite(zoom) || zoom < Game.ZOOM_MIN || zoom > Game.ZOOM_MAX)
            return null;
        const bgaZoom = parseFloat(getComputedStyle(container).getPropertyValue('--bga-game-zoom'));
        if (bgaZoom > 0 && Math.abs(zoom - bgaZoom) > Game.ZOOM_CROSS_CHECK_TOLERANCE * bgaZoom)
            return null;
        return zoom;
    }
    //[BGA] portrait: the spot size that fits the column in the room snapshot's height (the window's height under the column's
    //top on the page, minus BOARD_VIEWPORT_MARGIN), in the board's own px; null (the width alone) without a trusted zoom, without
    //a snapshot taken at this width, or when the result isn't a positive number
    getPortraitHeightFit(zoom, extra, borders) {
        this.updateRoomSnapshot();
        const snapshot = this.roomSnapshot;
        if (zoom === null || !snapshot || snapshot.width !== document.documentElement.clientWidth)
            return null;
        const available = snapshot.roomHeight - snapshot.columnTop - Game.BOARD_VIEWPORT_MARGIN;
        const heightFit = (available / zoom - borders) / (this.boardSize + extra.y);
        return (Number.isFinite(heightFit) && heightFit > 0) ? heightFit : null;
    }
    //[BGA] takes the room snapshot again within a settle window (BOARD_FIT_SETTLE_WINDOW after setup, BOARD_FIT_RESIZE_SETTLE_WINDOW
    //after a real resize), only with the page at its top: scrolled, BGA's header may be hidden and its status bar pinned, so it
    //waits for the page's top (snapshotPending, a scroll listener that asks for a fit there). Outside the windows it keeps the
    //last one, so nothing shown above the board later resizes it. A new one within FIT_ROOM_THRESHOLD of the last one's room
    //keeps the last one, so a pixel of jitter never resizes the board
    updateRoomSnapshot() {
        const now = performance.now();
        const lastRealResizeAt = this.game.backgroundHandler?.getLastRealResizeAt() ?? -Infinity;
        const inSettleWindow = now - this.setupAt < Game.BOARD_FIT_SETTLE_WINDOW || now - lastRealResizeAt < Game.BOARD_FIT_RESIZE_SETTLE_WINDOW;
        if (!inSettleWindow && !this.snapshotPending)
            return;
        if (window.scrollY > 1) {
            this.setSnapshotPending(true);
            return;
        }
        this.setSnapshotPending(false);
        const snapshot = this.takeRoomSnapshot();
        const last = this.roomSnapshot;
        if (snapshot && last && last.width === snapshot.width
            && Math.abs((snapshot.roomHeight - snapshot.columnTop) - (last.roomHeight - last.columnTop)) < Game.FIT_ROOM_THRESHOLD)
            return;
        this.roomSnapshot = snapshot;
    }
    //[BGA] the room for the board now, with the page at its top: the column's top on the page (Game.getScreenRect plus scrollY, so
    //everything above it in the flow counts: BGA's header, player panels, the status bar, the container's padding) and the
    //window's height with Safari's toolbars showing (the smaller of innerHeight and the layout viewport's; the layout viewport's
    //alone while pinch-zoomed in, where innerHeight is the zoomed view's). Null when a value isn't a number or is out of range
    takeRoomSnapshot() {
        const column = this.columnElement ?? this.boardElement;
        const layoutHeight = document.documentElement.clientHeight;
        const pinchZoomed = (window.visualViewport?.scale ?? 1) > 1.01;
        const roomHeight = pinchZoomed ? layoutHeight : Math.min(window.innerHeight, layoutHeight);
        const columnTop = Game.getScreenRect(column).top + window.scrollY;
        if (!Number.isFinite(roomHeight) || roomHeight <= 0 || !Number.isFinite(columnTop) || columnTop < 0 || columnTop >= roomHeight)
            return null;
        return { width: document.documentElement.clientWidth, columnTop: columnTop, roomHeight: roomHeight };
    }
    //[BGA] while a snapshot waits for the page's top, a passive scroll listener asks for a fit when it gets there
    setSnapshotPending(pending) {
        if (pending === this.snapshotPending)
            return;
        this.snapshotPending = pending;
        if (pending)
            window.addEventListener('scroll', this.snapshotScrollListener, { passive: true });
        else
            window.removeEventListener('scroll', this.snapshotScrollListener);
    }
    //#nexo-board-container: the game area's column the board is centred in, whose width alone (never its height) sizes the board
    getContainerElement() {
        return document.getElementById('nexo-board-container') ?? this.boardElement.parentElement;
    }
    //[BGA] what the column adds to the board's span, in spots (Game.scss: #nexo-board-column): across, the avatars outside the board's
    //sides; down, the avatars above it and the board's top band. 0 when unset
    readColumnExtraSpans() {
        if (!this.columnElement)
            return { x: 0, y: 0 };
        const style = getComputedStyle(this.columnElement);
        const read = (name) => { const value = parseFloat(style.getPropertyValue(name)); return value >= 0 ? value : 0; };
        return { x: read('--board-extra-span-x'), y: read('--board-extra-span-y') };
    }
    //the board's span in spots: the largest box (gridSize + 1) plus Game.scss's --board-edge-padding on each side
    readBoardSize() {
        const padding = parseFloat(getComputedStyle(this.boardElement).getPropertyValue('--board-edge-padding'));
        return this.game.getRules().gridSize + 1 + 2 * (padding >= 0 ? padding : 0.5);
    }
    /**
     * The page background's red disc ($bg-red-disc-* in Game.scss) is outside the board and can't read its --cell-size: hand
     * it, on body, the board's spot size on screen and where the board and the player boards are, from the window's right edge
     * (the player boards only when beside the board) and its bottom edge (page at its top; the window's stable height, which a
     * mobile browser's address bar showing or hiding doesn't change, BackgroundHandler.getStableViewportHeight). Game.scss
     * decides the disc's size and place from these (and its rise from BackgroundHandler's --floating-buttons-height). Set only
     * when they change
     */
    measureForBackgroundDisc(cellScreenSize) {
        const viewport = document.documentElement;
        const boardRect = Game.getScreenRect(this.boardElement);
        const panelsElement = document.getElementById('player_boards');
        const panelsRect = panelsElement ? Game.getScreenRect(panelsElement) : undefined;
        const panelsBeside = !!panelsRect && panelsRect.width > 0 && panelsRect.left >= boardRect.right;
        const viewportHeight = this.game.backgroundHandler?.getStableViewportHeight() || viewport.clientHeight;
        const values = {
            '--board-cell-screen-size': cellScreenSize,
            '--board-right-gap': viewport.clientWidth - boardRect.right,
            '--panels-right-gap': panelsBeside ? viewport.clientWidth - panelsRect.left : 0,
            '--panels-bottom-gap': panelsBeside ? viewportHeight - (panelsRect.bottom + window.scrollY) : 0,
            '--board-bottom-gap': viewportHeight - (boardRect.bottom + window.scrollY),
        };
        for (const [name, value] of Object.entries(values)) {
            const px = Math.round(value) + 'px';
            if (document.body.style.getPropertyValue(name) !== px)
                document.body.style.setProperty(name, px);
        }
    }
    //a tower of height discs in discColor: one .tower-disc per disc, bottom one first, and its height as a number on top. Also
    //used for log rows, each sized by its own --cell-size. Its discs' looks come from their slots on spot (getDiscLook), so the
    //same tower on the same spot always looks the same: on the board, drafted, flying, in the log, after a reload. The height
    //number follows the top disc's offset
    static createTowerDiv(discColor, height, spot, extraClass = '') {
        const tower = document.createElement('div');
        tower.className = 'nexo-tower' + (extraClass ? ' ' + extraClass : '');
        tower.setAttribute('data-disc-color', discColor);
        tower.setAttribute('data-height', height.toString());
        tower.style.setProperty('--tower-height', height.toString());
        let discsHTML = '';
        let topLook = null;
        for (let discIndex = 0; discIndex < height; discIndex++) {
            topLook = BoardHandler.getDiscLook(discColor, { kind: 'board', x: spot.x, y: spot.y, level: discIndex });
            discsHTML += `<div class="tower-disc" style="--disc-index: ${discIndex}; ${BoardHandler.getDiscLookStyle(topLook)}"></div>`;
        }
        const numberStyle = topLook ? ` style="--jitter-x: ${topLook.jitterX}; --jitter-y: ${topLook.jitterY}"` : '';
        tower.innerHTML = discsHTML + `<div class="tower-height-number"${numberStyle}>${height}</div>`;
        return tower;
    }
    /**
     * [BGA] A disc's look (its wooden sprite and its hand-piled jitter: offsets and the grain's rotation), from a hash of its color
     * and its slot alone, never Math.random(): discs have no ids, so the same slot always gives the same disc, after a reload, in a
     * replay, in the log's tower icons and while the drafted towers are rebuilt on every click. Set once, inline, when the disc's
     * element is made (getDiscLookStyle); nothing ever writes it again. Each disc's offsets are its own, not added to the ones
     * below, so a stack never leans, and a disc added on top never changes the ones under it. A disc flying between a reserve stack and the board is a copy of the tower it lands in, so it
     * lands with its own look (Game.animateTowerSlide); it shows its new look from the moment it leaves the stack, at the
     * stack's size
     */
    static getDiscLook(discColor, slot) {
        const hash = (salt) => BoardHandler.hashDiscSlot(discColor === 'red' ? 0 : 1, BoardHandler.DISC_SLOT_KINDS.indexOf(slot.kind), slot.x, slot.y, slot.level, salt);
        const round = (value) => Math.round(value * 1000) / 1000;
        return {
            col: Math.floor(hash(1) * BoardHandler.WOODEN_SPRITE_COLUMNS),
            row: BoardHandler.WOODEN_SPRITE_FIRST_ROW[discColor] + Math.floor(hash(2) * BoardHandler.WOODEN_SPRITE_ROWS_PER_COLOR),
            jitterX: round(hash(3) * 2 - 1),
            jitterY: round(hash(4) * 2 - 1),
            rotation: Math.floor(hash(5) * 360),
        };
    }
    //the inline style a disc's look takes (Game.scss reads them), for HTML strings and new elements
    static getDiscLookStyle(look) {
        return `--col: ${look.col}; --row: ${look.row}; --jitter-x: ${look.jitterX}; --jitter-y: ${look.jitterY}; --jitter-rot: ${look.rotation}deg`;
    }
    //a number in [0, 1) from whole numbers (negative ones too), the same for the same numbers on every browser: 32-bit
    //multiply-xorshift mixing (Math.imul), one round per value
    static hashDiscSlot(...values) {
        let hash = 0x9e3779b9;
        for (const value of values) {
            hash = Math.imul(hash ^ (value | 0), 0x85ebca6b);
            hash ^= hash >>> 13;
            hash = Math.imul(hash, 0xc2b2ae35);
            hash ^= hash >>> 16;
        }
        return (hash >>> 0) / 4294967296;
    }
    //the spot element now on the page at spot (renderSpots redraws them on every draft change), null if not shown
    getSpotElement(spot) {
        return this.spotsLayer.querySelector(`.board-spot[data-x="${spot.x}"][data-y="${spot.y}"]`);
    }
    //the confirm button under the active drafted tower, null when none shows (renderPendingControls rebuilds it on every draft change)
    getConfirmButton() { return this.controlsLayer.querySelector('.pending-confirm-button'); }
    getTowers() { return Array.from(this.towers.values()); }
    getTowerMap() { return new Map(this.towers); }
    addBoardTower(tower) {
        const key = BoardRules.key(tower.x, tower.y);
        const towerElement = BoardHandler.createTowerDiv(this.game.getDiscColor(tower.player_id), tower.height, tower, 'board-tower');
        BoardHandler.placeOnBoard(towerElement, tower);
        this.towersLayer.appendChild(towerElement);
        this.towers.set(key, { x: tower.x, y: tower.y, player_id: tower.player_id, height: tower.height });
        this.towerElements.set(key, towerElement);
        return towerElement;
    }
    static placeOnBoard(element, spot) {
        element.style.setProperty('--x', spot.x.toString());
        element.style.setProperty('--y', spot.y.toString());
        element.setAttribute('data-x', spot.x.toString());
        element.setAttribute('data-y', spot.y.toString());
    }
    /**
     * Yaxha's centerCubesContainer(): the layer's translate puts the middle of the bounding box of the towers, the draft's new
     * towers and the legal spots (shown or not, getBoxLegalSpots) in the middle of the board. Computed from board coordinates rather than measured on the
     * page (Yaxha measures its cubes), so every viewer, a reload and a replay get the very same layout. Slides when animate
     * (BOARD_RECENTER_DURATION) and animations are on, else applies at once (on load). Resolves once it has slid.
     * [BGA] While my draft has towers (frozenCenter), the contents keep the centre they had when it began, even off-centre: they
     * only move when the draft would leave the board (a line of new towers from the edge of the box, whose own new legal spots
     * may be built on this turn), by the least that keeps the whole box on it; the box is never wider than the board.
     * contents: the spots to centre on instead of the board's own (towers, draft, boxLegalSpots); a confirmed turn passes its
     * final board's (applyPlacements, getLandingContents) before its towers are on it
     */
    async centerContents(animate, contents = null) {
        if (!contents) {
            contents = new Map(this.towers);
            for (const pendingTower of this.draft?.pending ?? [])
                contents.set(BoardRules.key(pendingTower.x, pendingTower.y), pendingTower);
            for (const spot of this.boxLegalSpots)
                contents.set(BoardRules.key(spot.x, spot.y), spot);
        }
        const bounds = BoardRules.getBounds(contents);
        let centerX = bounds ? (bounds.minX + bounds.maxX + 1) / 2 : 0.5; //spot x covers x to x + 1
        let centerY = bounds ? (bounds.minY + bounds.maxY + 1) / 2 : 0.5;
        if (this.frozenCenter) {
            const halfBoard = this.boardSize / 2;
            if (bounds) {
                this.frozenCenter.x = Math.min(Math.max(this.frozenCenter.x, bounds.maxX + 1 - halfBoard), bounds.minX + halfBoard);
                this.frozenCenter.y = Math.min(Math.max(this.frozenCenter.y, bounds.maxY + 1 - halfBoard), bounds.minY + halfBoard);
            }
            centerX = this.frozenCenter.x;
            centerY = this.frozenCenter.y;
        }
        if (centerX === this.contentsCenterX && centerY === this.contentsCenterY)
            return;
        const slide = animate && this.contentsCenterX !== null && this.game.bga.gameui.bgaAnimationsActive();
        this.contentsCenterX = centerX;
        this.contentsCenterY = centerY;
        //a slide set while another runs carries on from where the layer is, so the layer never jumps
        this.layerElement.style.transition = slide ? `translate ${Game.BOARD_RECENTER_DURATION}ms ${Game.BOARD_RECENTER_EASING}` : 'none';
        this.layerElement.style.translate = `calc(${this.boardSize / 2 - centerX} * var(--cell-size)) calc(${this.boardSize / 2 - centerY} * var(--cell-size))`;
        //the same offsets, in spots, for what must stay inside the board (Game.scss: .pending-actions)
        this.layerElement.style.setProperty('--layer-offset-x', (this.boardSize / 2 - centerX).toString());
        this.layerElement.style.setProperty('--layer-offset-y', (this.boardSize / 2 - centerY).toString());
        if (slide)
            await this.game.bga.gameui.wait(Game.BOARD_RECENTER_DURATION);
    }
    //after a turn (notif_towersPlaced, once the towers have landed): the centre is free again, the spots for the new board,
    //then the layer slides to centre the new bounding box. A safety net: applyPlacements already slid to that centre while the
    //discs flew (with animations off, this is where the layout applies), so normally nothing moves here
    async recenter() {
        this.frozenCenter = null;
        this.renderSpots();
        await this.centerContents(true);
    }
    //a confirmed turn's final board, before its towers are on it (applyPlacements): the towers with every placement applied
    //(a new tower, or a replacement taking the enemy tower's spot) plus that board's legal spots, as getBoxLegalSpots gives
    //them with no draft (none once the game is over), so the centre is the one recenter finds once the towers have landed
    getLandingContents(playerID, placements) {
        const finalTowers = new Map(this.towers);
        for (const placement of placements)
            finalTowers.set(BoardRules.key(placement.x, placement.y), { x: placement.x, y: placement.y, player_id: playerID, height: placement.height });
        const contents = new Map(finalTowers);
        if (!this.game.isGameOver()) {
            for (const spot of this.game.boardRules.getLegalNewSpots(finalTowers))
                contents.set(BoardRules.key(spot.x, spot.y), spot);
        }
        return contents;
    }
    //where an element in the layer will be on screen once the layer's slide (centerContents) ends: its rect now, moved by what
    //the slide has left to go, the layer's target translate (--layer-offset-x / -y spots) minus its live one (mid-transition,
    //getComputedStyle gives the current value), converted to screen px with the board's zoom (BGA's mobile scaling). The
    //same rect when nothing slides. Read live, so it also holds if the page scrolls between two spots' flights
    getRectAfterLayerSlide(element) {
        const rect = Game.getScreenRect(element);
        const cellSize = parseFloat(this.boardElement.style.getPropertyValue('--cell-size'));
        const zoom = parseFloat(this.boardElement.style.getPropertyValue('--board-zoom')) || 1;
        const targetX = parseFloat(this.layerElement.style.getPropertyValue('--layer-offset-x')) * cellSize;
        const targetY = parseFloat(this.layerElement.style.getPropertyValue('--layer-offset-y')) * cellSize;
        const live = getComputedStyle(this.layerElement).translate; //"none", "Xpx" or "Xpx Ypx"
        const [liveX = 0, liveY = 0] = (live && live !== 'none') ? live.split(' ').map(value => parseFloat(value)) : [];
        const dx = (targetX - liveX) * zoom, dy = (targetY - liveY) * zoom;
        if (!isFinite(dx) || !isFinite(dy))
            return rect;
        return new DOMRect(rect.left + dx, rect.top + dy, rect.width, rect.height);
    }
    //the legal spots the box is centred on (centerContents), for every viewer: the draft's while I draft, otherwise the empty
    //spots where the active player could put a new tower, from the towers on the board alone (so the same for every viewer and
    //the same as the draft's when a turn starts: the board doesn't slide when the turn passes), none once the game is over.
    //Only the drafting player sees them (renderSpots)
    getBoxLegalSpots() {
        if (this.draft)
            return this.draft.legalNewSpots;
        if (this.game.isGameOver())
            return [];
        return this.game.boardRules.getLegalNewSpots(this.towers);
    }
    //the spots only the player drafting their turn sees (nobody else, spectators and replays included, so nothing looks
    //clickable to them): the legal spots (an ellipse ring where the tower's bottom disc would go, in their own disc color),
    //the replaceable enemy towers and the gold ring under the drafted tower clicked last. Empty spots and the grid's outline are never drawn
    renderSpots() {
        this.spotsLayer.innerHTML = '';
        //every ring's dashes march on one clock (Game.scss: spot-ring-march): rebuilt spots carry on instead of starting over
        this.spotsLayer.style.setProperty('--spot-ring-march-delay', `-${Math.round(performance.now())}ms`);
        this.boxLegalSpots = this.getBoxLegalSpots();
        if (this.draft && !this.game.isReplay()) {
            const legalKeys = new Set(this.draft.legalNewSpots.map(spot => BoardRules.key(spot.x, spot.y)));
            const replaceableKeys = new Set(this.draft.replaceableTowers.map(tower => BoardRules.key(tower.x, tower.y)));
            const selectedSpot = this.draft.selectedSpot;
            const selectedKey = selectedSpot ? BoardRules.key(selectedSpot.x, selectedSpot.y) : null;
            const shownSpots = new Map();
            for (const spot of [...this.draft.legalNewSpots, ...this.draft.replaceableTowers, ...(selectedSpot ? [selectedSpot] : [])])
                shownSpots.set(BoardRules.key(spot.x, spot.y), { x: spot.x, y: spot.y });
            shownSpots.forEach((shownSpot, key) => {
                const spot = document.createElement('div');
                spot.className = 'board-spot';
                BoardHandler.placeOnBoard(spot, shownSpot);
                if (legalKeys.has(key))
                    spot.classList.add('legal-spot', 'clickable-spot');
                if (replaceableKeys.has(key))
                    spot.classList.add('replaceable-spot', 'clickable-spot');
                if (key === selectedKey)
                    spot.classList.add('selected-spot');
                if (legalKeys.has(key) || replaceableKeys.has(key))
                    spot.innerHTML = BoardHandler.SPOT_RING_SVG; //the dashed outline (the fill is the spot's ::before)
                this.spotsLayer.appendChild(spot);
            });
        }
        if (this.draft)
            this.boardElement.setAttribute('data-legal-spot-color', this.draft.discColor); //the drafting player's own disc color
        else
            this.boardElement.removeAttribute('data-legal-spot-color');
    }
    //the turn being drafted (PlaceTowers), or null once it is over: its towers shown semi-transparent on their spots (a replaced
    //enemy tower fades under its replacement) with their count badges and undo buttons, legal spots and replaceable towers highlighted
    setDraft(draft) {
        this.draft = draft;
        //[BGA] the first drafted tower freezes the centre where it is (centerContents has not seen it yet); an empty draft frees
        //it, which moves nothing: the box is the same as when the turn began, unless the draft had to shift it at the board's edge
        if ((draft?.pending.length ?? 0) === 0)
            this.frozenCenter = null;
        else if (!this.frozenCenter && this.contentsCenterX !== null)
            this.frozenCenter = { x: this.contentsCenterX, y: this.contentsCenterY };
        this.renderPending();
        this.renderPendingControls();
        this.updateTowerDraftClasses();
        this.renderSpots();
        this.centerContents(true); //frozen while drafting (frozenCenter): moves only to keep the draft on the board
    }
    setDraftClickHandlers(handlers) {
        this.draftClickHandlers = handlers;
    }
    renderPending() {
        this.pendingElements.forEach(element => element.remove());
        this.pendingElements.clear();
        //rebuilt on every draft change: each disc's look comes from its slot (getDiscLook), so a click that adds a disc changes
        //none under it, and the tower that replaces the drafted one after Confirm looks exactly the same
        for (const pendingTower of this.draft?.pending ?? []) {
            const key = BoardRules.key(pendingTower.x, pendingTower.y);
            const pendingElement = BoardHandler.createTowerDiv(this.draft.discColor, pendingTower.height, pendingTower, 'board-tower pending-tower');
            BoardHandler.placeOnBoard(pendingElement, pendingTower);
            this.towersLayer.appendChild(pendingElement);
            this.pendingElements.set(key, pendingElement);
        }
    }
    //on each drafted tower, in a layer over every tower: a badge with its height (the discs it adds) on its top right corner.
    //Under the active tower only, round buttons side by side: undo (takes it back; held, the whole draft) and confirm (sends the whole turn).
    //Game.scss keeps them inside the board (nudged sideways, or above the tower on the bottom row). Their clicks never reach
    //the tower or spot underneath. While the turn is on its way to the server, both are disabled. The confirm button wears a
    //ring of one segment per disc the turn may use, filled for each drafted disc (createConfirmRing): light green while discs
    //are left (still a live button: a turn may stop early), solid green once every disc is drafted, with one pulse when it
    //gets there (not on a render that was already full, nor with animations off or reduced motion)
    renderPendingControls() {
        this.undoHoldHandler.detach(); //a press on the old undo button ends with nothing undone
        //[BGA] a hint already showing: its undo button is about to go (or move), so it goes too, unless it appeared less than
        //UNDO_ALL_HINT_DISMISS_GRACE ago: then it follows the new undo button (a quick follow-up tap doesn't take it away before it
        //is seen). One still waiting for its frame (showUndoAllHint) takes the new button anyway
        const keepHint = !!this.undoAllHint && performance.now() - this.undoAllHint.shownAt < Game.UNDO_ALL_HINT_DISMISS_GRACE;
        if (!keepHint)
            this.hideUndoAllHint();
        this.buildPendingControls();
        if (keepHint)
            this.followUndoAllHint();
    }
    buildPendingControls() {
        this.controlsLayer.innerHTML = '';
        const draft = this.draft;
        const full = !!draft && draft.discsThisTurn > 0 && draft.discsUsed >= draft.discsThisTurn;
        const animate = this.game.bga.gameui.bgaAnimationsActive() && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const pulse = full && !this.confirmWasFull && animate;
        this.confirmWasFull = full;
        const ringWasFilled = this.ringWasFilled;
        this.ringWasFilled = null; //set again below if the confirm button shows
        if (!draft)
            return;
        const activeKey = draft.selectedSpot ? BoardRules.key(draft.selectedSpot.x, draft.selectedSpot.y) : null;
        for (const pendingTower of draft.pending) {
            const spot = { x: pendingTower.x, y: pendingTower.y };
            const controls = document.createElement('div');
            controls.className = 'pending-controls';
            BoardHandler.placeOnBoard(controls, spot);
            const badge = document.createElement('div');
            badge.className = 'pending-count-badge';
            badge.textContent = pendingTower.height.toString();
            controls.appendChild(badge);
            if (BoardRules.key(spot.x, spot.y) === activeKey) {
                const actions = document.createElement('div');
                actions.className = 'pending-actions';
                actions.style.setProperty('--pending-actions-count', '2');
                const confirmButton = this.createPendingButton('pending-confirm-button', _('Confirm'), BoardHandler.CONFIRM_ICON_SVG, draft.confirming, () => this.draftClickHandlers?.confirmClicked());
                confirmButton.setAttribute('data-full', full.toString());
                const ringFilled = Math.min(draft.discsUsed, draft.discsThisTurn);
                this.createConfirmRing(confirmButton, draft.discsThisTurn, ringFilled, animate ? ringWasFilled : ringFilled);
                this.ringWasFilled = ringFilled;
                if (pulse) {
                    confirmButton.classList.add('confirm-full-pulse');
                    confirmButton.addEventListener('animationend', (event) => {
                        if (event.target === confirmButton)
                            confirmButton.classList.remove('confirm-full-pulse');
                    });
                }
                //[BGA] a tap takes this tower back; held (UndoHoldHandler), the whole draft. The click ending a hold is never a tap
                const undoButton = this.createPendingButton('pending-undo-button', _('Tap: undo this tower. Hold: undo all'), BoardHandler.UNDO_ICON_SVG, draft.confirming, () => {
                    if (this.undoHoldHandler.isTap())
                        this.draftClickHandlers?.undoClicked(spot);
                });
                this.undoHoldHandler.attach(undoButton, () => this.draftClickHandlers?.undoAllClicked());
                actions.append(undoButton, confirmButton);
                controls.appendChild(actions);
            }
            this.controlsLayer.appendChild(controls);
        }
    }
    /**
     * The confirm button's ring: one .confirm-ring-segment per disc the turn may use, the first `filled` green (Game.scss draws
     * and colors them). The board redraws its controls on every draft change, so a CSS transition would never run: the
     * segments that changed since the last render (`wasFilled`) get a one-shot class instead, removed once it has played.
     * The ring follows the turn's total, wherever the buttons are, so moving them to another tower changes nothing: a drafted
     * disc fills its segment (ring-segment-fill), an undo empties its own (ring-segment-empty). When the button first shows
     * (`wasFilled` null), its filled segments fill one after another, CONFIRM_RING_STAGGER apart. `wasFilled` equal to
     * `filled`: nothing plays (animations off, reduced motion)
     */
    createConfirmRing(confirmButton, segments, filled, wasFilled) {
        confirmButton.style.setProperty('--ring-segments', segments.toString());
        for (let segmentIndex = 0; segmentIndex < segments; segmentIndex++) {
            const segment = document.createElement('div');
            segment.className = 'confirm-ring-segment';
            segment.style.setProperty('--segment-index', segmentIndex.toString());
            segment.classList.toggle('filled', segmentIndex < filled);
            let changeClass = null;
            if (wasFilled === null && segmentIndex < filled) {
                changeClass = 'ring-segment-fill';
                segment.style.setProperty('--segment-delay', `${segmentIndex * Game.CONFIRM_RING_STAGGER}ms`);
            }
            else if (wasFilled !== null && segmentIndex >= wasFilled && segmentIndex < filled)
                changeClass = 'ring-segment-fill';
            else if (wasFilled !== null && segmentIndex >= filled && segmentIndex < wasFilled)
                changeClass = 'ring-segment-empty';
            if (changeClass) {
                segment.classList.add(changeClass);
                segment.addEventListener('animationend', (event) => {
                    if (event.target === segment && !event.pseudoElement) //its own pop, not its ::before's color fade (same length)
                        segment.classList.remove(changeClass);
                });
            }
            confirmButton.appendChild(segment);
        }
    }
    createPendingButton(className, label, iconSVG, disabled, onClick) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'pending-button ' + className;
        button.title = label;
        button.setAttribute('aria-label', label);
        button.innerHTML = iconSVG;
        button.disabled = disabled;
        button.addEventListener('click', (event) => {
            event.stopPropagation(); //not a click on the drafted tower under it, which would add a disc
            if (!button.disabled)
                onClick();
        });
        return button;
    }
    //an enemy tower under a drafted replacement fades (being-replaced)
    updateTowerDraftClasses() {
        const replacedKeys = new Set((this.draft?.pending ?? []).filter(tower => tower.kind === 'replace').map(tower => BoardRules.key(tower.x, tower.y)));
        //clickable only for the player drafting, as the rings are (never in a replay, nor while the turn is on its way)
        const showWarnings = !!this.draft && !this.draft.confirming && !this.game.isReplay();
        const warningKeys = new Set(showWarnings ? this.draft.warningTowers.map(tower => BoardRules.key(tower.x, tower.y)) : []);
        this.towerElements.forEach((element, key) => {
            element.classList.toggle('being-replaced', replacedKeys.has(key));
            element.classList.toggle('warning-tower', warningKeys.has(key));
        });
        if (!this.draft)
            this.clearTowerMessage();
    }
    /**
     * [BGA] A board tower the player clicked but can't draft on (PlaceTowers.getTowerWarningHTML: their own, or an enemy tower too
     * high for the discs left), every case alike: it shakes (shakeTower) and a bubble over it says why (showTowerMessage), one
     * bubble at a time, a new one replacing it. Client only: nothing changes on the board
     */
    showTowerWarning(spot, messageHTML) {
        const towerElement = this.towerElements.get(BoardRules.key(spot.x, spot.y));
        if (!towerElement)
            return;
        this.showTowerMessage(spot, towerElement, messageHTML); //measured before the shake moves it
        this.shakeTower(towerElement);
    }
    //a short shake (one-shot .shaking-tower, the translate property, so it never fights a transform), restarted by a click
    //mid-shake; none with reduced motion or animations off
    shakeTower(towerElement) {
        if (!this.game.bga.gameui.bgaAnimationsActive() || window.matchMedia('(prefers-reduced-motion: reduce)').matches)
            return;
        towerElement.classList.remove('shaking-tower');
        void towerElement.offsetWidth; //restarts it when clicked again mid-shake
        towerElement.classList.add('shaking-tower');
        towerElement.addEventListener('animationend', function onEnd(event) {
            if (event.target !== towerElement)
                return;
            towerElement.classList.remove('shaking-tower');
            towerElement.removeEventListener('animationend', onEnd);
        });
    }
    //a speech bubble just over the tower's top face, its arrow pointing down at it, in its own layer over everything on the board
    //(the board clips it, so it never leaves the board). Nudged sideways to stay TOWER_MESSAGE_EDGE_MARGIN inside the board's
    //edges (the arrow keeps pointing at the tower), under the tower instead when there is no room above. Fades in, stays
    //TOWER_MESSAGE_HOLD, fades out and leaves the page; a new one replaces it. No clicks. messageHTML: a translated sentence
    //(from _(), with our own disc icon and numbers in it)
    showTowerMessage(spot, towerElement, messageHTML) {
        this.clearTowerMessage();
        const message = document.createElement('div');
        message.className = 'tower-message';
        message.setAttribute('role', 'status');
        message.style.setProperty('--tower-message-fade-in', `${Game.TOWER_MESSAGE_FADE_IN}ms`);
        message.style.setProperty('--tower-message-fade-out', `${Game.TOWER_MESSAGE_FADE_OUT}ms`);
        const textElement = document.createElement('span');
        textElement.className = 'tower-message-text';
        textElement.innerHTML = messageHTML;
        const arrow = document.createElement('span');
        arrow.className = 'tower-message-arrow';
        message.append(textElement, arrow);
        //anchored in the layer's own px: across, the spot's middle; up and down, the tower's top face (or bottom, below it)
        const zoom = parseFloat(this.boardElement.style.getPropertyValue('--board-zoom')) || 1;
        const cellSize = parseFloat(this.boardElement.style.getPropertyValue('--cell-size')) || 0;
        //every rect through Game.getScreenRect (WebKit's zoom bug), so screen px divided by the board's zoom are the layer's px
        const layerRect = Game.getScreenRect(this.layerElement);
        const discs = towerElement.querySelectorAll(':scope > .tower-disc');
        const topRect = Game.getScreenRect(discs[discs.length - 1] ?? towerElement);
        const bottomRect = Game.getScreenRect(discs[0] ?? towerElement);
        message.style.setProperty('--message-x', `${(spot.x + 0.5) * cellSize}px`);
        message.style.setProperty('--message-above-y', `${(topRect.top - layerRect.top) / zoom}px`);
        message.style.setProperty('--message-below-y', `${(bottomRect.bottom - layerRect.top) / zoom}px`);
        message.setAttribute('data-placement', 'above');
        this.messageLayer.appendChild(message);
        //kept inside the board: measured where it landed, in screen px, converted back with the board's zoom
        const boardRect = Game.getScreenRect(this.boardElement);
        const margin = Game.TOWER_MESSAGE_EDGE_MARGIN;
        if (Game.getScreenRect(message).top < boardRect.top + margin)
            message.setAttribute('data-placement', 'below');
        const messageRect = Game.getScreenRect(message);
        let shift = 0;
        if (messageRect.left < boardRect.left + margin)
            shift = boardRect.left + margin - messageRect.left;
        else if (messageRect.right > boardRect.right - margin)
            shift = boardRect.right - margin - messageRect.right;
        message.style.setProperty('--message-shift', `${shift / zoom}px`);
        const timers = [
            window.setTimeout(() => message.classList.add('leaving-tower-message'), Game.TOWER_MESSAGE_FADE_IN + Game.TOWER_MESSAGE_HOLD),
            window.setTimeout(() => this.clearTowerMessage(message), Game.TOWER_MESSAGE_FADE_IN + Game.TOWER_MESSAGE_HOLD + Game.TOWER_MESSAGE_FADE_OUT),
        ];
        this.towerMessage = { element: message, timers: timers };
    }
    /**
     * [BGA] "You can hold to undo all", a small dark speech bubble on the undo button (PlaceTowers, after an undo tap that leaves
     * towers drafted), so a player who never hovers (no tooltip on a phone) finds the hold. Directly above the button, its tail on
     * its bottom right pointing down at the button, the tip on the button's top (placeUndoAllHint). In its own layer, the board
     * layer's last (.board-hint-layer, over every tower, the draft's controls and the tower bubble: it may cover the tower above the
     * buttons), so in the layer's px, under BGA's zoom like the tower bubble. Decided now (an undo button, not disabled, not the
     * saved board view, and UndoHoldHandler.takeHintTurn(): not learned, shown fewer than UNDO_ALL_HINT_MAX_SHOWS times), built on
     * the next frame, once the undo's own rebuild has put the buttons on their tower and laid them out, by whichever undo button is
     * there then: so that rebuild never hides it. Fades in, gone UNDO_ALL_HINT_DURATION later, at once on the next press anywhere,
     * a resize, or a later rebuild of the controls (renderPendingControls: the button goes or moves). Returns whether it will show
     */
    showUndoAllHint() {
        this.hideUndoAllHint();
        const undoButton = this.controlsLayer.querySelector('.pending-undo-button');
        if (!undoButton || undoButton.disabled || BoardHandler.isShowingSavedBoard() || this.undoAllHintFrame !== null || !this.undoHoldHandler.takeHintTurn())
            return false;
        this.undoAllHintFrame = requestAnimationFrame(() => {
            this.undoAllHintFrame = null;
            this.createUndoAllHint();
        });
        return true;
    }
    createUndoAllHint() {
        const undoButton = this.controlsLayer.querySelector('.pending-undo-button');
        if (!undoButton || BoardHandler.isShowingSavedBoard()) //the draft ended (or the saved board view started) meanwhile
            return;
        this.hideUndoAllHint();
        const hint = document.createElement('div');
        hint.className = 'undo-all-hint';
        hint.setAttribute('role', 'status');
        hint.textContent = _('You can hold to undo all');
        hint.style.setProperty('--undo-all-hint-fade-in', `${Game.UNDO_ALL_HINT_FADE_IN}ms`);
        hint.style.setProperty('--undo-all-hint-fade-out', `${Game.UNDO_ALL_HINT_FADE_OUT}ms`);
        hint.style.setProperty('--undo-all-hint-pop-duration', `${Game.UNDO_ALL_HINT_POP_DURATION}ms`);
        hint.style.visibility = 'hidden'; //measured first, then placed
        this.hintLayer.appendChild(hint);
        this.placeUndoAllHint(hint, undoButton);
        hint.style.visibility = '';
        //the fade in: a transition from the opacity 0 it starts at (Game.scss), so that 0 is flushed as its style first, then the class
        void getComputedStyle(hint).opacity;
        hint.classList.add('shown-undo-all-hint');
        //the attention: it pops in from its tail's tip (Game.scss, scale only, nothing with reduced motion: the fade alone). A one-shot
        //class, removed once the pop has played
        const timers = [];
        if (this.game.bga.gameui.bgaAnimationsActive()) {
            hint.classList.add('undo-all-hint-attention');
            const endAttention = () => hint.classList.remove('undo-all-hint-attention');
            hint.addEventListener('animationend', (event) => {
                if (event.animationName === 'undo-all-hint-pop')
                    endAttention();
            });
            timers.push(window.setTimeout(endAttention, Game.UNDO_ALL_HINT_POP_DURATION + 200)); //in case no animationend comes
        }
        const shownAt = performance.now();
        const listeners = new AbortController();
        document.addEventListener('pointerdown', () => {
            if (performance.now() - shownAt >= Game.UNDO_ALL_HINT_DISMISS_GRACE)
                this.hideUndoAllHint(hint);
        }, { capture: true, passive: true, signal: listeners.signal });
        window.addEventListener('resize', () => this.hideUndoAllHint(hint), { signal: listeners.signal });
        const fadeOutAt = Math.max(Game.UNDO_ALL_HINT_FADE_IN, Game.UNDO_ALL_HINT_DURATION - Game.UNDO_ALL_HINT_FADE_OUT);
        timers.push(window.setTimeout(() => hint.classList.add('leaving-undo-all-hint'), fadeOutAt), window.setTimeout(() => this.hideUndoAllHint(hint), fadeOutAt + Game.UNDO_ALL_HINT_FADE_OUT));
        this.undoAllHint = { element: hint, shownAt: shownAt, timers: timers, listeners: listeners };
    }
    //[BGA] the controls were rebuilt during the hint's first moments (renderPendingControls): it moves to the new undo button, or
    //goes when there is none (nothing drafted any more) or it can't be pressed
    followUndoAllHint() {
        const hint = this.undoAllHint?.element;
        const undoButton = this.controlsLayer.querySelector('.pending-undo-button');
        if (!hint)
            return;
        if (!undoButton || undoButton.disabled)
            this.hideUndoAllHint();
        else
            this.placeUndoAllHint(hint, undoButton);
    }
    //[BGA] the hint as on a new device (UndoHoldHandler.resetHint): Game.debug_resetUndoHint (console)
    resetUndoAllHint() { this.undoHoldHandler.resetHint(); }
    //the hint's place, in screen px (every rect through Game.getScreenRect), then in the layer's px. Anchored by its right edge: the
    //tail's centre UNDO_ALL_HINT_TAIL_INSET in from it, over the undo button's centre, so a longer translation grows to the left (and
    //wraps, right-aligned, past $undo-all-hint-max-width). Kept UNDO_ALL_HINT_EDGE_MARGIN inside the board, shifted right at its left
    //edge (left at its right edge), the tail moving along it to keep pointing at the button, never into a rounded corner. Above the
    //button, the tail's tip on its top; under it, the tail pointing up at its bottom, only when above would leave the board's grid
    //area (under its top band, where the avatars and reserves are drawn over it)
    placeUndoAllHint(hint, undoButton) {
        const zoom = parseFloat(this.boardElement.style.getPropertyValue('--board-zoom')) || 1;
        const layerRect = Game.getScreenRect(this.layerElement);
        const boardRect = Game.getScreenRect(this.boardElement);
        const boardStyle = getComputedStyle(this.boardElement);
        const gridTop = boardRect.top + ((parseFloat(boardStyle.borderTopWidth) || 0) + (parseFloat(boardStyle.paddingTop) || 0)) * zoom;
        const undoRect = Game.getScreenRect(undoButton);
        const tailWidth = Game.UNDO_ALL_HINT_TAIL_WIDTH, tailHeight = Game.UNDO_ALL_HINT_TAIL_HEIGHT;
        hint.style.setProperty('--tail-width', `${tailWidth / zoom}px`);
        hint.style.setProperty('--tail-height', `${tailHeight / zoom}px`);
        //its box, the tail (outside it) excluded: from its computed size (CSS px, times the board's zoom), never its rect, which its
        //pop (scale) would change when it follows the undo button mid-animation
        const hintStyle = getComputedStyle(hint);
        const width = (parseFloat(hintStyle.width) || 0) * zoom, height = (parseFloat(hintStyle.height) || 0) * zoom;
        const margin = Game.UNDO_ALL_HINT_EDGE_MARGIN;
        const undoCenterX = (undoRect.left + undoRect.right) / 2;
        const left = Math.max(boardRect.left + margin, Math.min(undoCenterX + Game.UNDO_ALL_HINT_TAIL_INSET - width, boardRect.right - margin - width));
        const corner = (parseFloat(hintStyle.borderBottomRightRadius) || 0) * zoom + tailWidth / 2;
        const tailRight = Math.min(Math.max(left + width - undoCenterX, corner), Math.max(corner, width - corner)); //from the pill's right edge to the tail's centre
        const above = undoRect.top - tailHeight - height >= gridTop + margin;
        const top = above ? undoRect.top - tailHeight - height : undoRect.bottom + tailHeight;
        hint.setAttribute('data-placement', above ? 'above' : 'below');
        hint.style.setProperty('--tail-right', `${tailRight / zoom}px`);
        hint.style.left = `${(left - layerRect.left) / zoom}px`;
        hint.style.top = `${(top - layerRect.top) / zoom}px`;
    }
    //removes the hint at once (only `hint` when given, so an old timer or listener never removes a newer one)
    hideUndoAllHint(hint = null) {
        if (!this.undoAllHint || (hint && this.undoAllHint.element !== hint))
            return;
        this.undoAllHint.timers.forEach(timer => window.clearTimeout(timer));
        this.undoAllHint.listeners.abort();
        this.undoAllHint.element.remove();
        this.undoAllHint = null;
    }
    //removes the bubble at once (only `message` when given, so an old timer never removes a newer one)
    clearTowerMessage(message = null) {
        if (!this.towerMessage || (message && this.towerMessage.element !== message))
            return;
        this.towerMessage.timers.forEach(timer => window.clearTimeout(timer));
        this.towerMessage.element.remove();
        this.towerMessage = null;
    }
    //a click on a highlighted spot (empty or an enemy tower) or on a tower of the draft: PlaceTowers drafts or cycles its height
    onBoardClick(event) {
        if (!this.draftClickHandlers || BoardHandler.isShowingSavedBoard())
            return; //[BGA] the board on screen is the saved board, not the draft (the scoreboard's highlight): never a draft click
        const target = event.target;
        if (target.closest('.pending-actions'))
            return; //a disabled button's click, which no listener of its own receives: never a click on the tower under it
        const warningTower = target.closest('.warning-tower');
        if (warningTower) {
            this.draftClickHandlers.warningTowerClicked({ x: parseInt(warningTower.getAttribute('data-x')), y: parseInt(warningTower.getAttribute('data-y')) });
            return;
        }
        const clicked = (target.closest('.pending-tower') ?? target.closest('.board-spot.clickable-spot'));
        if (!clicked)
            return;
        this.draftClickHandlers.spotClicked({ x: parseInt(clicked.getAttribute('data-x')), y: parseInt(clicked.getAttribute('data-y')) });
    }
    /**
     * A confirmed turn, played one spot at a time in the order the turn was drafted (the payload's order): on each spot, the
     * replaced enemy tower (if any) flies back onto its owner's reserve stacks on the board's top edge, top disc first, while
     * the new tower's discs fly from the top of the player's stacks onto it, bottom disc first (discs TOWER_DISC_STAGGER
     * apart); the next spot starts TOWER_SPOT_DELAY_SHARE (0.3) of the way through this one's flight. Every viewer sees the same flights, the player who drafted
     * the turn included: their drafted towers only stay as placeholders until their spot's turn, then fly in from their
     * stacks like anyone's. Meanwhile the board slides to the turn's final centre (getLandingContents), starting with the
     * first flight, and every disc flies straight to where its spot will be once that slide has ended (getRectAfterLayerSlide):
     * the drafted placeholders and the replaced towers slide with the layer, and the replaced towers' discs leave from where
     * they are. With animations off nothing flies and nothing is awaited: every spot applies at once, stacks included, and
     * recenter applies the new centre. Resolves once every tower has landed.
     */
    async applyPlacements(playerID, placements) {
        //[BGA] the board changes: the scoreboard's highlight goes, and none shows until every tower has landed (ScoreHighlightHandler)
        this.applyingPlacements = true;
        this.game.scoreHighlightHandler?.clear();
        try {
            await this.playPlacements(playerID, placements);
        }
        finally {
            this.applyingPlacements = false;
        }
    }
    isApplyingPlacements() { return this.applyingPlacements; }
    async playPlacements(playerID, placements) {
        //the turn is over: no more clicks while it animates (the next PlaceTowers sets its handlers again), no more badges or
        //undo buttons
        this.setDraftClickHandlers(null);
        const draftedElements = new Map(this.pendingElements);
        this.pendingElements.clear();
        this.draft = null;
        this.updateTowerDraftClasses();
        this.renderPendingControls();
        draftedElements.forEach((draftedElement, key) => {
            draftedElement.classList.add('confirmed-tower'); //no more hover or click while it waits for its spot's turn
            this.towerElements.get(key)?.classList.add('being-replaced'); //the enemy tower it replaces stays faded until then
        });
        //the board slides to the final centre now, not after the flights (not awaited). It takes BOARD_RECENTER_DURATION
        //(280ms), under a disc's TOWER_SLIDE_DURATION (520ms), so it has ended before any disc lands; were it longer, a disc
        //would still land in the right place, only before the board is there
        const animate = this.game.bga.gameui.bgaAnimationsActive();
        if (animate) {
            this.frozenCenter = null;
            this.centerContents(true, this.getLandingContents(playerID, placements));
        }
        //each spot's flights start TOWER_SPOT_DELAY_SHARE of the previous spot's flight time after it (or once it has landed,
        //if that comes first); the turn ends once every disc has landed
        const allFlights = [];
        for (const placement of placements) {
            const flights = this.applyPlacement(playerID, placement, draftedElements, animate);
            if (flights.length === 0)
                continue;
            allFlights.push(...flights);
            const spotDiscCount = Math.max(placement.height, placement.replaced_height ?? 0);
            const spotFlightMs = Game.TOWER_SLIDE_DURATION + (spotDiscCount - 1) * Game.TOWER_DISC_STAGGER;
            await Promise.race([Promise.all(flights), this.game.bga.gameui.wait(spotFlightMs * Game.TOWER_SPOT_DELAY_SHARE)]);
        }
        if (allFlights.length > 0)
            await Promise.all(allFlights);
        draftedElements.forEach(element => element.remove()); //never expected: the server keeps every drafted tower
        this.renderSpots();
    }
    //one spot of a confirmed turn: swaps its towers on the board, moves their discs between the players' reserve stacks (board's top edge)
    //(with animations off too, so the stacks match the turn) and returns the flights to await (none with animations off)
    applyPlacement(playerID, placement, draftedElements, animate) {
        const key = BoardRules.key(placement.x, placement.y);
        const flights = [];
        //the replaced tower's discs go back onto its owner's stacks, top disc first: the first disc placed is the top one's
        const replacedElement = this.towerElements.get(key);
        if (replacedElement) {
            this.towerElements.delete(key);
            const owner = this.game.players[placement.replaced_player_id ?? 0];
            if (owner) {
                const replacedHeight = placement.replaced_height ?? parseInt(replacedElement.getAttribute('data-height'));
                const placedDiscs = owner.addDiscs(replacedHeight, animate);
                if (animate) {
                    const landingDiscs = Array.from({ length: replacedHeight }, (_, discIndex) => placedDiscs[replacedHeight - 1 - discIndex] ?? null);
                    flights.push(this.game.animateTowerSlideAway(replacedElement, landingDiscs, owner.getReserveRect(), Game.TOWER_SLIDE_DURATION, Game.TOWER_DISC_STAGGER, { easing: Game.TOWER_SLIDE_EASING, onDiscLanded: () => owner.updateFilledStacks() }));
                }
            }
            replacedElement.remove();
        }
        //a tower I drafted waited here as a placeholder until its spot's turn: it stays while its discs fly in, each of its discs
        //hiding as the real one lands on it, and goes once the top one has landed
        const placeholder = draftedElements.get(key) ?? null;
        draftedElements.delete(key);
        const towerElement = this.addBoardTower({ x: placement.x, y: placement.y, player_id: playerID, height: placement.height });
        if (placeholder)
            this.towersLayer.appendChild(placeholder); //in front of the new tower: its upper discs still sit over the discs landed under them
        //the new tower's discs leave the player's stacks, bottom disc first: the first disc taken is the bottom one's. The same
        //flight for every viewer, the player who drafted it included. Aimed at where the tower will be once the board's slide
        //(applyPlacements) has ended, not where it is now
        const mover = this.game.players[playerID];
        const takenDiscRects = mover?.takeDiscs(placement.height) ?? [];
        if (animate && mover)
            flights.push(this.game.animateTowerSlide(towerElement, takenDiscRects, mover.getReserveRect(), Game.TOWER_SLIDE_DURATION, Game.TOWER_DISC_STAGGER, { easing: Game.TOWER_SLIDE_EASING }, placeholder, this.getRectAfterLayerSlide(towerElement)).finally(() => placeholder?.remove()));
        else
            placeholder?.remove(); //nothing flies: the tower is already whole
        return flights;
    }
    //end of the game: each player's largest group(s) glow in their color, every other tower dims
    highlightLargestGroups(groups) {
        this.boardElement.classList.add('showing-largest-groups');
        for (const playerID in groups) {
            for (const group of groups[playerID]) {
                for (const spot of group)
                    this.towerElements.get(BoardRules.key(spot.x, spot.y))?.classList.add('largest-group-tower');
            }
        }
    }
    /**
     * [BGA] The scoreboard's highlight (ScoreHighlightHandler), always on the saved board: every tower of each of these players'
     * largest area on the confirmed board (BoardRules.getLargestGroups, the server's rule; of areas tied for largest, the top-left
     * one, getTopLeftGroup) stays as it is, every other board tower dims (Game.scss: #nexo-board.nexo-score-highlight, a filter only),
     * and every placement ring hides (the same class: only the towers show). Found by board coordinates,
     * so they follow however the grid grew or slid. With a draft to hide (PlaceTowers.hasDraftToHide), the board shows
     * itself as if nothing were drafted: html.nexo-saved-board-view hides the draft's towers, rings, controls and bubble in CSS,
     * undoes a replaced tower's fade, shows the status bar's icons full and hides the scoreboard's previews. Nothing of the
     * draft is removed or rebuilt (neither this.draft nor PlaceTowers'), so clearScoringTowers shows it exactly as it was. Refused (false) once the end-game display is on: its classes
     * (showing-largest-groups, largest-group-tower) are never touched here
     */
    showScoringTowers(playerIDs, hideDraft) {
        if (this.boardElement.classList.contains('showing-largest-groups'))
            return false;
        if (hideDraft)
            document.documentElement.classList.add(BoardHandler.SAVED_BOARD_VIEW_CLASS);
        const scoringKeys = new Set();
        for (const playerID of playerIDs) {
            for (const spot of BoardHandler.getTopLeftGroup(BoardRules.getLargestGroups(this.towers, playerID)))
                scoringKeys.add(BoardRules.key(spot.x, spot.y));
        }
        this.towerElements.forEach((towerElement, key) => towerElement.classList.toggle('scoring-tower', scoringKeys.has(key)));
        this.boardElement.classList.add('nexo-score-highlight');
        return true;
    }
    //[BGA] the scoring highlight shows one area per player: of the areas tied for largest, the one whose first tower in reading
    //order (topmost row, then leftmost) comes first, in board coordinates, so the same however the board grew or slid. Only here:
    //BoardRules.getLargestGroups (the server's rule), the scores and the end-game display keep every tied area
    static getTopLeftGroup(groups) {
        const readingOrder = (a, b) => (a.y - b.y) || (a.x - b.x);
        const firstTower = (group) => group.reduce((first, spot) => readingOrder(spot, first) < 0 ? spot : first);
        const nonEmpty = groups.filter(group => group.length > 0);
        if (nonEmpty.length === 0)
            return [];
        return nonEmpty.reduce((best, group) => readingOrder(firstTower(group), firstTower(best)) < 0 ? group : best);
    }
    //takes the scoreboard's highlight away (only its own classes): a draft it hid shows again exactly as it was
    clearScoringTowers() {
        this.scoringHops.forEach(towerElement => this.stopTowerJump(towerElement)); //no tower left raised, none cloned mid-hop by a turn's flights
        this.scoringHops = [];
        document.documentElement.classList.remove(BoardHandler.SAVED_BOARD_VIEW_CLASS);
        this.boardElement.classList.remove('nexo-score-highlight');
        this.towersLayer.querySelectorAll('.scoring-tower').forEach(towerElement => towerElement.classList.remove('scoring-tower'));
    }
    /**
     * [BGA] The towers a log row touched jump (LogHighlightHandler: hovering the row, or tapping it): `jumps` quick jumps in a row
     * (Game.scss: tower-jump, one CSS animation, its iteration count --tower-jumps), or with reduced motion one brightness pulse
     * instead. Only the tower moves (its translate and scale properties, never a transform: towers are cloned to fly): the
     * target rings live in the spots layer, and the end-game glow under it (its ::before) runs the opposite animation, so it
     * stays on the ground. Found by board coordinates, so they follow however the grid grew or slid; a spot with no tower is
     * skipped. A tower already jumping (or shaking) is left alone, never restarted. The class goes on animationend (the tower's
     * own, not its ::before's), or after a safety timeout if that never comes (a tower hidden meanwhile)
     */
    jumpTowers(spots, jumps) {
        const started = [];
        for (const spot of spots) {
            if (!Number.isInteger(spot?.x) || !Number.isInteger(spot?.y))
                continue;
            const towerElement = this.towerElements.get(BoardRules.key(spot.x, spot.y));
            if (!towerElement || towerElement.classList.contains('jumping-tower') || towerElement.classList.contains('shaking-tower'))
                continue;
            towerElement.style.setProperty('--tower-jumps', jumps.toString());
            towerElement.classList.add('jumping-tower');
            let safetyTimer = 0;
            const onEnd = (event) => {
                if (event.target === towerElement && !event.pseudoElement)
                    endJump();
            };
            const endJump = () => {
                towerElement.classList.remove('jumping-tower');
                towerElement.removeEventListener('animationend', onEnd);
                window.clearTimeout(safetyTimer);
                this.towerJumpEnds.delete(towerElement);
            };
            towerElement.addEventListener('animationend', onEnd);
            safetyTimer = window.setTimeout(endJump, jumps * Game.TOWER_JUMP_SAFETY_PER_JUMP + Game.TOWER_JUMP_SAFETY_MARGIN);
            this.towerJumpEnds.set(towerElement, endJump);
            started.push(towerElement);
        }
        return started;
    }
    //ends a tower's jump at once (jumpTowers), wherever it is in it: the class goes, so the tower is back on its spot in the same
    //frame. Nothing when it isn't jumping (any more)
    stopTowerJump(towerElement) {
        this.towerJumpEnds.get(towerElement)?.();
    }
    /**
     * [BGA] The scoring highlight's towers (showScoringTowers' scoring-tower: the zone's players' top-left largest groups, on the
     * saved board) hop once as it starts or switches zone: the log rows' hop (jumpTowers), Game.SCORE_HIGHLIGHT_HOP_COUNT jumps. None with animations
     * off or reduced motion (where the log rows' hop pulses instead: here the highlight alone shows). Only the towers it starts are
     * remembered, so clearScoringTowers stops those and never a log row's hop
     */
    hopScoringTowers() {
        //a switch to another zone (ScoreHighlightHandler): a tower still hopping for the last one but no longer highlighted lands at
        //once; one highlighted by both keeps its hop (jumpTowers never restarts it) and stays on the list, so a clear still stops it
        this.scoringHops = this.scoringHops.filter(towerElement => {
            if (towerElement.classList.contains('scoring-tower'))
                return true;
            this.stopTowerJump(towerElement);
            return false;
        });
        if (!this.game.bga.gameui.bgaAnimationsActive() || window.matchMedia('(prefers-reduced-motion: reduce)').matches)
            return;
        const spots = [];
        this.towerElements.forEach(towerElement => {
            if (towerElement.classList.contains('scoring-tower'))
                spots.push({ x: parseInt(towerElement.getAttribute('data-x')), y: parseInt(towerElement.getAttribute('data-y')) });
        });
        this.scoringHops.push(...this.jumpTowers(spots, Game.SCORE_HIGHLIGHT_HOP_COUNT));
    }
}
//the undo button's icon: a curved arrow turning back counter-clockwise, drawn with currentColor
//[BGA] the disc sprite (Game.scss .tower-disc): img/wooden_discs.webp, a grid of single discs, WOODEN_SPRITE_COLUMNS across
//and WOODEN_SPRITE_ROWS_PER_COLOR rows per color, from WOODEN_SPRITE_FIRST_ROW (red rows 0 to 5, black rows 6 to 11). Game.scss holds the sheet's size ($wooden-disc-sprite-columns / -rows): keep in sync
BoardHandler.WOODEN_SPRITE_COLUMNS = 10;
BoardHandler.WOODEN_SPRITE_ROWS_PER_COLOR = 6;
BoardHandler.WOODEN_SPRITE_FIRST_ROW = { red: 0, black: 6 };
BoardHandler.DISC_SLOT_KINDS = ['board', 'reserve', 'status']; //hashed by index (getDiscLook)
BoardHandler.UNDO_ICON_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12a7 7 0 1 0 2.05-4.95"/><path d="M11 7.05H7.05V3.1"/></svg>';
//a target ring's dashed outline (legal spots and replaceable towers): Game.scss sizes the SVG to the ring and marches its
//dashes. pathLength 100 makes the dash pattern a whole number around the ring; the attributes are a fallback for a browser
//without CSS ellipse geometry (the stroke then centred on the box's edge)
BoardHandler.SAVED_BOARD_VIEW_CLASS = 'nexo-saved-board-view'; //[BGA] on <html> while the scoreboard's highlight hides a draft (showScoringTowers)
BoardHandler.SPOT_RING_SVG = '<svg class="spot-ring" aria-hidden="true" focusable="false"><ellipse cx="50%" cy="50%" rx="50%" ry="50%" pathLength="100"/></svg>';
//the confirm button's icon: a tick
BoardHandler.CONFIRM_ICON_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

class PlaceTowers {
    constructor(game, bga) {
        this.game = game;
        this.bga = bga;
        this.stateArgs = null;
        this.pending = [];
        this.clickHistory = []; //the drafted towers in the order last clicked, each once: the last one is active (gold ring, buttons)
        this.drafting = false;
        this.confirming = false; //the turn is on its way to the server
        this.undoAllHintShown = false; //[BGA] "Hold to undo all", at most once a turn (undoClicked)
    }
    /**
     * This method is called each time we are entering the game state. You can use this method to perform some user interface changes at this moment.
     */
    onEnteringState(args, isCurrentPlayerActive) {
        this.game.scoreHighlightHandler.clear(); //[BGA] a new turn: the scoreboard's highlight goes, so its target rings show at once
        this.game.setActivePlayer(this.bga.players.getActivePlayerId()); //every viewer: the glow on the active player's avatar
        this.stateArgs = args;
        this.pending = [];
        this.clickHistory = [];
        this.drafting = isCurrentPlayerActive;
        this.confirming = false;
        this.undoAllHintShown = false;
        if (!isCurrentPlayerActive) { //they can't see the draft: every icon stays full
            const activePlayerID = this.bga.players.getActivePlayerId() ?? 0;
            this.bga.statusBar.setTitle(_('${actplayer} must place up to ${discs}'), { discs: this.getDiscIconsHTML(this.game.getDiscColor(activePlayerID), args.discsThisTurn ?? 1, 0) });
            return;
        }
        this.game.boardHandler.setDraftClickHandlers({
            spotClicked: spot => this.spotClicked(spot),
            undoClicked: spot => this.undoClicked(spot),
            undoAllClicked: () => this.undoAllClicked(),
            confirmClicked: () => this.confirmClicked(),
            warningTowerClicked: spot => this.warningTowerClicked(spot),
        });
        this.update();
    }
    /**
     * This method is called each time we are leaving the game state. You can use this method to perform some user interface changes at this moment.
     */
    onLeavingState(args, isCurrentPlayerActive) {
        this.game.scoreHighlightHandler.clear(); //[BGA] the draft back on screen first (its timer, a zombie), then dropped as usual
        this.drafting = false;
        this.confirming = false;
        this.pending = [];
        this.clickHistory = [];
        this.game.confirmPopover.close();
        this.game.boardHandler.setDraftClickHandlers(null);
        this.game.boardHandler.setDraft(null);
        this.game.setScorePreviews(null);
        this.game.setReserveGainPreviews(null);
        this.game.setReserveCostPreviews(null);
    }
    canDraft() { return this.drafting && !this.confirming && !this.game.isInterfaceLocked(); }
    getDiscsUsed() { return this.pending.reduce((sum, tower) => sum + tower.height, 0); }
    getDiscsLeft() { return Math.max(0, (this.stateArgs?.discsThisTurn ?? 0) - this.getDiscsUsed()); }
    //the towers on the board plus the draft's new towers: what adjacency and the grid's bounds are checked against
    getDraftOccupied() {
        const occupied = new Map(this.game.boardHandler.getTowerMap());
        for (const tower of this.pending) {
            if (tower.kind === 'new')
                occupied.set(BoardRules.key(tower.x, tower.y), tower);
        }
        return occupied;
    }
    getLegalNewSpots() {
        if (this.getDiscsLeft() < this.game.getRules().minTowerHeight)
            return [];
        return this.game.boardRules.getLegalNewSpots(this.getDraftOccupied());
    }
    //enemy towers on the board, not already replaced in this draft, that the discs left can out-height
    getReplaceableTowers() {
        return this.game.boardHandler.getTowers().filter(tower => this.getCaptureCheck(tower)?.canCapture);
    }
    //[BGA] whether the scoreboard's highlight has a draft to hide (ScoreHighlightHandler, BoardHandler.showScoringTowers): towers
    //drafted on my turn, not on their way yet. Otherwise the board already is the saved board. Reads only
    hasDraftToHide() { return this.drafting && !this.confirming && this.pending.length > 0; }
    //[BGA] the board towers a click answers with a warning (warningTowerClicked): those with a sentence in getTowerWarningHTML
    getWarningTowers() {
        return this.game.boardHandler.getTowers().filter(tower => this.getTowerWarningHTML(tower) !== null);
    }
    //[BGA] why a click on this board tower does nothing, as the sentence for its bubble, or null when there is nothing to say (a
    //replaceable tower, which a click drafts on; a 5-disc enemy tower or one already replaced in this draft, which stay as they
    //were). My own towers: no disc goes on them. An enemy tower the discs left can't out-height: the numbers, from the same rule as
    //the rings (getCaptureCheck). ${disc} becomes a disc icon in my color after translation, so a translation may put it
    //anywhere in the sentence
    getTowerWarningHTML(tower) {
        const discIconHTML = this.getDiscIconsHTML(this.game.getDiscColor(this.game.getMyPlayerID()), 1, 0);
        if (tower.player_id === this.game.getMyPlayerID())
            return _('You cannot add ${disc} to your own towers').replace('${disc}', discIconHTML);
        const check = this.getCaptureCheck(tower);
        if (!check || check.canCapture)
            return null;
        return _('Not enough ${disc}: need ${needed}, you have ${available}')
            .replace('${disc}', discIconHTML).replace('${needed}', check.needed.toString()).replace('${available}', check.available.toString());
    }
    //the one rule for replacing a tower: an enemy tower, not already replaced in this draft, takes its height + 1 discs, never
    //more than a tower's highest height, out of the discs left this turn. null when no number of discs could replace it (my own
    //tower, one already replaced in this draft, or one already as high as a tower goes)
    getCaptureCheck(tower) {
        if (tower.player_id === this.game.getMyPlayerID() || this.getPendingAt(tower))
            return null;
        const needed = tower.height + 1;
        if (needed > this.game.getRules().maxTowerHeight)
            return null;
        const available = this.getDiscsLeft();
        return { canCapture: needed <= available, needed: needed, available: available };
    }
    getPendingAt(spot) {
        return this.pending.find(tower => tower.x === spot.x && tower.y === spot.y);
    }
    //a click on a spot makes its tower the active one: on top of the history, wherever it was
    activate(spot) {
        this.clickHistory = this.clickHistory.filter(clicked => clicked.x !== spot.x || clicked.y !== spot.y);
        this.clickHistory.push({ x: spot.x, y: spot.y });
    }
    //the active tower: the last clicked one still drafted, null with no draft
    getActiveSpot() {
        return this.clickHistory[this.clickHistory.length - 1] ?? null;
    }
    //the enemy tower a click on spot would replace (null for an empty spot), or undefined when the spot can't take a tower now
    getSpotTarget(spot) {
        if (this.getLegalNewSpots().some(legalSpot => legalSpot.x === spot.x && legalSpot.y === spot.y))
            return null;
        return this.getReplaceableTowers().find(tower => tower.x === spot.x && tower.y === spot.y);
    }
    //the heights a tower may have on a spot with no drafted tower: from 1 (or the enemy tower's height + 1) up to the discs left
    getHeightOptions(spot) {
        const target = this.getSpotTarget(spot);
        if (target === undefined)
            return [];
        return this.game.boardRules.getHeightOptions(target ? target.height : null, this.getDiscsLeft());
    }
    //the heights a drafted tower cycles through: the same rule, with its own discs back among the discs left
    getCycleHeights(tower) {
        return this.game.boardRules.getHeightOptions(tower.replaced ? tower.replaced.height : null, this.getDiscsLeft() + tower.height);
    }
    //called by BoardHandler, on a highlighted spot or a drafted tower: a new tower at its lowest height, one more disc, or, past
    //the highest height, the tower taken back like an undo (the tower clicked before it is active again)
    spotClicked(spot) {
        if (!this.canDraft())
            return;
        const pendingTower = this.getPendingAt(spot);
        if (pendingTower) {
            const nextHeight = pendingTower.height + 1;
            if (!this.getCycleHeights(pendingTower).includes(nextHeight)) {
                this.removePending(spot);
                return;
            }
            this.pending = this.pending.map(tower => tower === pendingTower ? { ...tower, height: nextHeight } : tower);
            this.activate(spot);
            this.update();
            return;
        }
        const heightOptions = this.getHeightOptions(spot);
        if (heightOptions.length > 0)
            this.addPending(spot, heightOptions[0]);
    }
    //[BGA] called by BoardHandler: a board tower a click can't draft on (getTowerWarningHTML: my own, or an enemy tower too high
    //for the discs left). Nothing changes: the tower shakes and a bubble over it says why. Client only
    warningTowerClicked(spot) {
        if (!this.canDraft())
            return;
        const tower = this.game.boardHandler.getTowerMap().get(BoardRules.key(spot.x, spot.y));
        const messageHTML = tower ? this.getTowerWarningHTML(tower) : null;
        if (messageHTML !== null)
            this.game.boardHandler.showTowerWarning(spot, messageHTML);
    }
    //called by BoardHandler: the active tower's undo button (never also a click on its spot). [BGA] An undo tap that leaves
    //something drafted (so an undo button shows on another tower) shows "You can hold to undo all" on that button, once the undo has
    //rebuilt the controls (BoardHandler.showUndoAllHint, which also knows whether it has been learned or shown enough), at most
    //once a turn
    undoClicked(spot) {
        if (!this.canDraft() || !this.getPendingAt(spot))
            return;
        this.removePending(spot); //rebuilds the controls: the undo button is now on the tower clicked before
        if (this.pending.length > 0 && !this.undoAllHintShown)
            this.undoAllHintShown = this.game.boardHandler.showUndoAllHint();
    }
    //[BGA] the hint may show again this turn (Game.debug_resetUndoHint, console)
    resetUndoAllHintTurn() { this.undoAllHintShown = false; }
    //[BGA] called by BoardHandler: the undo button held (UndoHoldHandler), every drafted tower taken back at once, as if undone
    //one by one (the history, badges, gold ring, confirm ring and "Confirm anyway?" go, the board's centre is freed). Client only
    undoAllClicked() {
        if (this.canDraft() && this.pending.length > 0)
            this.removePending(...this.pending);
    }
    addPending(spot, height) {
        const target = this.getSpotTarget(spot);
        if (target === undefined || !this.getHeightOptions(spot).includes(height))
            return;
        this.pending.push({ x: spot.x, y: spot.y, height: height, kind: target ? 'replace' : 'new', replaced: target ?? null });
        this.activate(spot);
        this.update();
    }
    //takes these drafted towers back (one, or every one: undoAllClicked). A new tower that no longer reaches the board through the
    //turn's other new towers goes too (BoardRules.keepConnectedPending). Every tower gone leaves the history in update(), so the
    //one clicked before is active again
    removePending(...spots) {
        const remaining = this.pending.filter(tower => !spots.some(spot => tower.x === spot.x && tower.y === spot.y));
        this.pending = BoardRules.keepConnectedPending(this.game.boardHandler.getTowerMap(), remaining);
        this.update();
    }
    //[BGA] the board's confirm button: sends the turn at once when no more disc can be placed this turn, else asks first
    //(ConfirmPopover: "Confirm anyway?"). Pressed again while the card is open, it confirms
    confirmClicked() {
        if (!this.canDraft() || this.pending.length === 0)
            return;
        const popover = this.game.confirmPopover;
        if (popover.isOpen())
            popover.confirm();
        else if (!this.canPlaceMore())
            this.confirmTurn();
        else
            popover.open(() => this.confirmTurn());
    }
    //whether a disc can still go somewhere this turn: discs left, and a legal spot, a replaceable tower, or a drafted tower one
    //more click would raise. Every disc drafted, or none placeable (a full board, enemy towers too high), sends the turn at once
    canPlaceMore() {
        if (this.getDiscsLeft() === 0)
            return false;
        return this.getLegalNewSpots().length > 0 || this.getReplaceableTowers().length > 0 || this.pending.some(tower => this.getCycleHeights(tower).includes(tower.height + 1));
    }
    //sends the turn once (the buttons are disabled until the server answers). A refused turn (BGA shows the server's message)
    //is editable again; an accepted one ends with towersPlaced and the state change, which clear the draft
    confirmTurn() {
        if (!this.canDraft() || this.pending.length === 0)
            return;
        this.confirming = true;
        this.update();
        const placements = this.pending.map(tower => ({ x: tower.x, y: tower.y, height: tower.height }));
        this.bga.actions.performAction('actPlaceTowers', { placements: JSON.stringify(placements) }).catch(() => {
            if (!this.drafting || !this.confirming)
                return;
            this.confirming = false;
            this.update();
        });
    }
    //redraws everything the draft shows on the board: drafted towers with their badges and buttons, legal spots, replaceable
    //towers, the gold ring
    update() {
        if (!this.drafting)
            return;
        this.game.confirmPopover.close(); //any change to the draft (and sending it) closes "Confirm anyway?"
        //towers taken back leave the history: the last one clicked that is still drafted is active
        this.clickHistory = this.clickHistory.filter(clicked => this.getPendingAt(clicked));
        this.game.boardHandler.setDraft({
            pending: this.pending,
            legalNewSpots: this.getLegalNewSpots(),
            replaceableTowers: this.getReplaceableTowers(),
            warningTowers: this.getWarningTowers(),
            selectedSpot: this.getActiveSpot(),
            discColor: this.game.getDiscColor(this.game.getMyPlayerID()),
            confirming: this.confirming,
            discsUsed: this.getDiscsUsed(),
            discsThisTurn: this.stateArgs?.discsThisTurn ?? 1,
        });
        //[BGA] the scoreboard's "would be" scores, both players', while anything is drafted; none once the turn is on its way
        this.game.setScorePreviews((this.pending.length > 0 && !this.confirming) ? this.getPreviewScores() : null);
        //[BGA] the discs each player would get back, on their count under the stacks ("3+2 Discs"), while anything is drafted. Kept
        //while confirming: towersPlaced hands it over to the real count as it adds the discs (PlayerHandler.addDiscs, setReserve),
        //so the count never shows its old value in between; a refused turn keeps it, onLeavingState clears whatever is left
        this.game.setReserveGainPreviews(this.pending.length > 0 ? this.getReserveGains() : null);
        //[BGA] and the discs it would take from my reserve ("25-4 Discs"), kept while confirming the same way: the label holds it
        //through the turn's flights and setReserve() switches it to the new count once they have all ended
        this.game.setReserveCostPreviews(this.pending.length > 0 ? this.getReserveCosts() : null);
        this.updateTitle();
    }
    //[BGA] the discs each player would get back if the draft were confirmed now, the server's rule (NEXOTableManager::applyTurn):
    //every replaced tower gives its whole height back to its owner, whatever the new tower's height
    getReserveGains() {
        const gains = {};
        for (const tower of this.pending)
            if (tower.kind === 'replace' && tower.replaced)
                gains[tower.replaced.player_id] = (gains[tower.replaced.player_id] ?? 0) + tower.replaced.height;
        return gains;
    }
    //[BGA] the discs my reserve would lose if the draft were confirmed now, the server's rule (NEXOTableManager::applyTurn): the
    //height of every drafted tower, new or replacing, all taken from the drafting player's reserve
    getReserveCosts() {
        return { [this.game.getMyPlayerID()]: this.getDiscsUsed() };
    }
    //[BGA] each player's score if the draft were confirmed now: the board with the draft applied (a new tower added, a replaced
    //tower now mine at its new height), scored by BoardRules.getLargestGroupSize, the server's rule (NEXOTableManager)
    getPreviewScores() {
        const myPlayerID = this.game.getMyPlayerID();
        const board = this.game.boardHandler.getTowerMap();
        for (const tower of this.pending)
            board.set(BoardRules.key(tower.x, tower.y), { x: tower.x, y: tower.y, player_id: myPlayerID, height: tower.height });
        const scores = {};
        for (const player_id in this.game.players)
            scores[player_id] = BoardRules.getLargestGroupSize(board, parseInt(player_id));
        return scores;
    }
    //the same sentence for the whole draft, with one disc icon per disc the turn may use, the drafted ones dimmed: only the
    //icons change while drafting, so the status bar never changes width or height (which would move the board)
    updateTitle() {
        const discsThisTurn = this.stateArgs?.discsThisTurn ?? 1;
        const discColor = this.game.getDiscColor(this.game.getMyPlayerID());
        this.bga.statusBar.setTitle(_('${you} must place up to ${discs}'), { discs: this.getDiscIconsHTML(discColor, discsThisTurn, Math.min(this.getDiscsUsed(), discsThisTurn)) });
    }
    //the status bar's allowance: count mini discs in the drafting player's color (Game.scss .status-disc, a one-disc .nexo-tower
    //sized to the text line; a single one is also the disc in the "Not enough discs" bubble), the last usedCount dimmed (.used-status-disc): they dim from the right, so the full ones stay next to
    //the text, and an undo brightens the leftmost dimmed one first. HTML for statusBar.setTitle's args, never part of
    //the translated string
    getDiscIconsHTML(discColor, count, usedCount) {
        let discsHTML = '';
        for (let discIndex = 0; discIndex < count; discIndex++)
            discsHTML += `<span class="nexo-tower status-disc${discIndex >= count - usedCount ? ' used-status-disc' : ''}" data-disc-color="${discColor}"><span class="tower-disc" style="--disc-index: 0; ${BoardHandler.getDiscLookStyle(BoardHandler.getDiscLook(discColor, { kind: 'status', x: discIndex, y: 0, level: 0 }))}"></span></span>`;
        return `<span class="status-discs">${discsHTML}</span>`;
    }
}

/**
 * BGA's final state: the game is over, so the board takes no more clicks and shows no draft.
 */
class GameEnd {
    constructor(game, bga) {
        this.game = game;
        this.bga = bga;
    }
    /**
     * This method is called each time we are entering the game state. You can use this method to perform some user interface changes at this moment.
     */
    onEnteringState(args, isCurrentPlayerActive) {
        this.game.boardHandler.setDraftClickHandlers(null);
        this.game.boardHandler.setDraft(null);
        this.game.updatePassedStamps(); //the game is over: no PASSED stamp
        this.game.setActivePlayer(null); //nobody's turn: no avatar glows
        this.game.scoreHighlightHandler?.disable(); //the end-game display shows the largest groups (EndGameScoringHandler disables it first, normally)
    }
    /**
     * This method is called each time we are leaving the game state. You can use this method to perform some user interface changes at this moment.
     */
    onLeavingState(args, isCurrentPlayerActive) {
    }
}

/**
 *------
 * BGA framework: Gregory Isabelli & Emmanuel Colin & BoardGameArena
 * Nexo implementation : © Doruk Kicikoglu <doruk.kicikoglu@gmail.com>
 *
 * This code has been produced on the BGA studio platform for use on http://boardgamearena.com.
 * See http://en.boardgamearena.com/#!doc/Studio for more information.
 * -----
 *
 * PlayerHandler.ts
 */
class PlayerHandler {
    constructor(game, playerID, reserve, passed, side, score) {
        this.game = game;
        this.playerID = playerID;
        this.reserve = reserve;
        this.passed = passed;
        this.passBanner = null; //[BGA] the pass banner on its way (animatePass), so there is never a second one
        this.reserveGainPreview = 0; //[BGA] discs the active player's draft would give back to this player ("3+2 Discs"), 0 for none
        this.reserveCostPreview = 0; //[BGA] discs this player's own draft would take from their reserve ("25-4 Discs"), 0 for none
        this.reserveCostHeld = 0; //[BGA] discs taken by a confirmed turn while its cost preview shows: the label adds them back until setReserve()
        this.reserveStacks = []; //stack 0 first: next to the avatar on either side (Game.scss mirrors the right side)
        this.createTopBarSide(side);
        this.createScore(side, score);
        this.setReserve(this.reserve);
        this.showPassedStamp(false); //Game.updatePassedStamps() decides once every player has a side
    }
    /**
     * [BGA] This player's side on the board's top edge (#nexo-top-bar, over the board's top band, Game.setup): the avatar on the
     * board's top corner, about half outside it, then, on the board's surface beside it, the reserve (its discs as stacks in the
     * player's color) growing toward the centre and, after an automatic pass, a PASSED stamp over the stacks (shown by
     * data-passed). The left side is the viewer's own (Game.getTopBarSide); the right side is the same DOM, mirrored in Game.scss.
     * BGA's player panel keeps only its own content (name, score counter)
     */
    createTopBarSide(side) {
        this.sideElement = document.createElement('div');
        this.sideElement.className = 'top-bar-player';
        this.sideElement.setAttribute('data-side', side);
        this.sideElement.setAttribute('data-disc-color', this.game.getDiscColor(this.playerID));
        const passedLabel = `<i class="fa6 fa-forward"></i>${_('Passed')}`; //on both faces of the stamp: the back only shows while it spins (spinPassedStamp)
        this.sideElement.innerHTML = `
            <img class="top-bar-avatar" alt="">
            <div class="player-board-reserve-row">
                <div class="reserve-stacks"></div>
                <div class="reserve-count-label"><div class="reserve-count-main"><span class="reserve-count-text"></span></div></div>
                <div class="passed-stamp">
                    <div class="passed-stamp-face">${passedLabel}</div>
                    <div class="passed-stamp-face passed-stamp-back" aria-hidden="true">${passedLabel}</div>
                </div>
            </div>
        `;
        document.getElementById('nexo-top-bar').appendChild(this.sideElement);
        //the BGA avatar, large and sharp (getAvatarUrl), ringed in the player's color
        const avatar = this.sideElement.querySelector('.top-bar-avatar');
        const { url, fallbackUrl } = this.getAvatarUrls();
        avatar.alt = this.game.getPlayerName(this.playerID);
        avatar.style.setProperty('--player-color', '#' + this.game.getPlayerColor(this.playerID)); //the active glow (Game.scss)
        avatar.style.borderColor = '#' + this.game.getPlayerColor(this.playerID);
        if (fallbackUrl && fallbackUrl !== url)
            avatar.addEventListener('error', () => { avatar.src = fallbackUrl; }, { once: true }); //no 184 version: the panel's own size
        if (url)
            avatar.src = url;
        //each stack is a .nexo-tower box (Game.scss .reserve-stack) holding its discs, bottom first, like a tower
        this.reserveStacksElement = this.sideElement.querySelector('.reserve-stacks');
        this.reserveCountTextElement = this.sideElement.querySelector('.reserve-count-text');
        const discColor = this.game.getDiscColor(this.playerID);
        for (let stackIndex = 0; stackIndex < PlayerHandler.RESERVE_STACK_COUNT; stackIndex++) {
            const stack = document.createElement('div');
            stack.className = 'nexo-tower reserve-stack';
            stack.setAttribute('data-disc-color', discColor);
            this.reserveStacksElement.appendChild(stack);
            this.reserveStacks.push(stack);
        }
        //ids for TooltipHandler
        this.reserveStacksElement.id = 'reserve-stacks-' + this.playerID;
        const passedStamp = this.sideElement.querySelector('.passed-stamp');
        passedStamp.id = 'passed-stamp-' + this.playerID;
        passedStamp.addEventListener('animationend', (event) => {
            if (event.target === passedStamp && event.animationName === PlayerHandler.STAMP_SPIN_CLASS)
                passedStamp.parentElement.classList.remove(PlayerHandler.STAMP_SPIN_CLASS);
        });
    }
    //the avatar at 184px: the player panel's avatar (BGA's avatar_<id>) with its size suffix (_32, _50, _92) swapped for _184, or
    //the framework's own 184px url when the panel has none. fallbackUrl: the panel's image as it is, if the 184 one fails to load
    getAvatarUrls() {
        const panelSrc = document.getElementById('avatar_' + this.playerID)?.getAttribute('src') ?? '';
        const largeSrc = panelSrc.replace(/_\d+(\.[a-z]+)(\?|$)/i, '_184$1$2');
        if (panelSrc)
            return { url: largeSrc, fallbackUrl: panelSrc };
        return { url: this.game.bga.players.getPlayerAvatarUrl(this.playerID, 184) ?? '', fallbackUrl: '' };
    }
    /**
     * The reserve as the server counts it (gamedatas on setup and F5, every notification): whenever the stacks don't show
     * exactly this many discs, filled left to right, they are rebuilt from it, so they never drift from the real count.
     * After a turn's flights (takeDiscs, addDiscs) they normally match already. Discs leave from the top of the rightmost
     * stack that has any and come back onto the top of the leftmost stack with room, so a reserve of n is always the first n
     * slots, stack by stack. Each disc's look comes from its slot (addStackDisc), so a rebuild looks the same
     */
    setReserve(reserve) {
        this.reserve = Math.max(0, reserve);
        this.reserveGainPreview = 0; //[BGA] the server's count includes any discs given back: the draft's preview ends in this same update
        this.reserveCostPreview = 0; //[BGA] and the discs used: "25-4 Discs" goes straight to "21 Discs" here, once every flight has ended
        this.reserveCostHeld = 0;
        if (!this.reserveStacks.every((stack, stackIndex) => PlayerHandler.getStackDiscs(stack).length === this.getStackHeight(stackIndex)))
            this.reserveStacks.forEach((stack, stackIndex) => {
                PlayerHandler.getStackDiscs(stack).forEach(disc => disc.remove());
                for (let level = 0; level < this.getStackHeight(stackIndex); level++)
                    this.addStackDisc(stackIndex);
            });
        this.updateReserveCount();
    }
    //a turn's tower takes count discs, one at a time, each from the top of the rightmost stack that has any. Returns where each
    //was on screen, in the order taken (Game.animateTowerSlide starts the tower's discs there, bottom disc first), measured
    //just before it goes; fewer if the stacks run out (setReserve sets them right after the turn)
    takeDiscs(count) {
        const takenRects = [];
        for (let taken = 0; taken < count; taken++) {
            const stack = [...this.reserveStacks].reverse().find(stack => PlayerHandler.getStackDiscs(stack).length > 0);
            if (!stack)
                break;
            const disc = PlayerHandler.getStackDiscs(stack).pop();
            takenRects.push(Game.getScreenRect(disc));
            disc.remove();
        }
        //[BGA] while the draft's cost preview shows ("25-4 Discs"), the label keeps its count until setReserve() (after every
        //flight of the turn) switches it to the new count in one update; the stacks and the tooltip take the real count now
        if (this.reserveCostPreview > 0)
            this.reserveCostHeld += Math.min(count, this.reserve);
        this.reserve = Math.max(0, this.reserve - count);
        this.updateReserveCount();
        return takenRects;
    }
    //a replaced tower's count discs come back, one at a time, each onto the top of the leftmost stack with room. Returns the new
    //discs in the order placed (Game.animateTowerSlideAway lands the tower's discs on them, top disc first). Hidden, they keep
    //their place until their flight lands and shows them; fewer if the stacks are full (setReserve sets them right after the turn)
    addDiscs(count, hidden) {
        const addedDiscs = [];
        for (let added = 0; added < count; added++) {
            const stackIndex = this.reserveStacks.findIndex(stack => PlayerHandler.getStackDiscs(stack).length < PlayerHandler.RESERVE_STACK_SIZE);
            if (stackIndex < 0)
                break;
            const disc = this.addStackDisc(stackIndex);
            if (hidden)
                disc.style.visibility = 'hidden';
            addedDiscs.push(disc);
        }
        this.reserve += count;
        //[BGA] discs given back by a confirmed turn leave the draft's preview ("0+1 Discs") as they join the count ("1 Disc") in
        //one update, so the old count never shows in between; a turn with several replacements hands it over one spot at a time
        this.reserveGainPreview = Math.max(0, this.reserveGainPreview - count);
        this.updateReserveCount();
        return addedDiscs;
    }
    //the reserve's count, wherever it shows: the tooltip and the label under the stacks. Both read this.reserve, set
    //by setReserve(), takeDiscs() and addDiscs(), so they change together with the stacks. [BGA] The label also shows the
    //draft's gain preview (setReserveGainPreview), "3+2 Discs", or its cost preview (setReserveCostPreview), "25-4 Discs", the
    //"+2" / "-4" in its own span; the tooltip keeps the real count. A player never has both (only an enemy tower can be replaced)
    updateReserveCount() {
        this.game.tooltipHandler?.updateReserveTooltip(this.playerID, this.reserve);
        const gain = this.reserveGainPreview;
        const cost = this.reserveCostPreview;
        const shownReserve = this.reserve + this.reserveCostHeld; //the count before the confirmed turn's discs left, until setReserve()
        const change = (gain > 0) ? '+' + gain : (cost > 0) ? '-' + cost : null;
        if (change !== null) {
            //always the plural with a change ("0+1 Discs"); the translation is split around ${n}, so the change is a DOM node, never HTML
            const [before, after] = _('${n} Discs').split('${n}');
            const changeElement = document.createElement('span');
            changeElement.className = 'reserve-count-gain'; //the same span for "+N" and "-N" (Game.scss)
            changeElement.textContent = change;
            this.reserveCountTextElement.replaceChildren(before ?? '', shownReserve.toString(), changeElement, after ?? '');
        }
        else
            this.reserveCountTextElement.textContent = (shownReserve === 1) ? _('1 Disc') : _('${n} Discs').replace('${n}', shownReserve.toString());
        this.reserveCountTextElement.classList.toggle('empty-reserve-count', shownReserve === 0 && change === null); //[BGA] no "0 Discs": hidden in place (Game.scss)
        this.updateFilledStacks();
    }
    //[BGA] the discs the active player's draft would give back to this player if confirmed now (Game.setReserveGainPreviews):
    //shown after the count as "+N" while above 0, gone at 0. Display only: this.reserve is untouched. Once the turn is confirmed,
    //addDiscs() moves it into the count as the discs come back, and setReserve() clears what is left
    setReserveGainPreview(gain) {
        gain = Math.max(0, gain);
        if (gain === this.reserveGainPreview)
            return;
        this.reserveGainPreview = gain;
        this.updateReserveCount();
    }
    //[BGA] the discs this player's own draft would take from their reserve if confirmed now (Game.setReserveCostPreviews):
    //shown after the count as "-N" while above 0, gone at 0. Display only: this.reserve is untouched. Once the turn is confirmed,
    //the label keeps "25-4 Discs" while its discs fly (takeDiscs) and setReserve() switches it to "21 Discs" after the last one.
    //Hidden at 0, it drops any count held from a turn's flights too, so the label never shows a stale count without its "-N"
    setReserveCostPreview(cost) {
        cost = Math.max(0, cost);
        if (cost === this.reserveCostPreview && (cost > 0 || this.reserveCostHeld === 0))
            return;
        this.reserveCostPreview = cost;
        if (cost === 0)
            this.reserveCostHeld = 0;
        this.updateReserveCount();
    }
    //[BGA] how many stacks show at least one disc, as --filled-stacks on the side: the count label's line spans them (Game.scss).
    //Counted on the stacks as they show, not on this.reserve: a disc on its way back (addDiscs, hidden) counts only once it has
    //landed (Game.animateTowerSlideAway calls this then), and a taken disc (takeDiscs) is already gone. Filled from the avatar, so
    //they are always the first ones
    updateFilledStacks() {
        const filledStacks = this.reserveStacks.filter(stack => PlayerHandler.getStackDiscs(stack).some(disc => disc.style.visibility !== 'hidden')).length;
        this.sideElement.style.setProperty('--filled-stacks', filledStacks.toString());
    }
    //how many discs stack stackIndex holds for the current reserve: stacks fill left to right
    getStackHeight(stackIndex) {
        return Math.max(0, Math.min(PlayerHandler.RESERVE_STACK_SIZE, this.reserve - stackIndex * PlayerHandler.RESERVE_STACK_SIZE));
    }
    static getStackDiscs(stack) {
        return Array.from(stack.querySelectorAll(':scope > .tower-disc'));
    }
    //a disc on top of stack stackIndex, drawn like a tower's (.tower-disc at its --disc-index), its look from its slot (the stack
    //and the level: BoardHandler.getDiscLook), set once here and never again
    addStackDisc(stackIndex) {
        const stack = this.reserveStacks[stackIndex];
        const level = PlayerHandler.getStackDiscs(stack).length;
        const disc = document.createElement('div');
        disc.className = 'tower-disc';
        const look = BoardHandler.getDiscLook(this.game.getDiscColor(this.playerID), { kind: 'reserve', x: stackIndex, y: 0, level: level });
        disc.setAttribute('style', `--disc-index: ${level}; ${BoardHandler.getDiscLookStyle(look)}`);
        stack.appendChild(disc);
        return disc;
    }
    //[BGA] the player's last turn was an automatic pass (no valid move); cleared when they place towers again.
    //Whether the stamp shows is Game.updatePassedStamps()'s call: never when both passed (the game is over)
    setPassed(passed) {
        this.passed = passed;
        this.game.updatePassedStamps();
    }
    showPassedStamp(show) {
        this.sideElement.setAttribute('data-passed', show ? 'true' : 'false');
        if (!show)
            this.sideElement.querySelector('.player-board-reserve-row').classList.remove(PlayerHandler.STAMP_SPIN_CLASS); //a hidden stamp never spins
    }
    isPassedStampShown() { return this.sideElement.getAttribute('data-passed') === 'true'; } //the touch tooltip adds its text then
    //[BGA] the active player's avatar glows (Game.setActivePlayer)
    setActive(active) {
        this.sideElement.classList.toggle('active-top-bar-player', active);
    }
    //[BGA] a pass, seen by everyone. Each player has one PASSED stamp (createTopBarSide), and at most one banner flying onto it:
    //the first pass plays the banner; another pass while the stamp already shows (the opponent played, still no valid move) only
    //spins that stamp in place; another while the banner is still on its way waits for that banner
    animatePass() {
        if (this.passBanner)
            return this.passBanner;
        if (this.isPassedStampShown()) {
            this.spinPassedStamp();
            return Promise.resolve();
        }
        this.passBanner = this.animatePassBanner().finally(() => { this.passBanner = null; });
        return this.passBanner;
    }
    //[BGA] a repeated pass: the stamp lifts, turns half a turn like a two-sided road sign on its post and settles (Game.scss), restarted from its
    //beginning if it was still spinning. Nothing waits for it: it takes seconds (Game.scss: $passed-stamp-lift-duration and the next
    //two), and the next player's turn must not. Nothing moves with reduced motion
    spinPassedStamp() {
        const reserveRow = this.sideElement.querySelector('.player-board-reserve-row');
        reserveRow.classList.remove(PlayerHandler.STAMP_SPIN_CLASS);
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches)
            return;
        void reserveRow.offsetWidth; //restarts a spin still playing
        reserveRow.classList.add(PlayerHandler.STAMP_SPIN_CLASS);
    }
    //[BGA] a player's first pass: a big PASSED stamp with the player's name pops in at the centre of the screen, holds,
    //then shrinks onto this player's PASSED stamp over their reserve. The player is marked passed as it lands: the stamp fades in under
    //it, or, when it doesn't show (both players passed: the game is over), the banner fades out where it landed.
    //The banner is in <body>, outside BGA's mobile scaling: it converts screen px with its own measured zoom, like
    //Game.getSlidingCloneTransform. Its transform holds its rotation (the stamp's rotate), so translate is never rotated
    async animatePassBanner() {
        const passedStamp = this.sideElement.querySelector('.passed-stamp');
        const rotation = getComputedStyle(passedStamp).rotate;
        const rotate = (rotation && rotation !== 'none') ? rotation : '0deg';
        const banner = document.createElement('div');
        banner.classList.add('passed-banner');
        banner.innerHTML = `<div class="passed-banner-name">${this.game.divColoredPlayer(this.playerID, { class: 'playername' })}</div><i class="fa6 fa-forward"></i>${_('Passed')}`;
        banner.style.opacity = '0';
        document.body.appendChild(banner);
        //the zoom compares like with like: the rect is the border box, and computed `width` is only the content box (the
        //banner's 3x padding and border made it about 1.3 on an unzoomed page, so it flew about 77% of the way)
        const bannerRect = Game.getScreenRect(banner); //unrotated: no transform yet
        const bannerStyle = getComputedStyle(banner);
        const cssWidth = (bannerStyle.boxSizing === 'border-box') ? parseFloat(bannerStyle.width) : ['width', 'paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth'].reduce((sum, property) => sum + parseFloat(bannerStyle[property]), 0);
        const zoom = (cssWidth > 0) ? bannerRect.width / cssWidth : 1;
        const transformTo = (dx, dy, scale) => `translate(${dx / zoom}px, ${dy / zoom}px) scale(${scale}) rotate(${rotate})`;
        banner.style.transform = transformTo(0, 0, 1.4);
        await this.game.bga.gameui.wait(20); //let the start paint before the transition kicks in
        banner.style.transition = `transform ${Game.PASS_BANNER_POP_DURATION}ms ease-out, opacity ${Game.PASS_BANNER_POP_DURATION}ms ease-out`;
        banner.style.transform = transformTo(0, 0, 1);
        banner.style.opacity = '1';
        await this.game.bga.gameui.wait(Game.PASS_BANNER_POP_DURATION + Game.PASS_BANNER_HOLD);
        //the reserve's stamp, measured unrotated now (the page may have scrolled during the hold); hidden, it keeps its place
        passedStamp.style.rotate = '0deg';
        const stampRect = Game.getScreenRect(passedStamp); //in BGA's zoomed game area: WebKit's zoom bug
        passedStamp.style.rotate = '';
        const dx = (stampRect.left + stampRect.width / 2) - (bannerRect.left + bannerRect.width / 2);
        const dy = (stampRect.top + stampRect.height / 2) - (bannerRect.top + bannerRect.height / 2);
        const scale = (bannerRect.width > 0) ? stampRect.width / bannerRect.width : 1;
        //the flight's transition is .passed-banner-flying's (Game.scss): the transform and the shadow together, so it lands
        //with the board stamp's shadow. The name fades out on the way
        banner.style.transition = '';
        banner.style.setProperty('--passed-banner-flight-duration', `${Game.PASS_BANNER_FLIGHT_DURATION}ms`);
        banner.classList.add('passed-banner-flying');
        banner.style.transform = transformTo(dx, dy, scale);
        await this.game.bga.gameui.wait(Game.PASS_BANNER_FLIGHT_DURATION);
        this.setPassed(true);
        if (this.sideElement.getAttribute('data-passed') !== 'true') {
            banner.style.transition = `opacity ${Game.PASS_BANNER_SETTLE_DURATION}ms ease`;
            banner.style.opacity = '0';
        }
        await this.game.bga.gameui.wait(Game.PASS_BANNER_SETTLE_DURATION);
        banner.remove();
    }
    //[BGA] this player's half of the scoreboard at the board's top centre (#nexo-top-bar .top-bar-scoreboard, Game.setup), on their
    //side (Game.getTopBarSide), next to the centre line, in their color (data-disc-color). Set from gamedatas, no pulse. The number
    //and its preview share a box (.top-bar-score-figure); the preview is out of the flow, so it never moves the number
    createScore(side, score) {
        const scoreElement = document.querySelector(`#nexo-top-bar .top-bar-score[data-side="${side}"]`);
        scoreElement.setAttribute('data-disc-color', this.game.getDiscColor(this.playerID));
        const figureElement = document.createElement('span');
        figureElement.className = 'top-bar-score-figure';
        this.scorePreviewElement = document.createElement('span');
        this.scorePreviewElement.className = 'top-bar-score-preview';
        this.scorePreviewElement.setAttribute('aria-hidden', 'true');
        this.scoreValueElement = document.createElement('span');
        this.scoreValueElement.className = 'top-bar-score-value';
        this.scoreValueElement.addEventListener('animationend', (event) => {
            if (event.target === this.scoreValueElement && event.animationName === PlayerHandler.SCORE_PULSE_CLASS)
                this.scoreValueElement.classList.remove(PlayerHandler.SCORE_PULSE_CLASS);
        });
        figureElement.append(this.scoreValueElement, this.scorePreviewElement);
        scoreElement.appendChild(figureElement);
        this.score = score;
        this.scoreValueElement.textContent = score.toString();
    }
    //[BGA] the score this player would have if the active player confirmed their draft now (Game.setScorePreviews), on the
    //scoreboard's outer side of their number, or null to hide it
    setScorePreview(score) {
        this.scorePreviewElement.textContent = (score === null) ? '' : score.toString();
        this.scorePreviewElement.classList.toggle('showing-score-preview', score !== null);
    }
    //every live score change goes through here (towersPlaced, the end of the game live or after a reload): BGA's score counter and
    //the scoreboard's number are the player's largest group. A number that changed pulses once (none with animations off or
    //reduced motion)
    setScore(score) {
        this.game.bga.playerPanels.getScoreCounter(this.playerID)?.toValue(score);
        if (score === this.score)
            return;
        this.score = score;
        this.scoreValueElement.textContent = score.toString();
        if (!this.game.bga.gameui.bgaAnimationsActive() || window.matchMedia('(prefers-reduced-motion: reduce)').matches)
            return;
        this.scoreValueElement.classList.remove(PlayerHandler.SCORE_PULSE_CLASS);
        void this.scoreValueElement.offsetWidth; //restarts a pulse still playing
        this.scoreValueElement.classList.add(PlayerHandler.SCORE_PULSE_CLASS);
    }
    //the score counter's value: the player's largest group (the game end row's fallback for the loser's score)
    getScore() {
        return this.game.bga.playerPanels.getScoreCounter(this.playerID)?.getValue();
    }
    //the stacks' row on screen: where a disc flies from or to when its own disc is missing from the stacks (never expected)
    getReserveRect() { return Game.getScreenRect(this.reserveStacksElement); }
    getReserve() { return this.reserve; } //as tracked by setReserve(), takeDiscs() and addDiscs()
    isPassed() { return this.passed; }
}
PlayerHandler.SCORE_PULSE_CLASS = 'score-pulse'; //one-shot, on a score that changed (Game.scss: $top-bar-score-pulse-*)
PlayerHandler.STAMP_SPIN_CLASS = 'passed-stamp-spin'; //one-shot, on the reserve row while its PASSED stamp spins (Game.scss: $passed-stamp-*-duration); the animation's name too
//the reserve: RESERVE_STACK_COUNT stacks of up to RESERVE_STACK_SIZE discs side by side, DISCS_PER_PLAYER (25) in all
PlayerHandler.RESERVE_STACK_COUNT = 5;
PlayerHandler.RESERVE_STACK_SIZE = 5;

class LogMutationObserver {
    constructor(game) {
        this.game = game;
        this.observeLogs();
    }
    observeLogs() {
        let observer = new MutationObserver((mutations) => {
            mutations.forEach((mutation) => {
                if (mutation.type === 'childList') {
                    mutation.addedNodes.forEach((node) => {
                        if (node.nodeType === 1 && node.tagName.toLowerCase() === 'div' && node.classList.contains('log')) {
                            this.processLogDiv(node);
                        }
                    });
                }
            });
        });
        // Configure the MutationObserver to observe changes to the container's child nodes
        const config = {
            childList: true,
            subtree: true // Set to true if you want to observe all descendants of the container
        };
        // Start observing the container
        observer.observe($('logs'), config);
        observer.observe($('chatbar'), config); //mobile notifs
        if (this.game.isReplay()) { //to observe replayLogs that appears at the bottom of the page on replays
            const replayLogsObserver = new MutationObserver((mutations, obs) => {
                for (const mutation of mutations) {
                    if (mutation.addedNodes.length) {
                        mutation.addedNodes.forEach((node) => {
                            if (node instanceof HTMLElement && node.id.startsWith('replaylogs')) {
                                this.processLogDiv(node);
                            }
                        });
                    }
                }
            });
            replayLogsObserver.observe(document.body, { childList: true, subtree: true });
        }
    }
    processLogDiv(node) {
        const classTags = Array.from(node.querySelectorAll('*[log-class-tag]'));
        for (const classTag of classTags) {
            const logClassName = classTag.getAttribute('log-class-tag');
            const parentLog = LogMutationObserver.getParentLog(classTag);
            if (parentLog)
                parentLog.classList.add('a-game-log', logClassName);
        }
        classTags.forEach(classTag => classTag.remove());
    }
    //the log row (.log, or the replay's .gamelogreview) an element is in, null if none
    static getParentLog(element) {
        for (let current = element; current; current = current.parentElement) {
            if (current.classList.contains('gamelogreview') || current.classList.contains('log'))
                return current;
        }
        return null;
    }
    //the row's class (logClass, its *-log type) as a log-class-tag, which processLogDiv moves onto the row
    addLogClassTag(logHTML, logClass) {
        return { log_html: logHTML + `<div log-class-tag="${logClass}"></div>`, log_class: logClass };
    }
    //the row's player's disc color as a class on the row (red-disc-log, black-disc-log): its accent bar. From the notification's
    //args, like every per-row style
    getDiscColorTag(player_id) {
        return `<div log-class-tag="${this.game.getDiscColor(player_id)}-disc-log"></div>`;
    }
    //create specific log types
    //"name [tower] [tower] [enemy tower → tower]": every tower of the turn as a mini tower in the player's color, in the order
    //they were drafted; a replacement shows the enemy tower it replaced, faded and crossed, then the new one (the row of
    //2026-11-17, before the board snapshot). [BGA] The row carries the spots the turn touched (data-log-spots, the board's own
    //x,y, from log_spots; a turn logged before log_spots existed takes its placements' spots, the same ones), which
    //LogHighlightHandler rings on the board when the row is hovered or tapped
    createLogTowersPlaced(player_id, placements, logSpots) {
        const discColor = this.game.getDiscColor(player_id);
        const towersHTML = placements.map(placement => {
            const towerHTML = this.getMiniTowerHTML(discColor, placement.height, placement);
            if (placement.kind !== 'replace' || placement.replaced_player_id === null)
                return towerHTML;
            const replacedHTML = this.getMiniTowerHTML(this.game.getDiscColor(placement.replaced_player_id), placement.replaced_height ?? 1, placement, 'replaced-log-tower');
            return `<span class="log-replacement">${replacedHTML}<i class="fa6 fa-arrow-right log-replacement-arrow" aria-hidden="true"></i>${towerHTML}</span>`;
        }).join('');
        //the row's counts, from which Game.scss sizes its towers to fit one line (.log-towers)
        const replacementCount = placements.filter(placement => placement.kind === 'replace' && placement.replaced_player_id !== null).length;
        const countsStyle = `--log-tower-count: ${placements.length + replacementCount}; --log-replacement-count: ${replacementCount}; --log-item-count: ${Math.max(1, placements.length)}`;
        const spots = (Array.isArray(logSpots) && logSpots.length > 0) ? logSpots : placements;
        let logHTML = `
            <div class="towers-placed-row" data-log-spots="${LogMutationObserver.getLogSpotsAttribute(spots)}">
                ${this.getCutPlayerNameHTML(player_id)}
                <span class="log-towers" style="${countsStyle}">${towersHTML}</span>
            </div>` + this.getDiscColorTag(player_id) + ' &nbsp;';
        return this.addLogClassTag(logHTML, 'towers-placed-log');
    }
    //[BGA] the automatic pass, icons only like Riviera's skipped power: "name [ban]", the ban sign titled with its meaning (the
    //server's PASS_LOG_STR is the plain-text fallback)
    createLogPlayerPassed(player_id) {
        const passTitle = _('No valid move, passes').replace(/"/g, '&quot;');
        let logHTML = `
            <div class="player-passed-row">
                ${this.getCutPlayerNameHTML(player_id)}
                <i class="fa6 fa-ban player-passed-icon" title="${passTitle}" aria-label="${passTitle}" role="img"></i>
            </div>` + this.getDiscColorTag(player_id) + ' &nbsp;';
        return this.addLogClassTag(logHTML, 'player-passed-log');
    }
    //the game ends: two centred lines between two icons at the row's edges. A win: [trophy] winner's name / "wins 13-9"
    //[trophy], its row a light marble with the winner's accent bar. A draw (both at the top score): [handshake] "Draw" /
    //"11-11" [handshake], its row (game-end-draw-log) a marble going from light to dark grey. The winner's own name even on
    //their page (no "You", so "wins" always fits). The loser's score is loser_score; a game ended before it existed (an old
    //replay) takes it from the notification's endGameScoring, else the loser's score counter (already their final largest
    //group: passes never change it), so the row still reads "13-9". The trailing &nbsp; every row ends with is in a hidden span
    //here: as plain text it took a line of its own under the two lines, which then sat at the top of a taller row
    createLogGameEnd(winner_ids, winningScore, endResult, loserScore, endScores) {
        const isDraw = (endResult ?? (winner_ids.length > 1 ? 'draw' : 'win')) === 'draw';
        if (isDraw)
            loserScore = winningScore;
        else if (loserScore === undefined || loserScore === null) {
            const loserID = Object.keys(this.game.players).map(Number).find(player_id => !winner_ids.map(Number).includes(player_id));
            loserScore = endScores?.[loserID] ?? this.game.players[loserID]?.getScore();
        }
        const scoreText = `${winningScore}${(loserScore === undefined || loserScore === null) ? '' : '-' + loserScore}`;
        //line 1: "Draw", or "name wins" as one string (other languages may put the name elsewhere). The words around the name
        //keep their spaces (white-space: pre) and never shrink: only a long name is cut with an ellipsis
        let titleHTML = `<span class="nexo-log-result-text nexo-log-result-draw">${_('Draw')}</span>`;
        if (!isDraw) {
            const [beforeName, afterName] = _('${player_name} wins').split('${player_name}');
            titleHTML = `<span class="nexo-log-result-text">${beforeName ?? ''}</span>${this.game.divColoredPlayer(winner_ids[0], { class: 'playername' }, false)}<span class="nexo-log-result-text">${afterName ?? ''}</span>`;
        }
        const iconHTML = `<i class="fa ${isDraw ? 'fa-handshake-o' : 'fa-trophy'} nexo-log-result-icon" aria-hidden="true"></i>`;
        let logHTML = `
            <div class="game-end-row nexo-log-result">
                ${iconHTML}
                <div class="nexo-log-result-lines">
                    <div class="nexo-log-result-title">${titleHTML}</div>
                    <div class="nexo-log-result-score">${scoreText}</div>
                </div>
                ${iconHTML}
            </div>` + (isDraw ? '<div log-class-tag="game-end-draw-log"></div>' : this.getDiscColorTag(winner_ids[0])) + '<span class="nexo-log-result-spacer"> &nbsp;</span>';
        return this.addLogClassTag(logHTML, 'game-end-log');
    }
    //a tower drawn at log size (.log-tower sets its own --cell-size), with the discs of the board's tower on its spot
    getMiniTowerHTML(discColor, height, spot, extraClass = '') {
        return BoardHandler.createTowerDiv(discColor, height, spot, 'log-tower' + (extraClass ? ' ' + extraClass : '')).outerHTML;
    }
    //"x,y;x,y": the spots a row points at, read back by LogHighlightHandler.getRowSpots
    static getLogSpotsAttribute(spots) {
        return spots.filter(spot => Number.isInteger(Number(spot?.x)) && Number.isInteger(Number(spot?.y))).map(spot => `${Number(spot.x)},${Number(spot.y)}`).join(';');
    }
    //a player name the row's CSS cuts with an ellipsis (max-width), so its title shows the player's whole name (on my own rows
    //too, where it reads "You"). A plain title: it takes no events, so the row's hover and tap (LogHighlightHandler) still apply
    getCutPlayerNameHTML(player_id) {
        return this.game.divColoredPlayer(player_id, { class: 'playername', title: this.game.getPlayerName(player_id).replace(/"/g, '&quot;') });
    }
}

/**
 *------
 * BGA framework: Gregory Isabelli & Emmanuel Colin & BoardGameArena
 * Nexo implementation : © Doruk Kicikoglu <doruk.kicikoglu@gmail.com>
 *
 * This code has been produced on the BGA studio platform for use on http://boardgamearena.com.
 * See http://en.boardgamearena.com/#!doc/Studio for more information.
 * -----
 *
 * LogHighlightHandler.ts
 */
/**
 * [BGA] A log row's towers jump on the board (BoardHandler.jumpTowers): every turn row carries the spots it touched as
 * data-log-spots (LogMutationObserver), in the board's own x,y, so they still point at the right towers however the grid grew
 * or the board slid since. A mouse resting on a row for LOG_JUMP_HOVER_DELAY (cancelled if it leaves sooner, so skimming the
 * log jumps nothing) makes them jump LOG_JUMP_HOVER_COUNT times, once per time the mouse enters the row. A tap (touch or pen:
 * the pointerdown's pointerType, so a hybrid device's mouse still hovers and its finger still taps, never both for one
 * gesture) first collapses BGA's mobile table log (a chat window in #chatbar) if the row is in it, waits until it has closed,
 * then makes them jump LOG_JUMP_TAP_COUNT times. One set of listeners on the document for every log (the desktop log, the
 * mobile table log, the replay log): rows added later, after a reload too, need nothing of their own.
 * [BGA] Rows look tappable on touch devices (Game.scss: the pressed row): an empty touchstart listener lets iOS apply :active.
 * On touch devices ((hover: none)) the mobile table log also shows a banner at its top, "Tap a move to see it on the board"
 * (.nexo-log-tap-hint), its pointing hand tapping every few seconds until the player taps any log row once: then the hand is
 * still for good on that device (localStorage), the banner stays
 */
class LogHighlightHandler {
    constructor(game) {
        this.game = game;
        this.hoveredRow = null; //the row the mouse is over
        this.hoverTimer = 0; //the hover's delay before the jump, 0 when none
        this.tapID = 0; //the latest tap: an earlier one still waiting for the log to close jumps nothing
        this.lastPointerType = 'mouse'; //the last pointerdown's: a click after a touch or a pen press is a tap
        this.warnedLogClose = false;
        this.tapHintAnimated = !LogHighlightHandler.isTapHintSeen(); //the banner's hand taps until a log row has been tapped once
        document.addEventListener('pointerdown', (event) => { this.lastPointerType = event.pointerType || 'mouse'; }, { capture: true, passive: true });
        document.addEventListener('pointerover', (event) => this.onPointerOver(event), { passive: true });
        document.addEventListener('pointerout', (event) => this.onPointerOut(event), { passive: true });
        document.addEventListener('click', (event) => this.onClick(event), { capture: true }); //capture: before anything of BGA's in the log may stop it
        document.addEventListener('touchstart', () => { }, { passive: true }); //iOS applies :active (the pressed row) only with a touch listener
        this.setupTapHint();
    }
    //[BGA] on a touch device: the banner at the top of every mobile table log, put back whenever BGA builds or refills that window
    //(a MutationObserver on #chatbar)
    setupTapHint() {
        const chatBar = document.getElementById('chatbar');
        if (!chatBar || !window.matchMedia('(hover: none)').matches)
            return;
        new MutationObserver(() => this.placeTapHints()).observe(chatBar, { childList: true, subtree: true });
        this.placeTapHints();
    }
    //one banner per mobile table log, its first child: under the window's title, above the rows and any date header. A sticky
    //line, so it stays under the title while the log scrolls, and adds nothing around the window (BGA sizes it). Its hand taps
    //(.animated-tap-hint) until a log row has been tapped once
    placeTapHints() {
        for (const zone of Array.from(document.querySelectorAll('#chatbar [id^="chatwindowlogs_zone_tablelog_"]'))) {
            let hint = zone.querySelector(':scope > .nexo-log-tap-hint');
            if (!hint) {
                hint = document.createElement('div');
                hint.className = 'nexo-log-tap-hint' + (this.tapHintAnimated ? ' animated-tap-hint' : '');
                hint.innerHTML = `<span class="nexo-log-tap-hint-hand"><i class="fa fa-hand-pointer-o" aria-hidden="true"></i></span><span class="nexo-log-tap-hint-text">${_('Tap a move to see it on the board')}</span>`;
            }
            if (zone.firstElementChild !== hint)
                zone.prepend(hint);
        }
    }
    //the player tapped a log row: the banner's hand stops tapping, for good on this device; the banner stays
    markTapHintSeen() {
        this.tapHintAnimated = false;
        document.querySelectorAll('.nexo-log-tap-hint.animated-tap-hint').forEach(hint => hint.classList.remove('animated-tap-hint'));
        try {
            window.localStorage.setItem(LogHighlightHandler.TAP_HINT_STORAGE_KEY, '1');
        }
        catch (error) { } //storage off (private browsing): the hand only stops for this page
    }
    static isTapHintSeen() {
        try {
            return window.localStorage.getItem(LogHighlightHandler.TAP_HINT_STORAGE_KEY) === '1';
        }
        catch (error) {
            return false;
        }
    }
    //the mouse entering a row: its towers jump if it is still there after the delay. Moving within the row changes nothing
    onPointerOver(event) {
        if (event.pointerType !== 'mouse')
            return; //a finger or a pen fires it too, on the tap itself: onClick handles those
        const row = LogHighlightHandler.getLogRow(event.target);
        if (row === this.hoveredRow)
            return;
        this.hoveredRow = row;
        this.stopHoverTimer();
        const spots = row ? LogHighlightHandler.getRowSpots(row) : [];
        if (spots.length === 0)
            return;
        this.hoverTimer = window.setTimeout(() => {
            this.hoverTimer = 0;
            if (this.hoveredRow === row)
                this.game.boardHandler.jumpTowers(spots, Game.LOG_JUMP_HOVER_COUNT);
        }, Game.LOG_JUMP_HOVER_DELAY);
    }
    //the mouse leaving the window (no element under it any more): pointerover never fires for that
    onPointerOut(event) {
        if (event.pointerType !== 'mouse' || event.relatedTarget || !this.hoveredRow)
            return;
        this.hoveredRow = null;
        this.stopHoverTimer();
    }
    stopHoverTimer() {
        if (this.hoverTimer)
            window.clearTimeout(this.hoverTimer);
        this.hoverTimer = 0;
    }
    //a tap on a row with spots: the mobile table log closes first, then its towers jump
    async onClick(event) {
        if (this.lastPointerType === 'mouse')
            return; //a mouse makes them jump on hover
        const row = LogHighlightHandler.getLogRow(event.target);
        if (row && this.tapHintAnimated)
            this.markTapHintSeen(); //any log row, even one with nothing to show
        const spots = row ? LogHighlightHandler.getRowSpots(row) : [];
        if (spots.length === 0)
            return;
        this.hoveredRow = null;
        this.stopHoverTimer();
        const tapID = ++this.tapID;
        const logWindow = this.closeMobileLog(row);
        if (logWindow)
            await this.waitForLogClosed(logWindow);
        if (tapID === this.tapID)
            this.game.boardHandler.jumpTowers(spots, Game.LOG_JUMP_TAP_COUNT);
    }
    /**
     * On a phone, BGA shows the table log in a chat window of #chatbar (its rows in #chatwindowlogs_zone_<window id>), opened
     * from its floating button; a tapped row collapses that window the way its own control does, so the same button opens it
     * again: BGA's collapseChatWindow(window id) when gameui has it, else a click on the window's own collapse control. Neither
     * is in bga-framework.d.ts, so both are looked up first and nothing happens without them (a warning, once, in the console).
     * Returns the window's element in #chatbar (to wait for its closing), null when nothing was collapsed: the desktop log
     * (#logs) and the replay log never collapse
     */
    closeMobileLog(row) {
        const zone = row.closest('[id^="chatwindowlogs_zone_"]');
        const chatBar = zone?.closest('#chatbar');
        if (!zone || !chatBar)
            return null;
        let logWindow = zone;
        while (logWindow.parentElement && logWindow.parentElement !== chatBar)
            logWindow = logWindow.parentElement;
        const windowID = zone.id.substring('chatwindowlogs_zone_'.length);
        try {
            const gameui = this.game.bga.gameui;
            if (typeof gameui.collapseChatWindow === 'function') {
                gameui.collapseChatWindow.call(gameui, windowID);
                return logWindow;
            }
            const collapseControl = document.getElementById('chatwindowcollapse_' + windowID);
            if (collapseControl) {
                collapseControl.click();
                return logWindow;
            }
        }
        catch (error) {
            console.error('LogHighlightHandler: could not collapse the table log', error);
            return null;
        }
        if (!this.warnedLogClose) {
            this.warnedLogClose = true;
            const ancestors = [];
            for (let node = zone; node && node !== chatBar; node = node.parentElement)
                ancestors.push(node.id ? `#${node.id}` : `.${Array.from(node.classList).join('.')}`);
            console.warn(`LogHighlightHandler: no way found to collapse the table log window "${windowID}" (no gameui.collapseChatWindow, no #chatwindowcollapse_${windowID}). Its ancestors: ${ancestors.join(' < ')}`);
        }
        return null;
    }
    /**
     * Resolves once the collapsed log window has finished closing, so the jump plays on a visible board: every CSS animation or
     * transition running in #chatbar has finished (the Web Animations API sees both), then the window's box and opacity have held
     * still for LOG_CLOSE_STABLE_FRAMES frames (a close driven by script, which no CSS animation shows). Never longer than
     * LOG_CLOSE_MAX_WAIT
     */
    async waitForLogClosed(logWindow) {
        const deadline = performance.now() + Game.LOG_CLOSE_MAX_WAIT;
        const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
        await nextFrame(); //the collapse's styles apply, its transitions start
        const chatBar = document.getElementById('chatbar');
        const running = document.getAnimations().filter(animation => {
            const target = animation.effect?.target;
            //not a log row's own (the pressed row springing back: Game.scss), which has nothing to do with the window closing
            return animation.playState === 'running' && target instanceof Element && !!chatBar?.contains(target) && !target.closest('.a-game-log');
        });
        if (running.length > 0)
            await Promise.race([Promise.all(running.map(animation => animation.finished.catch(() => undefined))), this.game.bga.gameui.wait(Math.max(0, deadline - performance.now()))]);
        let lastLook = '';
        let stableFrames = 0;
        while (stableFrames < LogHighlightHandler.LOG_CLOSE_STABLE_FRAMES && performance.now() < deadline) {
            const rect = logWindow.getBoundingClientRect();
            const look = `${Math.round(rect.left)},${Math.round(rect.top)},${Math.round(rect.width)},${Math.round(rect.height)},${getComputedStyle(logWindow).opacity}`;
            stableFrames = (look === lastLook) ? stableFrames + 1 : 0;
            lastLook = look;
            await nextFrame();
        }
    }
    //the game log row (one of ours: .a-game-log, LogMutationObserver) the event happened in, null outside every log row
    static getLogRow(target) {
        return (target instanceof Element) ? target.closest('.a-game-log') : null;
    }
    //the spots a row touched, from its data-log-spots ("x,y;x,y"); none for a row without (a pass, the game end) or a value
    //that doesn't read as whole numbers
    static getRowSpots(row) {
        const value = row.querySelector('[data-log-spots]')?.getAttribute('data-log-spots') ?? '';
        const spots = [];
        for (const spotText of value.split(';')) {
            const match = spotText.trim().match(/^(-?\d+),(-?\d+)$/);
            if (match)
                spots.push({ x: parseInt(match[1]), y: parseInt(match[2]) });
        }
        return spots;
    }
}
LogHighlightHandler.TAP_HINT_STORAGE_KEY = 'nexo.logTapHintSeen';
LogHighlightHandler.LOG_CLOSE_STABLE_FRAMES = 3;

/**
 *------
 * BGA framework: Gregory Isabelli & Emmanuel Colin & BoardGameArena
 * Nexo implementation : © Doruk Kicikoglu <doruk.kicikoglu@gmail.com>
 *
 * This code has been produced on the BGA studio platform for use on http://boardgamearena.com.
 * See http://en.boardgamearena.com/#!doc/Studio for more information.
 * -----
 *
 * ScoreHighlightHandler.ts
 */
/**
 * [BGA] The board's top edge shows what the scores count, on the saved board: three zones (getZones), the scoreboard (both
 * players' largest areas) and each player's side (.top-bar-player: their avatar, reserve and the band up to the scoreboard; that
 * player's area alone, the side mapped to its player by Game.getTopBarSide). The zone's areas stay as they are (one each: the
 * top-left of areas tied for largest), every other tower dims and every placement ring hides (BoardHandler.showScoringTowers,
 * Game.scss: .nexo-score-highlight). With towers drafted, the draft steps aside while it shows (PlaceTowers.hasDraftToHide,
 * html.nexo-saved-board-view: the board, the status bar's icons and the scoreboard as if nothing were drafted) and comes back
 * exactly as it was when it clears; "Confirm anyway?" closes. The highlighted towers hop once as it starts and on every switch to
 * another zone (the log rows' hop, BoardHandler.hopScoringTowers; none with reduced motion), stopped at once if it clears mid-hop.
 * A mouse or a pen (pointerType not 'touch') shows a zone once it has rested Game.SCORE_HIGHLIGHT_HOVER_DELAY on the zones (a pointer
 * just passing over shows nothing; onPointerEnter) and, once shown, switches at once as it moves into another:
 * leaving a zone for another (pointerleave's relatedTarget) clears nothing, so the saved view never flickers; leaving for
 * anywhere else clears it, so a click on the board always finds the draft back.
 * A touch never hovers. A tap on a zone, of any length (a touch pointerdown then pointerup within TAP_MOVE_TOLERANCE, not a click,
 * which a long hold may never send; no context menu there), toggles it, or switches to it from another. On a touch-only device a
 * player's side also opens their touch tooltip under it (TooltipHandler.showTouchTooltip: their reserve's text, and the PASSED
 * stamp's while it shows), which follows the highlight (switched with it, none for the scoreboard, closed with it). A touch
 * starting outside every zone clears it all at once: on the tooltip, that is all; on the board's column (#nexo-board-column: the
 * board and its top edge outside the zones) its click is swallowed too, since the board on screen was not the draft; anywhere
 * else (the log) the tap goes through.
 * A confirmed turn clears it as its towers start to fly (BoardHandler.applyPlacements) and nothing shows until they have landed;
 * entering or leaving PlaceTowers clears it too (a new turn, a turn ended by its timer or a zombie), the draft back first.
 * Once the game is over (disable: from EndGameScoringHandler, live or after a reload, and GameEnd) no highlight shows any more:
 * the end-game display already shows every largest group, and nothing here touches its classes. A side's tap on a touch-only
 * device still opens its touch tooltip alone (no highlight, no hop), closed the same ways
 */
class ScoreHighlightHandler {
    constructor(game) {
        this.game = game;
        this.zones = [];
        this.shown = null; //the zone whose highlight shows
        this.tooltipZone = null; //the side whose touch tooltip is open (with its highlight, or alone once the game is over)
        this.highlightOff = false; //the game is over (disable)
        this.tapStart = null; //a touch on a zone, until it lifts
        this.swallowBoardClick = false; //a touch on the board's column cleared the highlight: its click does nothing else
        this.hoverTimer = 0; //a mouse or pen's wait before the highlight starts (Game.SCORE_HIGHLIGHT_HOVER_DELAY), 0 when none
        this.hoverZone = null; //the zone the pointer is in while it waits: the one shown when the wait ends
        this.zones = this.getZones();
        if (this.zones.length === 0)
            return;
        for (const zone of this.zones) {
            zone.element.addEventListener('pointerenter', (event) => this.onPointerEnter(event, zone), { passive: true });
            zone.element.addEventListener('pointerleave', (event) => this.onPointerLeave(event), { passive: true });
            zone.element.addEventListener('contextmenu', (event) => event.preventDefault()); //a long touch is a tap here: no browser menu
        }
        document.addEventListener('pointerdown', (event) => this.onDocumentPointerDown(event), { capture: true, passive: true });
        document.addEventListener('pointerup', (event) => this.onDocumentPointerUp(event), { capture: true, passive: true });
        document.addEventListener('pointercancel', () => { this.tapStart = null; }, { capture: true, passive: true }); //the browser took the touch over to scroll
        document.addEventListener('click', (event) => this.onDocumentClick(event), { capture: true }); //capture: before any listener on the board
    }
    //the scoreboard (both players) and each player's side (that player alone, whichever side Game.getTopBarSide put them on)
    getZones() {
        const playerIDs = Object.keys(this.game.players).map(Number);
        const zones = [];
        const scoreboard = document.querySelector('#nexo-top-bar .top-bar-scoreboard');
        if (scoreboard)
            zones.push({ key: 'scoreboard', element: scoreboard, playerIDs: playerIDs });
        for (const side of ['left', 'right']) {
            const sideElement = document.querySelector(`#nexo-top-bar .top-bar-player[data-side="${side}"]`);
            const sidePlayerIDs = playerIDs.filter(player_id => this.game.getTopBarSide(player_id) === side);
            if (sideElement && sidePlayerIDs.length > 0)
                zones.push({ key: side, element: sideElement, playerIDs: sidePlayerIDs });
        }
        return zones;
    }
    getZoneAt(target) {
        return (target instanceof Node) ? (this.zones.find(zone => zone.element.contains(target)) ?? null) : null;
    }
    isGameOver() { return this.highlightOff || this.game.isGameOver(); }
    //the game is over: the end-game display takes over, so no highlight shows any more, for good (live, or from setup after a
    //reload); a side's touch tooltip still opens on its own
    disable() {
        this.clear();
        this.highlightOff = true;
    }
    //the highlight and the touch tooltip, both gone, and a hover still waiting to start it: every way it ends (leaving the zones, the
    //turn changing, towers starting to fly, the game's end) goes through here
    clear() {
        this.cancelHover();
        this.shown = null;
        this.dimTopBarSides(null);
        this.tooltipZone = null;
        this.game.tooltipHandler?.hideTouchTooltip();
        this.game.boardHandler?.clearScoringTowers();
    }
    //[BGA] a mouse or pen: with a highlight showing, a switch at once; with none, it starts only after resting
    //Game.SCORE_HIGHLIGHT_HOVER_DELAY on the zones, on the zone the pointer is in by then (moving to another one meanwhile keeps the
    //wait running), so a pointer just passing over shows nothing
    onPointerEnter(event, zone) {
        if (event.pointerType === 'touch')
            return;
        if (this.shown) {
            this.show(zone);
            return;
        }
        this.hoverZone = zone;
        if (!this.hoverTimer)
            this.hoverTimer = window.setTimeout(() => {
                const hoverZone = this.hoverZone;
                this.hoverTimer = 0;
                this.hoverZone = null;
                if (hoverZone)
                    this.show(hoverZone);
            }, Game.SCORE_HIGHLIGHT_HOVER_DELAY);
    }
    //into another zone: its pointerenter switches, or takes over the wait (this one comes first), so nothing clears in between.
    //Anywhere else: the highlight goes at once, and a wait is cancelled
    onPointerLeave(event) {
        if (event.pointerType === 'touch' || this.getZoneAt(event.relatedTarget))
            return;
        this.clear();
    }
    cancelHover() {
        window.clearTimeout(this.hoverTimer);
        this.hoverTimer = 0;
        this.hoverZone = null;
    }
    onDocumentPointerDown(event) {
        this.swallowBoardClick = false;
        this.tapStart = null;
        if (event.pointerType !== 'touch')
            return;
        const zone = this.getZoneAt(event.target);
        if (zone) { //a tap starting on a zone: decided when it lifts (onDocumentPointerUp)
            this.tapStart = { zone, pointerId: event.pointerId, x: event.clientX, y: event.clientY };
            return;
        }
        if (!this.shown && !this.tooltipZone)
            return;
        this.swallowBoardClick = !this.game.tooltipHandler?.isInTouchTooltip(event.target) && !!event.target?.closest?.('#nexo-board-column');
        this.clear();
    }
    //a tap on a zone, of any length: lifted where it started (a finger that moved is scrolling)
    onDocumentPointerUp(event) {
        const tapStart = this.tapStart;
        this.tapStart = null;
        if (!tapStart || event.pointerId !== tapStart.pointerId || Math.hypot(event.clientX - tapStart.x, event.clientY - tapStart.y) > ScoreHighlightHandler.TAP_MOVE_TOLERANCE)
            return;
        this.onTap(tapStart.zone);
    }
    //the same zone again: everything off. Another zone: its highlight (a switch: no clear in between, so the saved view stays) and,
    //for a side on a touch-only device, its touch tooltip; the scoreboard closes the tooltip. Once the game is over, a side's
    //tooltip alone
    onTap(zone) {
        if ((this.shown ?? this.tooltipZone) === zone) {
            this.clear();
            return;
        }
        const gameOver = this.isGameOver();
        if (!gameOver)
            this.show(zone);
        const isSide = zone.key !== 'scoreboard';
        const withTooltip = isSide && !!this.game.tooltipHandler?.isTouchOnly() && (gameOver || this.shown === zone);
        if (withTooltip) {
            this.tooltipZone = zone;
            this.game.tooltipHandler.showTouchTooltip(zone.playerIDs[0], zone.element);
        }
        else {
            this.tooltipZone = null;
            this.game.tooltipHandler?.hideTouchTooltip();
        }
    }
    //the click of a touch that ended the highlight on the board's column: it only ended the highlight (no draft, no undo, no confirm)
    onDocumentClick(event) {
        if (!this.swallowBoardClick)
            return;
        this.swallowBoardClick = false;
        if (event.target?.closest?.('#nexo-board-column')) {
            event.preventDefault();
            event.stopImmediatePropagation();
        }
    }
    //[BGA] a player's side shown alone dims the other side of the top edge too (their avatar, reserve and its count and PASSED
    //stamp, and their score), like the board's dimmed towers (Game.scss: .score-highlight-dimmed, a filter only, so clicks and
    //the touch tooltip are untouched); the scoreboard dims nothing, nor does no zone. A switch moves the class, so both fade
    dimTopBarSides(zone) {
        const dimmedSide = (zone && zone.key !== 'scoreboard') ? (zone.key === 'left' ? 'right' : 'left') : null;
        for (const side of ['left', 'right']) {
            const dim = side === dimmedSide;
            document.querySelector(`#nexo-top-bar .top-bar-player[data-side="${side}"]`)?.classList.toggle('score-highlight-dimmed', dim);
            document.querySelector(`#nexo-top-bar .top-bar-score[data-side="${side}"]`)?.classList.toggle('score-highlight-dimmed', dim);
        }
    }
    //a zone's highlight, from nothing or switching from another zone: a new start either way, so its towers hop once
    show(zone) {
        if (this.isGameOver()) { //never expected: disable came first
            this.disable();
            return;
        }
        if (this.shown === zone || this.game.boardHandler.isApplyingPlacements())
            return;
        const hideDraft = this.game.placeTowers?.hasDraftToHide() ?? false;
        if (!this.game.boardHandler.showScoringTowers(zone.playerIDs, hideDraft))
            return;
        this.shown = zone;
        this.dimTopBarSides(zone);
        this.game.boardHandler.hopScoringTowers(); //once per start or switch: never again while it stays on
        if (hideDraft)
            this.game.confirmPopover.close(); //a question about the draft, which is hidden: the confirm button asks again
    }
}
ScoreHighlightHandler.TAP_MOVE_TOLERANCE = 10; //px: a finger moving further is scrolling, not tapping

/**
 *------
 * BGA framework: Gregory Isabelli & Emmanuel Colin & BoardGameArena
 * Nexo implementation : © Doruk Kicikoglu <doruk.kicikoglu@gmail.com>
 *
 * This code has been produced on the BGA studio platform for use on http://boardgamearena.com.
 * See http://en.boardgamearena.com/#!doc/Studio for more information.
 * -----
 *
 * TooltipHandler.ts
 */
/**
 * BGA's default tooltips (addTooltip) on the player boards. Tooltips only reach elements already on the page, with an id.
 * [BGA] The reserve stacks and the PASSED stamp on the board's top edge lie in a player's zone of the scoring highlight
 * (ScoreHighlightHandler), where a tap toggles it. A tap also fires a synthetic hover, which would open their BGA tooltip (heavy on
 * a phone) over the board too, so on touch-only devices ((hover: none), TOUCH_ONLY_QUERY, swapped live when it changes) they get
 * no BGA tooltip: the tap on that player's zone opens our own touch tooltip instead (showTouchTooltip), with the same text
 * (getTouchTooltipHTML: the reserve's HTML kept current by updateReserveTooltip, the PASSED stamp's getPassedStampText while
 * the stamp shows), in BGA's own tooltip classes, so it looks like the desktop tooltip. Desktop (a pointer that hovers) keeps
 * BGA's tooltips
 */
class TooltipHandler {
    constructor(game) {
        this.game = game;
        this.touchOnly = window.matchMedia(TooltipHandler.TOUCH_ONLY_QUERY).matches;
        this.reserveTooltipHTML = {}; //each player's reserve text, kept current even while no BGA tooltip shows it
        this.touchTooltip = null;
        this.touchTooltipSide = null; //the open touch tooltip's player side, which it sits under
        this.touchTooltipFrame = 0;
        this.viewportChangeListener = () => this.scheduleTouchTooltipPlacement();
        this.addTooltipsToBoards();
        window.matchMedia(TooltipHandler.TOUCH_ONLY_QUERY).addEventListener('change', (event) => this.syncTouchOnly(event.matches));
    }
    isTouchOnly() { return this.touchOnly; }
    addTooltipsToBoards() {
        for (const player_id in this.game.players) {
            this.updateReserveTooltip(parseInt(player_id), this.game.players[player_id].getReserve());
            this.addTopEdgeTooltips(parseInt(player_id));
            //BGA's score: the largest group
            const scoreElement = document.getElementById('player_score_' + player_id);
            if (scoreElement)
                this.game.bga.gameui.addTooltip(scoreElement.id, _('Score: the number of towers in your largest area of orthogonally connected towers'), '', TooltipHandler.TOOLTIP_DELAY);
        }
    }
    //the one text of the PASSED stamp, BGA's tooltip on desktop and the touch tooltip alike
    static getPassedStampText() { return _('No valid move on the last turn: passed automatically. Back in the game as soon as a move is possible.'); }
    //the reserve and PASSED stamp BGA tooltips on the board's top edge, none on touch-only devices (the touch tooltip shows them there)
    addTopEdgeTooltips(playerID) {
        if (this.touchOnly)
            return;
        this.game.bga.gameui.addTooltipHtml('reserve-stacks-' + playerID, this.reserveTooltipHTML[playerID] ?? '', TooltipHandler.TOOLTIP_DELAY);
        this.game.bga.gameui.addTooltip('passed-stamp-' + playerID, TooltipHandler.getPassedStampText(), '', TooltipHandler.TOOLTIP_DELAY);
    }
    //the device can now hover, or no longer can: BGA's tooltips or the touch tooltip on the board's top edge, whichever fits
    syncTouchOnly(touchOnly) {
        if (touchOnly === this.touchOnly)
            return;
        this.touchOnly = touchOnly;
        this.hideTouchTooltip();
        for (const player_id in this.game.players) {
            if (touchOnly) {
                this.game.bga.gameui.removeTooltip('reserve-stacks-' + player_id);
                this.game.bga.gameui.removeTooltip('passed-stamp-' + player_id);
            }
            else
                this.addTopEdgeTooltips(parseInt(player_id));
        }
    }
    //the reserve stacks: the exact number of discs left, kept current by PlayerHandler on every change (adding a tooltip to the
    //same id again replaces it, like Riviera's updateDieTooltip). The touch tooltip reads the same HTML
    updateReserveTooltip(playerID, reserve) {
        const countText = (reserve === 1) ? _('1 disc left') : _('${count} discs left').replace('${count}', reserve.toString());
        this.reserveTooltipHTML[playerID] = `<b>${countText}</b><br>${_('Discs in reserve. Discs of a replaced tower come back here.')}`;
        if (!this.touchOnly)
            this.game.bga.gameui.addTooltipHtml('reserve-stacks-' + playerID, this.reserveTooltipHTML[playerID], TooltipHandler.TOOLTIP_DELAY);
        if (this.touchTooltip?.playerID === playerID)
            this.fillTouchTooltip(); //never expected (a reserve changes with a turn, which closes it), but never stale
    }
    //[BGA] the touch tooltip's text: the reserve's, then the PASSED stamp's while that stamp shows (the desktop's two tooltips, in one)
    getTouchTooltipHTML(playerID) {
        const passedHTML = this.game.players[playerID]?.isPassedStampShown() ? `<div class="touch-tooltip-passed">${TooltipHandler.getPassedStampText()}</div>` : '';
        return (this.reserveTooltipHTML[playerID] ?? '') + passedHTML;
    }
    /**
     * [BGA] The touch tooltip of a player's zone (ScoreHighlightHandler, touch-only devices): one at a time, in <body>, position fixed,
     * outside BGA's mobile scaling (real screen px, like BGA's own tooltips), in BGA's tooltip classes (dijitTooltip,
     * dijitTooltipBelow, dijitTooltipConnector, dijitTooltipContainer), so it takes BGA's look, dark mode included. Always just
     * under that player's side of the board's top edge (sideElement), its arrow pointing up at the centre of their reserve,
     * shifted sideways only to stay inside the board's width (the arrow staying on the reserve); placed again on scroll and resize
     */
    showTouchTooltip(playerID, sideElement) {
        this.hideTouchTooltip();
        const element = document.createElement('div');
        element.className = 'nexo-touch-tooltip dijitTooltip dijitTooltipBelow';
        element.setAttribute('role', 'tooltip');
        element.innerHTML = '<div class="dijitTooltipConnector"></div><div class="dijitTooltipContainer dijitTooltipContents"></div>';
        element.style.visibility = 'hidden'; //measured once filled, then shown in place
        document.body.appendChild(element);
        this.touchTooltip = { element, playerID };
        this.touchTooltipSide = sideElement;
        this.fillTouchTooltip();
        this.placeTouchTooltip();
        element.style.visibility = '';
        window.addEventListener('scroll', this.viewportChangeListener, true); //capture: any scrolling ancestor, not only the page
        window.addEventListener('resize', this.viewportChangeListener);
    }
    hideTouchTooltip() {
        if (!this.touchTooltip)
            return;
        if (this.touchTooltipFrame) {
            cancelAnimationFrame(this.touchTooltipFrame);
            this.touchTooltipFrame = 0;
        }
        window.removeEventListener('scroll', this.viewportChangeListener, true);
        window.removeEventListener('resize', this.viewportChangeListener);
        this.touchTooltip.element.remove();
        this.touchTooltip = null;
        this.touchTooltipSide = null;
    }
    isTouchTooltipOpen() { return !!this.touchTooltip; }
    isInTouchTooltip(target) { return !!this.touchTooltip && target instanceof Node && this.touchTooltip.element.contains(target); }
    fillTouchTooltip() {
        if (!this.touchTooltip)
            return;
        this.touchTooltip.element.querySelector('.dijitTooltipContainer').innerHTML = this.getTouchTooltipHTML(this.touchTooltip.playerID);
    }
    scheduleTouchTooltipPlacement() {
        if (!this.touchTooltip || this.touchTooltipFrame)
            return;
        this.touchTooltipFrame = requestAnimationFrame(() => {
            this.touchTooltipFrame = 0;
            this.placeTouchTooltip();
        });
    }
    //its top on the side's bottom edge (or the reserve count label's, when it reaches a little below it), its arrow over
    //the reserve's centre, shifted sideways only to stay inside the board's width
    placeTouchTooltip() {
        const element = this.touchTooltip?.element;
        const side = this.touchTooltipSide;
        const board = document.getElementById('nexo-board');
        if (!element || !side || !board)
            return;
        //the side and the board are in BGA's zoomed game area: screen px through Game.getScreenRect (WebKit's zoom bug), like the
        //tooltip's own left and top (position: fixed in <body>)
        const sideRect = Game.getScreenRect(side);
        const anchorRect = Game.getScreenRect(side.querySelector('.reserve-stacks') ?? side);
        const boardRect = Game.getScreenRect(board);
        const width = Game.getScreenRect(element).width;
        const anchorX = anchorRect.left + anchorRect.width / 2;
        const minLeft = boardRect.left + TooltipHandler.TOUCH_TOOLTIP_EDGE_MARGIN;
        const maxLeft = Math.max(minLeft, boardRect.right - TooltipHandler.TOUCH_TOOLTIP_EDGE_MARGIN - width);
        const left = Math.min(maxLeft, Math.max(minLeft, anchorX - width / 2));
        element.style.left = `${left}px`;
        const countLabel = side.querySelector('.reserve-count-label');
        const countLabelBottom = countLabel ? Game.getScreenRect(countLabel).bottom : 0;
        element.style.top = `${Math.max(sideRect.bottom, countLabelBottom)}px`;
        const connector = element.querySelector('.dijitTooltipConnector');
        const connectorWidth = Game.getScreenRect(connector).width;
        const arrowLeft = Math.min(width - TooltipHandler.TOUCH_TOOLTIP_ARROW_MARGIN - connectorWidth, Math.max(TooltipHandler.TOUCH_TOOLTIP_ARROW_MARGIN, anchorX - left - connectorWidth / 2));
        connector.style.left = `${arrowLeft}px`;
    }
}
TooltipHandler.TOOLTIP_DELAY = 400;
TooltipHandler.TOUCH_ONLY_QUERY = '(hover: none)';
TooltipHandler.TOUCH_TOOLTIP_EDGE_MARGIN = 6; //screen px kept between the touch tooltip and the board's left and right edges
TooltipHandler.TOUCH_TOOLTIP_ARROW_MARGIN = 8; //screen px kept between its arrow and its own corners

//the end of the game: each player's largest group(s) glow on the board (BoardHandler.highlightLargestGroups) and the scores
//are set to their final values. Live from EndScore's displayEndGameScoring, or from gamedatas after a reload
class EndGameScoringHandler {
    constructor(game) {
        this.game = game;
        this.displayed = false;
    }
    displayEndGameScore(endGameScoring) {
        this.displayed = true;
        this.game.scoreHighlightHandler?.disable(); //[BGA] the scoreboard's highlight is off for good: this display shows every largest group
        this.game.boardHandler.highlightLargestGroups(endGameScoring.groups);
        for (const player_id in endGameScoring.scores)
            this.game.players[player_id]?.setScore(endGameScoring.scores[player_id]);
        this.game.updatePassedStamps(); //the game is over: no PASSED stamp
    }
    isDisplayed() { return this.displayed; }
}

class PrefHandler {
    constructor(game, prefNameToIndex) {
        this.game = game;
        this.prefNameToIndex = { ...PrefHandler.DEFAULT_PREF_NAMES, ...prefNameToIndex };
        this.game.bga.userPreferences.onChange = (prefIndex, prefValue) => this.onGameUserPreferenceChanged(prefIndex, prefValue);
        for (const prefName in this.prefNameToIndex) {
            const prefIndex = this.prefNameToIndex[prefName];
            this.onGameUserPreferenceChanged(prefIndex, this.game.bga.userPreferences.get(prefIndex), true);
        }
    }
    //on page load (isInitialLoad) the state classes haven't received their args yet, so nothing is redrawn
    onGameUserPreferenceChanged(prefIndex, prefValue, isInitialLoad = false) {
        switch (prefIndex) {
            case this.prefNameToIndex.show_stack_heights:
                this.applyStackHeights(prefValue);
                break;
        }
    }
    //game specific functions
    //one class on <html>, so it reaches every tower: the board, the flying copies (in <body>) and the log rows. Any value other
    //than Disabled or Mobile only is Enabled (also a missing value, as for a spectator with no saved preference); the default is
    //Disabled. Mobile only sets its own class, which the CSS applies only without body.mobile_version (BGA's own switch), so it
    //follows BGA's layout changes (a resize across its breakpoint) with nothing to listen to here
    applyStackHeights(prefValue) {
        document.documentElement.classList.toggle('hide-stack-heights', prefValue == PrefHandler.STACK_HEIGHTS_DISABLED);
        document.documentElement.classList.toggle('hide-stack-heights-desktop', prefValue == PrefHandler.STACK_HEIGHTS_MOBILE_ONLY);
    }
}
//"Always show stack heights" (gamepreferences.jsonc, pref 100): the height number on top of every tower, 1 Enabled, 2 Disabled,
//3 Mobile only (Enabled in BGA's mobile layout, Disabled in its desktop layout)
PrefHandler.STACK_HEIGHTS_DISABLED = 2;
PrefHandler.STACK_HEIGHTS_MOBILE_ONLY = 3;
//Game.php $userPrefs, for gamedatas without pref_names: a replay starts from the gamedatas saved when its game began, so a
//game begun before a preference existed has no pref_names (or lacks the newer ones). Keep in sync with Game.php
PrefHandler.DEFAULT_PREF_NAMES = {
    show_stack_heights: 100,
};

/**
 *------
 * BGA framework: Gregory Isabelli & Emmanuel Colin & BoardGameArena
 * Nexo implementation : © Doruk Kicikoglu <doruk.kicikoglu@gmail.com>
 *
 * This code has been produced on the BGA studio platform for use on http://boardgamearena.com.
 * See http://en.boardgamearena.com/#!doc/Studio for more information.
 * -----
 *
 * BackgroundHandler.ts
 */
class BackgroundHandler {
    static getInstance() {
        return BackgroundHandler.instance ?? (BackgroundHandler.instance = new BackgroundHandler());
    }
    constructor() {
        this.maxScroll = 0; //px of scroll past which every layer is at its cap
        this.frame = 0;
        this.appliedOffset = -1; //the --nexo-parallax last written on the layers (-1: none yet), so a frame that changes nothing writes nothing
        this.stableWidth = 0; //the window's size at the last real resize (onResize)
        this.stableHeight = 0;
        this.lastRealResizeAt = -Infinity; //performance.now() of the last real resize (onResize), never an address bar's
        this.redDiscMeasurements = { buttons: 0, header: 0, start: null }; //the latest measured
        this.appliedRedDiscKey = ''; //the values set on body, as a string to compare
        this.redDiscPending = false; //measured while scrolled: set back at the page's top (update)
        this.layoutFrame = 0;
        this.observedBoard = null;
        this.layoutObserver = new ResizeObserver(() => this.scheduleRedDiscStart());
        this.layers = BackgroundHandler.LAYER_CLASSES.map(className => {
            const layer = document.createElement('div');
            layer.classList.add(className);
            return layer;
        });
        document.body.prepend(...this.layers); //first in <body>, in this order: under the whole page
        this.redDiscElement = this.layers[BackgroundHandler.LAYER_CLASSES.indexOf('background-red-disc')];
        this.stableWidth = document.documentElement.clientWidth;
        this.stableHeight = document.documentElement.clientHeight;
        this.readParallaxSettings();
        this.refreshRedDiscPath(true);
        //the settings change with the window's width (the mobile breakpoint) and prefers-reduced-motion: read them again then,
        //never while scrolling
        window.addEventListener('resize', () => this.onResize());
        window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => { this.readParallaxSettings(); this.refreshRedDiscPath(true); this.scheduleUpdate(); });
        window.addEventListener('scroll', () => this.scheduleUpdate(), { passive: true });
        //measure BGA's floating buttons again while its page settles (the first frame after setup: the board exists and has its
        //size), and whenever its chat bubbles come and go in #chatbar (direct children only: on mobile the table log fills the
        //chat windows inside it), which resizes nothing. The red disc's start follows the board's size and place: a ResizeObserver
        //on the board (once it exists) and on body (the page above it settling)
        const remeasure = () => this.refreshRedDiscPath(false);
        requestAnimationFrame(remeasure);
        for (const delay of BackgroundHandler.FLOATING_BUTTONS_REMEASURE_DELAYS)
            setTimeout(remeasure, delay);
        if (document.readyState !== 'complete')
            window.addEventListener('load', remeasure, { once: true });
        document.fonts?.ready.then(remeasure);
        const chatBar = document.getElementById('chatbar');
        if (chatBar)
            new MutationObserver(remeasure).observe(chatBar, { childList: true, attributes: true, attributeFilter: ['style', 'class'] });
        this.layoutObserver.observe(document.body);
        this.update();
    }
    //the window's height, held through a mobile browser's address bar showing or hiding: for anything measured from the
    //window's bottom that must not move then (BoardHandler.measureForBackgroundDisc)
    getStableViewportHeight() {
        return this.stableHeight;
    }
    //when the window last really changed size (a new width, a rotation, the height by more than an address bar), in
    //performance.now() time; -Infinity before any. BoardHandler opens a settle window for the board's mobile fit then
    getLastRealResizeAt() {
        return this.lastRealResizeAt;
    }
    //a real resize (the width changed, a rotation, or the height by more than an address bar) measures everything again and
    //applies it at once: the layout moves then anyway. An address bar showing or hiding changes nothing
    onResize() {
        const width = document.documentElement.clientWidth;
        const height = document.documentElement.clientHeight;
        if (width === this.stableWidth && Math.abs(height - this.stableHeight) <= BackgroundHandler.ADDRESS_BAR_MAX_HEIGHT)
            return;
        this.stableWidth = width;
        this.stableHeight = height;
        this.lastRealResizeAt = performance.now();
        this.readParallaxSettings();
        this.refreshRedDiscPath(true);
        this.scheduleUpdate();
    }
    //the scroll offset where the slowest layer reaches its cap (0 when nothing moves: prefers-reduced-motion sets the ratios to 0)
    readParallaxSettings() {
        const rootStyle = getComputedStyle(document.documentElement);
        this.maxScroll = 0;
        for (const layer of BackgroundHandler.PARALLAX_LAYERS) {
            const ratio = parseFloat(rootStyle.getPropertyValue(`--bg-parallax-${layer}-ratio`));
            const cap = parseFloat(rootStyle.getPropertyValue(`--bg-parallax-${layer}-cap`));
            if (ratio > 0 && cap > 0)
                this.maxScroll = Math.max(this.maxScroll, Math.ceil(cap / ratio));
        }
        //the red disc's growth and rise have their own end; with prefers-reduced-motion they are held at their end, nothing to follow
        const progressScroll = parseFloat(rootStyle.getPropertyValue('--bg-parallax-red-disc-progress-scroll'));
        if (progressScroll > 0 && rootStyle.getPropertyValue('--bg-parallax-still').trim() !== '1')
            this.maxScroll = Math.max(this.maxScroll, Math.ceil(progressScroll));
    }
    //measures what sets the red disc's path (BGA's floating buttons and fixed header, unless scanButtons is false: the start alone,
    //for a layout change, without the corner's hit-test) and sets it, at once if applyNow or the page is at its top (the path is
    //multiplied by the scroll's progress, 0 there, and the disc is behind the board then, so a new value can't show); otherwise it
    //waits for the top (update), so the disc never jumps mid-scroll
    refreshRedDiscPath(applyNow, scanButtons = true) {
        if (scanButtons) {
            this.redDiscMeasurements.buttons = this.measureFloatingButtons();
            this.redDiscMeasurements.header = this.measureFixedHeader();
        }
        this.redDiscMeasurements.start = this.measureRedDiscStart();
        if (JSON.stringify(this.redDiscMeasurements) === this.appliedRedDiscKey) {
            this.redDiscPending = false;
            return;
        }
        if (applyNow || window.scrollY <= 0)
            this.applyRedDiscMeasurements();
        else
            this.redDiscPending = true;
    }
    applyRedDiscMeasurements() {
        const { buttons, header, start } = this.redDiscMeasurements;
        this.appliedRedDiscKey = JSON.stringify(this.redDiscMeasurements);
        this.redDiscPending = false;
        const bodyStyle = document.body.style;
        bodyStyle.setProperty(BackgroundHandler.FLOATING_BUTTONS_PROPERTY, buttons + 'px');
        bodyStyle.setProperty(BackgroundHandler.FIXED_HEADER_PROPERTY, header + 'px');
        if (start) {
            bodyStyle.setProperty(BackgroundHandler.RED_DISC_START_RIGHT_PROPERTY, start.right + 'px');
            bodyStyle.setProperty(BackgroundHandler.RED_DISC_START_BOTTOM_PROPERTY, start.bottom + 'px');
        }
        else { //desktop, or no board: Game.scss starts the disc at its own place
            bodyStyle.removeProperty(BackgroundHandler.RED_DISC_START_RIGHT_PROPERTY);
            bodyStyle.removeProperty(BackgroundHandler.RED_DISC_START_BOTTOM_PROPERTY);
        }
    }
    //a layout change (the board's size or place, the page above it): the start again, once per frame
    scheduleRedDiscStart() {
        cancelAnimationFrame(this.layoutFrame);
        this.layoutFrame = requestAnimationFrame(() => this.refreshRedDiscPath(false, false));
    }
    /**
     * Under Game.scss's mobile breakpoint, where the red disc starts, at the page's top: its centre from the window's right and
     * bottom edges, px, so that its whole image at its starting scale (--bg-parallax-red-disc-min-scale), shadow included
     * (--bg-red-disc-footprint-*-share), sits --bg-red-disc-start-margin inside the board's bottom-right corner, hidden behind it
     * (the board is opaque and over the disc). The board is measured with Game.getScreenRect() plus scrollY, so where it is with
     * the page at its top, even if measured while scrolled; a corner past the window's right or bottom edge is taken at that edge
     * instead (the board still covers it there). The disc's size is its box's, which is its full size (offsetWidth / offsetHeight
     * ignore its transform). Null on desktop, without a board, or while the disc is hidden: Game.scss then starts it at its own
     * place. Never called from the scroll handler
     */
    measureRedDiscStart() {
        const root = document.documentElement;
        const rootStyle = getComputedStyle(root);
        if (rootStyle.getPropertyValue('--bg-parallax-red-disc-rises').trim() !== '1')
            return null;
        const board = document.getElementById('nexo-board');
        if (!board)
            return null;
        if (this.observedBoard !== board) {
            this.observedBoard = board;
            this.layoutObserver.observe(board);
        }
        const width = this.redDiscElement.offsetWidth;
        const height = this.redDiscElement.offsetHeight;
        if (!(width > 0 && height > 0))
            return null;
        const read = (property) => parseFloat(rootStyle.getPropertyValue(property));
        const scale = read('--bg-parallax-red-disc-min-scale');
        const margin = read('--bg-red-disc-start-margin');
        const reachRight = (read('--bg-red-disc-footprint-right-share') - read('--bg-red-disc-center-x-share')) * width * scale; //from the centre
        const reachDown = (read('--bg-red-disc-footprint-bottom-share') - read('--bg-red-disc-center-y-share')) * height * scale;
        const viewportWidth = root.clientWidth;
        const viewportHeight = this.stableHeight;
        const boardRect = Game.getScreenRect(board);
        const cornerX = Math.min(boardRect.right, viewportWidth);
        const cornerY = Math.min(boardRect.bottom + window.scrollY, viewportHeight); //with the page at its top
        return {
            right: Math.round(viewportWidth - (cornerX - margin - reachRight)),
            bottom: Math.round(viewportHeight - (cornerY - margin - reachDown)),
        };
    }
    //under Game.scss's mobile breakpoint, how far from the window's top BGA's header reaches once the page scrolls (the red disc's
    //rise stays under it): the status bar (#page-title), which pins to the window's top, plus the top bar (#topbar) when it is fixed
    //too (ConfirmPopover's check). Their heights, not where they are now: at the page's top the status bar is still in the flow
    measureFixedHeader() {
        if (getComputedStyle(document.documentElement).getPropertyValue('--bg-parallax-red-disc-rises').trim() !== '1')
            return 0;
        const statusBar = document.getElementById('page-title');
        const topBar = document.getElementById('topbar');
        const statusBarHeight = statusBar ? Game.getScreenRect(statusBar).height : 0;
        const topBarHeight = topBar && getComputedStyle(topBar).position === 'fixed' ? Game.getScreenRect(topBar).height : 0;
        return Math.round(statusBarHeight + topBarHeight);
    }
    /**
     * Under Game.scss's mobile breakpoint (--bg-parallax-red-disc-rises), how high BGA's floating round buttons in the window's
     * bottom-right corner (the replay / history and chat bubbles) reach: screen px from the window's bottom edge to their top, so
     * their bottom offset and the safe-area inset are counted. 0 when there are none, or on desktop. BGA's markup for them is
     * not ours to rely on, so this hit-tests the corner (FLOATING_BUTTONS_SCAN_*) with elementsFromPoint, which lists every
     * element at a point, not only the topmost: the buttons are found even under BGA's loading screen, which covers the page
     * during setup (elementFromPoint only found that, and the first scroll's address bar resize then corrected it, mid-scroll).
     * It takes the highest top among the elements fixed in place (themselves or an ancestor position: fixed) that are no taller
     * than FLOATING_BUTTONS_MAX_HEIGHT_SHARE of the window, inside a fixed element no taller either (not the loading screen, not
     * an open chat window). Our own layers take no clicks, so they are never listed
     */
    measureFloatingButtons() {
        const root = document.documentElement;
        if (getComputedStyle(root).getPropertyValue('--bg-parallax-red-disc-rises').trim() !== '1')
            return 0;
        const width = root.clientWidth;
        const height = root.clientHeight;
        const maxHeight = height * BackgroundHandler.FLOATING_BUTTONS_MAX_HEIGHT_SHARE;
        const rects = new Map();
        const getRect = (element) => {
            if (!rects.has(element))
                rects.set(element, Game.getScreenRect(element));
            return rects.get(element);
        };
        const fixedRoots = new Map(); //each element's nearest position: fixed ancestor (or itself), null if none
        const getFixedRoot = (element) => {
            if (fixedRoots.has(element))
                return fixedRoots.get(element);
            const fixedRoot = element === document.body || element === root ? null
                : getComputedStyle(element).position === 'fixed' ? element
                    : element.parentElement ? getFixedRoot(element.parentElement) : null;
            fixedRoots.set(element, fixedRoot);
            return fixedRoot;
        };
        let top = height;
        const step = BackgroundHandler.FLOATING_BUTTONS_SCAN_STEP;
        for (let y = height - 1; y >= height * (1 - BackgroundHandler.FLOATING_BUTTONS_SCAN_HEIGHT_SHARE); y -= step) {
            for (let x = width - 1; x >= width * (1 - BackgroundHandler.FLOATING_BUTTONS_SCAN_WIDTH_SHARE); x -= step) {
                for (const element of document.elementsFromPoint(x, y)) {
                    const fixedRoot = getFixedRoot(element);
                    if (!fixedRoot || getRect(fixedRoot).height > maxHeight)
                        continue;
                    const rect = getRect(element);
                    if (rect.height > 0 && rect.height <= maxHeight)
                        top = Math.min(top, rect.top);
                }
            }
        }
        return Math.round(Math.max(0, height - top));
    }
    //one update per frame, whatever the number of scroll events (the listener is passive and only asks for a frame); the scroll
    //offset is read in the frame, not in the handler
    scheduleUpdate() {
        if (this.frame)
            return;
        this.frame = requestAnimationFrame(() => {
            this.frame = 0;
            this.update();
        });
    }
    //one read (scrollY, first, before any write, so it never forces a layout of ours) then only writes: no style or size is read here
    update() {
        const scrollY = window.scrollY;
        const offset = Math.round(Math.min(Math.max(scrollY, 0), this.maxScroll)); //never negative (iOS's bounce at the top)
        if (offset !== this.appliedOffset) {
            this.appliedOffset = offset;
            for (const layer of this.layers)
                layer.style.setProperty(BackgroundHandler.PARALLAX_PROPERTY, offset.toString());
        }
        if (this.redDiscPending && scrollY <= 0) //back at the top: the red disc's path is at its start here
            this.applyRedDiscMeasurements();
    }
}
//the scroll offset, set here on each layer (LAYER_CLASSES); the parallax's settings are on <html> (Game.scss, :root)
BackgroundHandler.PARALLAX_PROPERTY = '--nexo-parallax';
//the layers, in paint order (each over the one before, all under the page), each one composited layer in Game.scss
BackgroundHandler.LAYER_CLASSES = ['background-surface', 'background-red-disc', 'background-arc'];
BackgroundHandler.PARALLAX_LAYERS = ['near', 'far', 'red-disc']; //each with its ratio and cap; the red disc's growth has its own end
//on body: from the window's bottom to the top of BGA's floating buttons, px (measureFloatingButtons)
BackgroundHandler.FLOATING_BUTTONS_PROPERTY = '--floating-buttons-height';
//on body: how far from the window's top BGA's fixed header reaches once the page scrolls, px (measureFixedHeader)
BackgroundHandler.FIXED_HEADER_PROPERTY = '--fixed-header-height';
//on body: where the red disc starts on mobile, its centre from the window's right and bottom edges, px (measureRedDiscStart)
BackgroundHandler.RED_DISC_START_RIGHT_PROPERTY = '--red-disc-start-right';
BackgroundHandler.RED_DISC_START_BOTTOM_PROPERTY = '--red-disc-start-bottom';
//measureFloatingButtons(): the share of the window's width (from the right) and height (from the bottom) hit-tested for
//BGA's floating buttons, every FLOATING_BUTTONS_SCAN_STEP screen px; anything fixed taller than the height share is not a
//button (BGA's loading screen, an open chat window)
BackgroundHandler.FLOATING_BUTTONS_SCAN_WIDTH_SHARE = 0.5;
BackgroundHandler.FLOATING_BUTTONS_SCAN_HEIGHT_SHARE = 0.4;
BackgroundHandler.FLOATING_BUTTONS_SCAN_STEP = 12;
BackgroundHandler.FLOATING_BUTTONS_MAX_HEIGHT_SHARE = 0.4;
//ms after setup when the buttons are measured again, while BGA finishes laying out its page: all before a first scroll,
//usually, and any later change waits for the page's top (refreshRedDiscPath), so it never shows
BackgroundHandler.FLOATING_BUTTONS_REMEASURE_DELAYS = [300, 1000, 2500];
//px: a resize that only changes the height, by at most this, is a mobile browser's address bar showing or hiding (the first
//scroll down hides it), not a real resize: nothing is measured again
BackgroundHandler.ADDRESS_BAR_MAX_HEIGHT = 160;
BackgroundHandler.instance = null; //guards against second layers if the game sets its UI up again

/**
 *------
 * BGA framework: Gregory Isabelli & Emmanuel Colin & BoardGameArena
 * Nexo implementation : © Doruk Kicikoglu <doruk.kicikoglu@gmail.com>
 *
 * This code has been produced on the BGA studio platform for use on http://boardgamearena.com.
 * See http://en.boardgamearena.com/#!doc/Studio for more information.
 * -----
 *
 * ConfirmPopover.ts
 */
/**
 * [BGA] "Confirm anyway?" (PlaceTowers.confirmClicked): when the player confirms a turn with discs still placeable, a small card
 * opens under the board's confirm button instead of sending it: "You haven't placed all your discs. Confirm anyway?", then
 * one line of two buttons, "Cancel" (closes) on the left and "Confirm" (sends the turn) on the right. Our own card, not BGA's confirmationDialog. It lives in <body>,
 * position fixed, outside BGA's mobile scaling (real screen px), over the board's discs and over the status bar (z-index 948,
 * later in <body>), and never moves the page's layout. Its place is measured on screen from the confirm button (found again
 * by BoardHandler.getConfirmButton, the board rebuilds its controls on every draft change): below it, else above it, and
 * kept inside the game area and the viewport (below a fixed BGA top bar), with an arrow at the button; measured again on
 * scroll and resize. Closed by "Cancel", a pointer down outside it (not on the confirm button: a second press of it
 * confirms), Escape, and by PlaceTowers on any draft change, on sending the turn and on leaving the state. One at a time.
 * The anchor gap and the edge margin come from Game.scss (--confirm-popover-anchor-gap, --confirm-popover-edge-margin)
 *
 * [BGA] Every rect is read through Game.getScreenRect(): under BGA's mobile zoom, WebKit's getBoundingClientRect() put the card
 * about 1 / zoom too far right and down, clamped into the screen's bottom-right corner, then, once that was fixed, scroll *
 * (1 - zoom) too low on a scrolled page (see Game.getScreenRect)
 *
 * [BGA] BGA's floating round buttons (the rewind / replay and chat bubbles, fixed in the window's bottom-right corner) paint over
 * the card: when the card below the button would overlap them, it opens above instead, if it fits there (getFloatingObstacle).
 * Nothing found, or no elementsFromPoint: placed as before. BGA's z-indexes are untouched
 */
class ConfirmPopover {
    constructor(game) {
        this.game = game;
        this.popoverElement = null;
        this.onConfirm = null;
        this.repositionFrame = 0;
        this.pointerDownListener = (event) => this.onDocumentPointerDown(event);
        this.keyDownListener = (event) => this.onDocumentKeyDown(event);
        this.viewportChangeListener = () => this.scheduleReposition();
    }
    isOpen() { return !!this.popoverElement; }
    //opens the card under the confirm button (closing any other first); onConfirm sends the turn
    open(onConfirm) {
        this.close();
        this.onConfirm = onConfirm;
        const popover = document.createElement('div');
        popover.className = 'confirm-popover';
        popover.setAttribute('role', 'dialog');
        const text = document.createElement('div');
        text.className = 'confirm-popover-text';
        text.textContent = _("You haven't placed all your discs. Confirm anyway?");
        popover.setAttribute('aria-label', text.textContent);
        const buttons = document.createElement('div');
        buttons.className = 'confirm-popover-buttons';
        buttons.append(//Cancel on the left, Confirm on the right, on one line
        this.createButton('bgabutton_gray confirm-popover-cancel', _('Cancel'), () => this.close()), //BGA's secondary button
        this.createButton('bgabutton_blue confirm-popover-confirm', _('Confirm'), () => this.confirm()));
        const arrow = document.createElement('div');
        arrow.className = 'confirm-popover-arrow';
        arrow.setAttribute('aria-hidden', 'true');
        popover.append(text, buttons, arrow);
        this.popoverElement = popover;
        document.body.appendChild(popover);
        this.addListeners();
        this.reposition();
    }
    //closes without confirming (also what "Cancel" does)
    close() {
        if (this.repositionFrame) {
            cancelAnimationFrame(this.repositionFrame);
            this.repositionFrame = 0;
        }
        this.removeListeners();
        this.popoverElement?.remove();
        this.popoverElement = null;
        this.onConfirm = null;
    }
    //"Confirm", or a second press of the board's confirm button while open (PlaceTowers)
    confirm() {
        const onConfirm = this.onConfirm;
        this.close();
        onConfirm?.();
    }
    //one of BGA's own buttons (.bgabutton plus its color class in className), so it follows BGA's look
    createButton(className, label, onClick) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'bgabutton confirm-popover-button ' + className;
        button.textContent = label;
        button.addEventListener('click', (event) => {
            event.stopPropagation();
            onClick();
        });
        return button;
    }
    addListeners() {
        document.addEventListener('pointerdown', this.pointerDownListener, true);
        document.addEventListener('keydown', this.keyDownListener);
        window.addEventListener('scroll', this.viewportChangeListener, true); //capture: any scrolling ancestor, not only the page
        window.addEventListener('resize', this.viewportChangeListener);
    }
    removeListeners() {
        document.removeEventListener('pointerdown', this.pointerDownListener, true);
        document.removeEventListener('keydown', this.keyDownListener);
        window.removeEventListener('scroll', this.viewportChangeListener, true);
        window.removeEventListener('resize', this.viewportChangeListener);
    }
    //outside the card: closed. Not on the board's confirm button, whose click (after this pointer down) confirms
    onDocumentPointerDown(event) {
        const target = event.target;
        if (!this.popoverElement || this.popoverElement.contains(target) || target.closest?.('#nexo-board .pending-confirm-button'))
            return;
        this.close();
    }
    //never while typing (BGA's chat)
    onDocumentKeyDown(event) {
        const target = event.target;
        if (event.key !== 'Escape' || target?.closest?.('input, textarea, select, [contenteditable="true"]'))
            return;
        event.preventDefault();
        this.close();
    }
    scheduleReposition() {
        if (!this.popoverElement || this.repositionFrame)
            return;
        this.repositionFrame = requestAnimationFrame(() => {
            this.repositionFrame = 0;
            this.reposition();
        });
    }
    //below the confirm button when the card fits there and misses BGA's floating buttons, else above it (else wherever has more
    //room), then kept inside the game area and the viewport across (the viewport alone when the game area is narrower than the
    //card) and inside the viewport down (below a fixed BGA top bar). The arrow keeps pointing at the button's centre
    reposition() {
        if (!this.popoverElement)
            return;
        const anchor = this.game.boardHandler.getConfirmButton();
        if (!anchor) {
            this.close(); //the button is gone (never expected while open: PlaceTowers closes the card first)
            return;
        }
        const popoverStyle = getComputedStyle(this.popoverElement);
        const gap = parseFloat(popoverStyle.getPropertyValue('--confirm-popover-anchor-gap')) || 0;
        const margin = parseFloat(popoverStyle.getPropertyValue('--confirm-popover-edge-margin')) || 0;
        //everything below in screen px; the card's own left and top are in its own px, so a zoom on body or html divides them back
        const popoverZoom = Game.getEffectiveZoom(this.popoverElement);
        const anchorRect = Game.getScreenRect(anchor);
        const popoverRect = Game.getScreenRect(this.popoverElement);
        const width = popoverRect.width;
        const height = popoverRect.height;
        const viewportWidth = document.documentElement.clientWidth; //leaves out a vertical scrollbar, which innerWidth counts
        const viewportHeight = window.innerHeight;
        const minTop = this.getMinTop(margin);
        let minLeft = margin;
        let maxLeft = viewportWidth - margin - width;
        const gameArea = this.game.bga.gameArea.getElement();
        const gameAreaRect = gameArea ? Game.getScreenRect(gameArea) : null;
        if (gameAreaRect) {
            const areaMinLeft = Math.max(minLeft, gameAreaRect.left + margin);
            const areaMaxLeft = Math.min(maxLeft, gameAreaRect.right - margin - width);
            if (areaMinLeft <= areaMaxLeft) {
                minLeft = areaMinLeft;
                maxLeft = areaMaxLeft;
            }
        }
        const centerX = anchorRect.left + anchorRect.width / 2;
        const left = Math.max(minLeft, Math.min(centerX - width / 2, maxLeft));
        const belowTop = anchorRect.bottom + gap;
        const aboveTop = anchorRect.top - gap - height;
        const roomBelow = viewportHeight - margin - belowTop;
        const roomAbove = aboveTop - minTop;
        const clampTop = (candidate) => Math.max(minTop, Math.min(candidate, viewportHeight - margin - height));
        let placement = (roomBelow >= height || roomBelow >= roomAbove + height) ? 'below' : 'above';
        if (placement === 'below' && roomAbove >= height
            && this.getFloatingObstacle(new DOMRect(left, clampTop(belowTop), width, height), anchorRect))
            placement = 'above';
        const top = clampTop(placement === 'below' ? belowTop : aboveTop);
        this.popoverElement.style.left = `${left / popoverZoom}px`;
        this.popoverElement.style.top = `${top / popoverZoom}px`;
        this.popoverElement.setAttribute('data-placement', placement);
        this.popoverElement.style.setProperty('--confirm-popover-arrow-offset', `${Math.max(16, Math.min(width - 16, centerX - left)) / popoverZoom}px`);
    }
    //[BGA] the first of BGA's floating buttons found in the card's place (screen px), or null: points every FLOATING_SCAN_STEP
    //across the place (its last row and column on its edges) are hit-tested with elementsFromPoint, which lists every element
    //at a point, the card itself included (skipped), like BackgroundHandler.measureFloatingButtons: an element fixed in place
    //(itself or an ancestor position: fixed, not body or html), no taller than FLOATING_MAX_HEIGHT_SHARE of the window, inside
    //a fixed element no taller either, and below the confirm button's centre (never BGA's top bar or a pinned status bar). Our
    //own layers take no clicks, so they are never listed
    getFloatingObstacle(place, anchorRect) {
        if (typeof document.elementsFromPoint !== 'function' || !(place.width > 0) || !(place.height > 0))
            return null;
        const root = document.documentElement;
        const maxHeight = window.innerHeight * ConfirmPopover.FLOATING_MAX_HEIGHT_SHARE;
        const anchorCenterY = anchorRect.top + anchorRect.height / 2;
        const fixedRoots = new Map(); //each element's nearest position: fixed ancestor (or itself), null if none
        const getFixedRoot = (element) => {
            if (fixedRoots.has(element))
                return fixedRoots.get(element);
            const fixedRoot = element === document.body || element === root ? null
                : getComputedStyle(element).position === 'fixed' ? element
                    : element.parentElement ? getFixedRoot(element.parentElement) : null;
            fixedRoots.set(element, fixedRoot);
            return fixedRoot;
        };
        const isObstacle = (element) => {
            if (this.popoverElement?.contains(element))
                return false;
            const fixedRoot = getFixedRoot(element);
            if (!fixedRoot || Game.getScreenRect(fixedRoot).height > maxHeight)
                return false;
            const rect = Game.getScreenRect(element);
            return rect.height > 0 && rect.height <= maxHeight && rect.top + rect.height / 2 > anchorCenterY;
        };
        const step = ConfirmPopover.FLOATING_SCAN_STEP;
        const getPoints = (start, size) => {
            const points = [];
            for (let offset = 1; offset < size - 1; offset += step)
                points.push(start + offset);
            points.push(start + size - 1);
            return points;
        };
        const xs = getPoints(place.left, place.width);
        for (const y of getPoints(place.top, place.height)) {
            for (const x of xs) {
                const obstacle = document.elementsFromPoint(x, y).find(isObstacle);
                if (obstacle)
                    return obstacle;
            }
        }
        return null;
    }
    //the card never goes under BGA's top bar when it is fixed (it paints over everything on mobile)
    getMinTop(margin) {
        const topBar = document.getElementById('topbar');
        if (!topBar || getComputedStyle(topBar).position !== 'fixed')
            return margin;
        return Math.max(margin, Game.getScreenRect(topBar).bottom + margin);
    }
}
ConfirmPopover.FLOATING_SCAN_STEP = 12; //screen px between the points getFloatingObstacle hit-tests in the card's place (BackgroundHandler's FLOATING_BUTTONS_SCAN_STEP)
ConfirmPopover.FLOATING_MAX_HEIGHT_SHARE = 0.4; //of the window: anything fixed taller is not a floating button (the loading screen, an open chat window; BackgroundHandler's)

/**
 *------
 * BGA framework: Gregory Isabelli & Emmanuel Colin & BoardGameArena
 * Nexo implementation : © Doruk Kicikoglu <doruk.kicikoglu@gmail.com>
 *
 * This code has been produced on the BGA studio platform for use on http://boardgamearena.com.
 * See http://en.boardgamearena.com/#!doc/Studio for more information.
 * -----
 *
 * Game.ts
 */
class Game {
    constructor(bga) {
        this.players = {};
        this.bga = bga;
        // Declare the State classes
        this.placeTowers = new PlaceTowers(this, bga);
        this.bga.states.register('PlaceTowers', this.placeTowers);
        this.bga.states.register('gameEnd', new GameEnd(this, bga));
        // Uncomment the next line to show debug informations about state changes in the console. Remove before going to production!
        // this.bga.states.logger = console.log;
    }
    /*
        setup:

        This method must set up the game user interface according to current game situation specified
        in parameters.

        The method is called each time the game interface is displayed to a player, ie:
        _ when the game starts
        _ when a player refreshes the game page (F5)

        "gamedatas" argument contains all datas retrieved by your "getAllDatas" PHP method.
    */
    setup(gamedatas) {
        this.gamedatas = gamedatas;
        Game.detectContainerUnits(); //before anything is built or measured: the reserve stacks' size depends on it
        this.bga.gameArea.getElement().insertAdjacentHTML('beforeend', `
            <div id="nexo-board-container">
                <div id="nexo-board-column">
                    <div id="nexo-board"></div>
                    <div id="nexo-top-bar">
                        <div class="top-bar-scoreboard">
                            <div class="top-bar-score" data-side="left"></div>
                            <div class="top-bar-score-divider"></div>
                            <div class="top-bar-score" data-side="right"></div>
                        </div>
                    </div>
                </div>
            </div>
        `);
        this.backgroundHandler = BackgroundHandler.getInstance();
        this.myPlayerID = this.bga.players.getCurrentPlayerId();
        this.boardRules = new BoardRules(gamedatas.rules);
        this.endGameScoringHandler = new EndGameScoringHandler(this);
        // Setting up each player's side on the board's top edge (avatar, reserve stacks, PASSED stamp, score)
        for (let player_id in gamedatas.players) {
            const { reserve, passed, score } = this.gamedatas.players[player_id];
            this.players[player_id] = new PlayerHandler(this, parseInt(player_id), reserve, passed, this.getTopBarSide(parseInt(player_id)), Number(score) || 0);
        }
        this.updatePassedStamps();
        this.boardHandler = new BoardHandler(this, gamedatas.towers);
        this.confirmPopover = new ConfirmPopover(this);
        this.logMutationObserver = new LogMutationObserver(this);
        this.logHighlightHandler = new LogHighlightHandler(this);
        this.scoreHighlightHandler = new ScoreHighlightHandler(this); //before the end-game display below, which turns it off after a reload
        this.tooltipHandler = new TooltipHandler(this);
        this.prefHandler = new PrefHandler(this, gamedatas.pref_names);
        this.bga.gameui.onScreenWidthChange = () => this.onScreenWidthChange();
        Object.assign(this.bga.gameui, {
            debug_passAnim: (who) => this.debug_passAnim(who),
            debug_clearPassed: () => this.debug_clearPassed(),
            debug_towerWarning: (x, y) => this.debug_towerWarning(x, y),
            debug_resetUndoHint: () => this.debug_resetUndoHint(),
        });
        if (gamedatas.hasOwnProperty('endGameScoring'))
            this.endGameScoringHandler.displayEndGameScore(gamedatas.endGameScoring);
        // Setup game notifications to handle (see "setupNotifications" method below)
        this.setupNotifications();
    }
    ///////////////////////////////////////////////////
    //// Utility methods
    /*

        Here, you can defines some utility methods that you can use everywhere in your javascript
        script. Typically, functions that are used in multiple state classes or outside a state class.

    */
    bgaFormatText(log, args) {
        try {
            log = _(log);
            //no args.processed guard (Riviera's): when BGA formats the same args object a second time, a guarded pass returns the
            //plain *_LOG_STR fallback, a row with no log-class-tag that the log CSS hides (black replaying from the first move lost
            //red's first row). Each row is built from args alone, so building it again is harmless
            if (log && args) {
                // list of special keys we want to replace with images
                const keys = ['TOWERS_PLACED_LOG_STR', 'PASS_LOG_STR', 'GAME_END_LOG_STR'];
                for (let key of keys) {
                    if (key in args) {
                        if (key == 'TOWERS_PLACED_LOG_STR')
                            log = this.logMutationObserver.createLogTowersPlaced(args['player_id'], args['placements'], args['log_spots']).log_html;
                        else if (key == 'PASS_LOG_STR')
                            log = this.logMutationObserver.createLogPlayerPassed(args['player_id']).log_html;
                        else if (key == 'GAME_END_LOG_STR')
                            log = this.logMutationObserver.createLogGameEnd(args['winner_ids'], args['winning_score'], args['end_result'], args['loser_score'], args['endGameScoring']?.scores).log_html;
                    }
                }
            }
        }
        catch (e) {
            console.error(log, args, "Exception thrown", e.stack);
        }
        return { log, args };
    }
    divYou(attributes = {}) {
        let color = this.gamedatas.players[this.myPlayerID].color;
        let html = "<span style=\"font-weight:bold;color:#" + color + ";\" " + this.getAttributesHTML(attributes) + ">" + _("You") + "</span>";
        return html;
    }
    divColoredPlayer(player_id, attributes = {}, detectYou = true) {
        if (detectYou && parseInt(player_id) === this.myPlayerID)
            return this.divYou(attributes);
        player_id = player_id.toString();
        let color = this.gamedatas.players[player_id].color;
        let html = "<span style=\"color:#" + color + ";\" " + this.getAttributesHTML(attributes) + ">" + this.gamedatas.players[player_id].name + "</span>";
        return html;
    }
    getAttributesHTML(attributes) { return Object.entries(attributes || {}).map(([key, value]) => `${key}="${value}"`).join(' '); }
    //a tower already on its spot (BoardHandler.createTowerDiv) flies in from its player's reserve stacks (board's top edge), one disc at a
    //time: each disc flies on its own, bottom disc first and staggerMs apart, as a copy of the whole tower with every other disc
    //hidden. Disc i starts exactly over the reserve disc it was taken from, fromDiscRects[i] (PlayerHandler.takeDiscs, already
    //gone from the stacks: the copy takes its place), or with the whole copy over fallbackFromRect if it has none. Each copy
    //lands at the tower's own size and place, so nothing jumps at the end. Each disc shows in the tower as it lands, the height
    //number with the top one. Everything is measured on screen (Game.getScreenRect: WebKit's zoom bug, scrolled or not), and the
    //copies (in <body>, outside BGA's mobile scaling of the game area) convert screen px with their measured zoom, so they match
    //on desktop and mobile alike. A placeholder (the drafted tower on the same spot, in front of it) hides its disc i, and with the top one its height
    //number, as disc i lands, so the solid disc takes its place in the same frame. toRectOverride: where the tower will be on
    //screen when its discs land, if not where it is now (the board sliding meanwhile, BoardHandler.applyPlacements). Resolves
    //once the top disc has landed. Everything before the first await runs synchronously
    async animateTowerSlide(towerElement, fromDiscRects, fallbackFromRect, durationMs, staggerMs = Game.TOWER_DISC_STAGGER, options = {}, placeholder = null, toRectOverride = null) {
        const toRect = toRectOverride ?? Game.getScreenRect(towerElement);
        const discParts = Game.getTowerDiscParts(towerElement);
        const placeholderParts = placeholder ? Game.getTowerDiscParts(placeholder) : [];
        const slidingClones = discParts.map((_, discIndex) => this.createDiscSlidingClone(towerElement, discIndex)); //before the tower's own discs are hidden
        const startRects = slidingClones.map((slidingClone, discIndex) => fromDiscRects[discIndex] ? this.getCloneRectOverDisc(slidingClone, discIndex, fromDiscRects[discIndex]) : fallbackFromRect);
        discParts.forEach(part => part.forEach(element => element.style.visibility = 'hidden'));
        await Promise.all(slidingClones.map(async (slidingClone, discIndex) => {
            await this.moveSlidingClone(slidingClone, startRects[discIndex], toRect, durationMs, { ...options, delayMs: (options.delayMs ?? 0) + discIndex * staggerMs });
            discParts[discIndex].forEach(element => element.style.visibility = null);
            placeholderParts[discIndex]?.forEach(element => element.style.visibility = 'hidden');
        }));
    }
    //the other way round: a tower flies from its spot back to its owner's reserve stacks (board's top edge) and disappears, one disc at a time: top
    //disc first, staggerMs apart, each a copy of the whole tower with every other disc hidden (the height number leaves with
    //the top one). Disc i lands exactly on landingDiscs[i] (PlayerHandler.addDiscs, hidden until then), which shows as it
    //lands, or with the whole copy over fallbackToRect if it has none. The copies show at the opacity the tower shows at,
    //which they don't inherit in <body>. The tower can be removed as soon as this is called
    async animateTowerSlideAway(towerElement, landingDiscs, fallbackToRect, durationMs, staggerMs = Game.TOWER_DISC_STAGGER, options = {}) {
        const fromRect = Game.getScreenRect(towerElement);
        const shownOpacity = Game.getShownOpacity(towerElement);
        const discCount = Game.getTowerDiscParts(towerElement).length;
        await Promise.all(Array.from({ length: discCount }, async (_, discIndex) => {
            const slidingClone = this.createDiscSlidingClone(towerElement, discIndex);
            if (shownOpacity < 1)
                slidingClone.style.opacity = shownOpacity.toString();
            const landingDisc = landingDiscs[discIndex] ?? null;
            const toRect = landingDisc ? this.getCloneRectOverDisc(slidingClone, discIndex, Game.getScreenRect(landingDisc)) : fallbackToRect;
            await this.moveSlidingClone(slidingClone, fromRect, toRect, durationMs, { ...options, delayMs: (options.delayMs ?? 0) + (discCount - 1 - discIndex) * staggerMs });
            if (landingDisc) {
                landingDisc.style.visibility = null;
                options.onDiscLanded?.(landingDisc);
            }
        }));
    }
    //the on-screen rect the whole copy (a fresh createDiscSlidingClone, untransformed) must cover for its disc discIndex to lie
    //exactly over discRect, a disc of the same art at any size (a reserve stack's): scaled by the discs' widths, aligned on their
    //top-left corners, so the top faces match. Read by getSlidingCloneTransform, which scales by height and centres by width
    getCloneRectOverDisc(slidingClone, discIndex, discRect) {
        const boxRect = Game.getScreenRect(slidingClone);
        const cloneDiscRect = Game.getScreenRect(Game.getTowerDiscParts(slidingClone)[discIndex][0]);
        const scale = (cloneDiscRect.width > 0) ? discRect.width / cloneDiscRect.width : 1;
        return new DOMRect(discRect.left - (cloneDiscRect.left - boxRect.left) * scale, discRect.top - (cloneDiscRect.top - boxRect.top) * scale, boxRect.width * scale, boxRect.height * scale);
    }
    //a tower's discs, bottom first, each with what shows and goes with it: the top disc carries the height number
    static getTowerDiscParts(towerElement) {
        const discs = Array.from(towerElement.querySelectorAll(':scope > .tower-disc'));
        const heightNumber = towerElement.querySelector(':scope > .tower-height-number');
        return discs.map((disc, discIndex) => (discIndex === discs.length - 1 && heightNumber) ? [disc, heightNumber] : [disc]);
    }
    //a sliding copy of the whole tower showing only one of its discs (and the height number if it is the top one)
    createDiscSlidingClone(towerElement, discIndex) {
        const slidingClone = this.createSlidingClone(towerElement);
        Game.getTowerDiscParts(slidingClone).forEach((part, partIndex) => part.forEach(element => element.style.visibility = (partIndex === discIndex) ? null : 'hidden'));
        return slidingClone;
    }
    //element's own opacity times its ancestors'
    static getShownOpacity(element) {
        let opacity = 1;
        for (let node = element; node && node !== document.body; node = node.parentElement)
            opacity *= parseFloat(getComputedStyle(node).opacity);
        return opacity;
    }
    createSlidingClone(element) {
        const slidingClone = element.cloneNode(true);
        slidingClone.removeAttribute('id');
        slidingClone.classList.add('sliding-clone');
        slidingClone.style.removeProperty('visibility'); //element may already wait hidden in its place
        document.body.appendChild(slidingClone);
        return slidingClone;
    }
    //moves the copy from fromRect to toRect (both on screen), after options.delayMs at its start, then removes it
    async moveSlidingClone(slidingClone, fromRect, toRect, durationMs, options) {
        const { easing = Game.TOWER_SLIDE_EASING, delayMs = 0 } = options;
        const transformOnto = this.getSlidingCloneTransform(slidingClone);
        slidingClone.style.transform = transformOnto(fromRect);
        await this.bga.gameui.wait(20); //let the clone's start position paint before the transition kicks in
        slidingClone.style.transition = `transform ${durationMs}ms ${easing} ${delayMs}ms`;
        slidingClone.style.transform = transformOnto(toRect);
        await this.bga.gameui.wait(delayMs + durationMs);
        slidingClone.remove();
    }
    //returns the transform that puts the copy (a fresh createSlidingClone, untransformed) onto an on-screen rect: scaled to
    //rect's height (towers keep their aspect) and centered on rect. The copy converts screen px with its own measured zoom: its
    //screen width (Game.getScreenRect, 1 in <body> however the engine measures zoom) over its CSS width
    getSlidingCloneTransform(slidingClone) {
        const baseRect = Game.getScreenRect(slidingClone); //on screen, untransformed at the viewport's top-left corner
        const cssWidth = parseFloat(getComputedStyle(slidingClone).width); //unrounded, unlike offsetWidth
        const zoom = (cssWidth > 0) ? baseRect.width / cssWidth : 1;
        return (rect) => {
            const scale = (baseRect.height > 0) ? rect.height / baseRect.height : 1;
            const left = rect.left + (rect.width - baseRect.width * scale) / 2;
            return `translate(${(left - baseRect.left) / zoom}px, ${(rect.top - baseRect.top) / zoom}px) scale(${scale})`;
        };
    }
    onScreenWidthChange() {
        this.boardHandler?.requestFit(); //batched with the resize and layout observers' fits: one per frame
    }
    isReplay() { return typeof g_replayFrom != 'undefined' || g_archive_mode; } //"replay from this move" in an ongoing game, or an archived game
    isInterfaceLocked() { return document.body.classList.contains('lockedInterface'); } //gameui.isInterfaceLocked() is not in this framework version
    //[BGA] an element's rect in screen px, whichever zoom model the engine runs. WebKit (Safari, and every browser on iOS) still
    //runs CSS zoom's legacy model: getBoundingClientRect() of an element under a zoomed ancestor (BGA's mobile scaling, zoom on
    //#page-content) comes back divided by that zoom (WebKit bugs 77998, 185034); Chrome 128+ and Firefox return screen px. In
    //the legacy model the rect is multiplied back by the element's effective zoom, its position and its size each only if the
    //engine divides them (getZoomRectModel). The position also depends on when the page's scroll is taken off: WebKit divides
    //the position on the page by the zoom, then takes the scroll off (page / zoom - scroll), so multiplying the rect alone put
    //it scroll * (1 - zoom) too far down once the page was scrolled ("Confirm anyway?" well below its button, more the further
    //down, BrowserStack iPhone SE iOS 15); the scroll is added back before multiplying and taken off after. An engine taking
    //the scroll off first ((page - scroll) / zoom) is only multiplied (isScrollAfterZoom). Not yet confirmed on a real iPhone
    //(ConfirmPopover, the board's mobile fit)
    static getScreenRect(element) {
        const rect = element.getBoundingClientRect();
        const model = Game.getZoomRectModel();
        if (!model.positionDivided && !model.sizeDivided)
            return rect;
        const zoom = Game.getEffectiveZoom(element);
        let left = rect.left;
        let top = rect.top;
        if (model.positionDivided) {
            const scrollX = window.scrollX;
            const scrollY = window.scrollY;
            if (Game.isScrollAfterZoom(model, scrollX, scrollY)) {
                left = (left + scrollX) * zoom - scrollX;
                top = (top + scrollY) * zoom - scrollY;
            }
            else {
                left *= zoom;
                top *= zoom;
            }
        }
        const sizeScale = model.sizeDivided ? zoom : 1;
        return new DOMRect(left, top, rect.width * sizeScale, rect.height * sizeScale);
    }
    //the product of the zoom of the element and of every ancestor up to <html> (1 where there is none)
    static getEffectiveZoom(element) {
        let zoom = 1;
        for (let node = element; node; node = node.parentElement) {
            const value = getComputedStyle(node).getPropertyValue('zoom').trim();
            const factor = parseFloat(value) / (value.endsWith('%') ? 100 : 1);
            if (factor > 0)
                zoom *= factor;
        }
        return zoom;
    }
    //tested once: a 10px box 10px from its parent's left edge, inside a zoom: 2 box, against the same box with no zoom, both in
    //one host. A screen-px engine measures the zoomed one twice as far and twice as wide; the legacy model measures it the same
    //as the plain one, for its offset and, where it divides sizes too, its width. Comparing the two (never a fixed number) keeps
    //the test right under a zoom on body or html. No zoom support (an older Firefox): nothing to correct
    static getZoomRectModel() {
        if (Game.zoomRectModel)
            return Game.zoomRectModel;
        if (typeof CSS === 'undefined' || !CSS.supports?.('zoom', '2'))
            return Game.zoomRectModel = { positionDivided: false, sizeDivided: false, scrollAfterZoom: null };
        const boxStyle = 'position: absolute; left: 10px; top: 0px; width: 10px; height: 1px;';
        const host = document.createElement('div');
        host.style.cssText = 'position: absolute; left: 0px; top: 0px; width: 0px; height: 0px; visibility: hidden; pointer-events: none;';
        const plainBox = document.createElement('div');
        plainBox.style.cssText = boxStyle;
        const zoomed = document.createElement('div');
        zoomed.style.cssText = 'position: absolute; left: 0px; top: 0px; zoom: 2;';
        const zoomedBox = document.createElement('div');
        zoomedBox.style.cssText = boxStyle;
        zoomed.appendChild(zoomedBox);
        host.append(plainBox, zoomed);
        document.body.appendChild(host);
        const hostRect = host.getBoundingClientRect();
        const plainRect = plainBox.getBoundingClientRect();
        const zoomedRect = zoomed.getBoundingClientRect();
        const zoomedBoxRect = zoomedBox.getBoundingClientRect();
        host.remove();
        const isDivided = (zoomedValue, plainValue) => plainValue > 0 && zoomedValue / plainValue < 1.5; //1 legacy, 2 screen px
        Game.zoomRectModel = {
            positionDivided: isDivided(zoomedBoxRect.left - zoomedRect.left, plainRect.left - hostRect.left),
            sizeDivided: isDivided(zoomedBoxRect.width, plainRect.width),
            scrollAfterZoom: null,
        };
        return Game.zoomRectModel;
    }
    //[BGA] for a positionDivided engine: whether it divides the position on the page by the zoom before taking the scroll off
    //(WebKit's Document::convertAbsoluteToClientRect: absoluteToDocumentRect, then documentToClientOffset), or after. Only a
    //scrolled page tells them apart (at scroll 0 both give the same rect), so it is tested once, the first time the page is
    //scrolled by ZOOM_SCROLL_TEST_MIN or more: a host at its containing block's top-left, page position P, and a zoom: 2 box at
    //the same place. Scrolled by S, the host (no zoom) is at P - S either way; the box is at P / 2 - S when the zoom comes first,
    //(P - S) / 2 when the scroll does: the one whose P matches the host's is the engine's. Until then (or if neither matches,
    //never expected), the zoom first, WebKit's current order; below ZOOM_SCROLL_TEST_MIN both orders differ by under 1px
    static isScrollAfterZoom(model, scrollX, scrollY) {
        if (model.scrollAfterZoom !== null)
            return model.scrollAfterZoom;
        const useY = Math.abs(scrollY) >= Math.abs(scrollX);
        const scroll = useY ? scrollY : scrollX;
        if (Math.abs(scroll) < Game.ZOOM_SCROLL_TEST_MIN)
            return true;
        const host = document.createElement('div');
        host.style.cssText = 'position: absolute; left: 0px; top: 0px; width: 10px; height: 10px; visibility: hidden; pointer-events: none;';
        const zoomed = document.createElement('div');
        zoomed.style.cssText = 'position: absolute; left: 0px; top: 0px; width: 10px; height: 10px; zoom: 2;';
        host.appendChild(zoomed);
        document.body.appendChild(host);
        const hostRect = host.getBoundingClientRect();
        const zoomedRect = zoomed.getBoundingClientRect();
        host.remove();
        const hostPosition = useY ? hostRect.top : hostRect.left;
        const zoomedPosition = useY ? zoomedRect.top : zoomedRect.left;
        const zoomFirstError = Math.abs((zoomedPosition + scroll) * 2 - (hostPosition + scroll)); //P / 2 - S: back to P
        const scrollFirstError = Math.abs(zoomedPosition * 2 - hostPosition); //(P - S) / 2: back to P - S
        if (Math.min(zoomFirstError, scrollFirstError) > Math.abs(scroll) / 2)
            return true; //neither: not decided, tested again on the next call
        model.scrollAfterZoom = zoomFirstError <= scrollFirstError;
        return model.scrollAfterZoom;
    }
    //[BGA] puts CONTAINER_UNITS_FALLBACK_CLASS on <html> unless container query units resolve our exact pattern: a 200px container
    //declares a custom property with 50cqw inside calc() inside min(), and a child reading it as its width must measure 100px.
    //Game.scss's @supports not (width: 1cqw) already covers a browser without the unit, before any script runs; this also catches
    //one that parses it but resolves it wrong (an early Safari 16), whatever its version. offsetWidth: both boxes are in the same
    //zoom, so BGA's mobile scaling (and WebKit's zoom bug) doesn't matter
    static detectContainerUnits() {
        const container = document.createElement('div');
        container.style.cssText = 'position: absolute; left: 0px; top: 0px; width: 200px; height: 0px; visibility: hidden; pointer-events: none; container-type: inline-size;';
        container.style.setProperty('--nexo-container-probe', 'min(1000px, calc(50cqw - 0px))');
        const child = document.createElement('div');
        child.style.cssText = 'width: var(--nexo-container-probe); height: 0px;';
        container.appendChild(child);
        document.body.appendChild(container);
        const resolved = Math.abs(child.offsetWidth - 100) <= 1;
        container.remove();
        document.documentElement.classList.toggle(Game.CONTAINER_UNITS_FALLBACK_CLASS, !resolved);
    }
    getGameStateName() { return this.gamedatas.gamestate.name; }
    getRules() { return this.gamedatas.rules; }
    getPlayerColor(playerID) { return this.gamedatas.players[playerID]?.color; }
    getPlayerName(playerID) { return this.gamedatas.players[playerID]?.name ?? ''; }
    //the disc color of a player's towers, from their BGA color (material.inc.php's DISC_COLOR_BY_PLAYER_COLOR)
    getDiscColor(playerID) {
        const playerColor = this.getPlayerColor(playerID) ?? '';
        return this.gamedatas.discColorByPlayerColor?.[playerColor] ?? (playerColor === '000000' ? 'black' : 'red');
    }
    //BGA's final state, or the largest groups already shown (they arrive in EndScore, just before gameEnd)
    isGameOver() { return this.getGameStateName() === 'gameEnd' || !!this.endGameScoringHandler?.isDisplayed(); }
    //[BGA] the PASSED stamp shows only while exactly one player is passed: both passed means the game is over, and the
    //end-game display says so. Hidden on both boards once the game is over (live or after a reload)
    updatePassedStamps() {
        const players = Object.values(this.players);
        const passedCount = players.filter(player => player.isPassed()).length;
        const showStamp = passedCount === 1 && !this.isGameOver();
        players.forEach(player => player.showPassedStamp(showStamp && player.isPassed()));
    }
    getMyPlayerID() { return this.myPlayerID; }
    //[BGA] which top corner of the board a player takes: a player sees themselves on the left, whatever their color, the opponent on
    //the right; a spectator (a replay watched by someone not at the table too) sees red on the left, black on the right, by
    //the players' colors (never their seat order)
    getTopBarSide(playerID) {
        if (!this.bga.players.isCurrentPlayerSpectator() && this.gamedatas.players[this.myPlayerID])
            return (playerID === this.myPlayerID) ? 'left' : 'right';
        return (this.getDiscColor(playerID) === 'red') ? 'left' : 'right';
    }
    //[BGA] the active player's avatar glows on the board's corner: set on entering PlaceTowers (every viewer), cleared at the game's end
    setActivePlayer(activePlayerID) {
        const activeID = (activePlayerID === null) ? null : Number(activePlayerID); //BGA may hand the id over as a string
        for (const player_id in this.players)
            this.players[player_id].setActive(parseInt(player_id) === activeID);
    }
    //[BGA] the scoreboard's "would be" scores while the player drafts (PlaceTowers.update), one per player, or null to hide them all
    setScorePreviews(scores) {
        for (const player_id in this.players)
            this.players[player_id].setScorePreview(scores?.[player_id] ?? null);
    }
    //[BGA] the discs the player's draft would give back to each player (PlaceTowers.update), shown on their count under the
    //stacks as "3+2 Discs", or null to hide them all. Works for either side; only the opponent can ever gain
    setReserveGainPreviews(gains) {
        for (const player_id in this.players)
            this.players[player_id].setReserveGainPreview(gains?.[player_id] ?? 0);
    }
    //[BGA] the discs the player's draft would take from each player's reserve (PlaceTowers.update), shown on their count under
    //the stacks as "25-4 Discs", or null to hide them all. Only the drafting player ever has a cost
    setReserveCostPreviews(costs) {
        for (const player_id in this.players)
            this.players[player_id].setReserveCostPreview(costs?.[player_id] ?? 0);
    }
    //end utility
    ///////////////////////////////////////////////////
    //// Reaction to cometD notifications
    /*
        setupNotifications:

        In this method, you associate each of your game notifications with your local method to handle it.

        Note: game notification names correspond to "bga->notify->all" calls in your Game.php file.

    */
    setupNotifications() {
        // automatically listen to the notifications, based on the `notif_xxx` function on this class.
        // Uncomment the logger param to see debug information in the console about notifications.
        //minDuration: BGA holds every notification with log text for 500ms by default, even when nothing animates (a pass row).
        //A notification now lasts as long as its handler awaits a real animation
        this.bga.notifications.setupPromiseNotifications({
            minDuration: 1,
            // logger: console.log
        });
    }
    // Add the notification handlers
    //a confirmed turn: spot by spot, the replaced tower flies back onto its owner's reserve stacks while the new tower's discs
    //leave the player's stacks for its spot, while the board slides to its new centre (BoardHandler.applyPlacements); then the
    //reserves are checked against the server's count (rebuilt if they differ), the scores update and recenter makes sure the
    //board is centred (normally already so; with animations off, the layout applies here)
    async notif_towersPlaced(args) {
        this.players[args.player_id]?.setPassed(false);
        await this.boardHandler.applyPlacements(args.player_id, args.placements);
        for (let player_id in args.reserves)
            this.players[player_id]?.setReserve(args.reserves[player_id]);
        for (let player_id in args.scores)
            this.players[player_id]?.setScore(args.scores[player_id]);
        await this.boardHandler.recenter();
    }
    //[BGA] the automatic pass: the log row, the big PASSED banner flying onto the player board's stamp (the notification
    //lasts as long as it does, so a second pass or the game end waits for it), and the stamp. A player whose stamp already
    //shows gets no banner: it spins in place, holding nothing up (PlayerHandler.animatePass). No banner, no spin with animations off
    //(instantaneous mode, fast replay, a hidden tab) or in a replay: the stamp just applies
    async notif_playerPassed(args) {
        const player = this.players[args.player_id];
        if (!player)
            return;
        player.setReserve(args.reserve);
        await this.showPass(player);
    }
    //a pass on a player board, for the notification and debug_passAnim alike: the big banner flying onto the board's stamp
    //(or the stamp's spin if it already shows), or, with animations off or in a replay, just the stamp
    async showPass(player) {
        if (this.bga.gameui.bgaAnimationsActive() && !this.isReplay())
            await player.animatePass(); //marks the player passed as it lands
        else
            player.setPassed(true);
    }
    //client-only console helpers, nothing reaches the server (on gameui in setup()): window[0].gameui.debug_passAnim(2).
    //`who` is a turn-order position (1 to 4, by player_no, the same for every viewer) or a player id. The pass plays
    //exactly as a real one: again for the same player, their stamp spins in place; with the other player already passed it is the game-ending pass (the banner fades out)
    async debug_passAnim(who) {
        const order = Object.keys(this.gamedatas.players).map(Number).sort((a, b) => Number(this.gamedatas.players[a].player_no) - Number(this.gamedatas.players[b].player_no));
        const value = Number(who);
        const playerID = (Number.isInteger(value) && value >= 1 && value <= 4) ? order[value - 1] : value;
        const player = this.players[playerID];
        if (!player) {
            const valid = order.map((id, index) => `${index + 1} or ${id} (${this.getPlayerName(id)})`).join(', ');
            console.warn(`debug_passAnim: no player for ${JSON.stringify(who)}. Use a position or a player id: ${valid}`);
            return;
        }
        await this.showPass(player);
        console.log(`debug_passAnim: done for ${playerID} (${this.getPlayerName(playerID)})`);
    }
    //hides every PASSED stamp (client only), so debug_passAnim can run again from a clean state
    debug_clearPassed() {
        Object.values(this.players).forEach(player => player.setPassed(false));
    }
    //client-only console helper: clicks a tower that answers with a warning (your own, or an enemy tower too high for the discs
    //left), as a player would (the first one, or the one at x y), so its shake and bubble play: window[0].gameui.debug_towerWarning()
    debug_towerWarning(x, y) {
        const selector = (x === undefined || y === undefined) ? '#nexo-board .warning-tower' : `#nexo-board .warning-tower[data-x="${x}"][data-y="${y}"]`;
        const tower = document.querySelector(selector);
        if (!tower) {
            console.warn('debug_towerWarning: no tower with a warning' + (x === undefined ? '' : ` at ${x} ${y}`) + ' (only while you draft your turn)');
            return;
        }
        tower.click();
        console.log(`debug_towerWarning: clicked ${tower.getAttribute('data-x')} ${tower.getAttribute('data-y')}`);
    }
    //client-only console helper: the "Hold to undo all" hint as on a new device (not learned, never shown: localStorage in the
    //game's own frame and the copy in memory) and not yet shown this turn: window[0].gameui.debug_resetUndoHint(). Clearing
    //localStorage from the console's top frame reaches neither
    debug_resetUndoHint() {
        this.boardHandler.resetUndoAllHint();
        this.placeTowers.resetUndoAllHintTurn();
        console.log('debug_resetUndoHint: the hint will show on the next undo tap that leaves towers drafted');
    }
    async notif_displayEndGameScoring(args) {
        this.endGameScoringHandler.displayEndGameScore(args.endGameScoring);
    }
}
//every board animation's timing, in one place to tune them together (BoardHandler reads them too)
Game.TOWER_SLIDE_DURATION = 520; //ms of a disc flying between a player board's reserve and its spot; a turn plays its spots one after the other
Game.TOWER_SPOT_DELAY_SHARE = 0.3; //share of a spot's flight time (TOWER_SLIDE_DURATION plus its disc staggers) before the next spot's discs leave; 1: the next spot waits until every disc has landed (until 2026-11-18), then 0.5, then 0.4
Game.CONFIRM_RING_STAGGER = 50; //ms between two segments of the confirm button's ring filling when it first shows (BoardHandler.createConfirmRing)
Game.TOWER_DISC_STAGGER = 50; //ms between two discs of the same tower leaving (bottom disc first onto the board, top disc first off it); a spot takes TOWER_SLIDE_DURATION plus this much per disc above the first
Game.TOWER_SLIDE_EASING = 'ease-in-out';
//ms of the board's contents sliding to stay centred (BoardHandler.centerContents; Yaxha's was 400ms). A confirmed turn's
//slide runs during its flights (BoardHandler.applyPlacements): keep it under TOWER_SLIDE_DURATION, so the board is in place before a disc lands
Game.BOARD_RECENTER_DURATION = 280;
Game.BOARD_RECENTER_EASING = 'ease-out';
//[BGA] the bubble over a tower a click can't draft on (BoardHandler.showTowerWarning); its shake is CSS only (Game.scss: $tower-shake-*)
Game.TOWER_MESSAGE_FADE_IN = 150;
Game.TOWER_MESSAGE_HOLD = 1800;
Game.TOWER_MESSAGE_FADE_OUT = 250;
Game.TOWER_MESSAGE_EDGE_MARGIN = 6; //screen px kept between the bubble and the board's edges
//[BGA] press and hold on the board's undo button takes the whole draft back (UndoHoldHandler; the look, the grow's timing and
//its origin are Game.scss: $undo-hold-*). Released within the tap window: a tap (undo the active tower); later but before the
//hold's end: nothing undone. The button grows and fills from the tap window's end, the fill reaching the top at UNDO_HOLD_DURATION
Game.UNDO_HOLD_DURATION = 700;
Game.UNDO_HOLD_TAP_WINDOW = 250;
Game.UNDO_HOLD_SCALE = 1.6; //how much the held button grows under a mouse or pen (1.3 until 2026-12-02)
Game.UNDO_HOLD_TOUCH_SCALE = 2.6; //under a finger, from its bottom centre, so most of it and its fill show above the thumb (1.6 until 2026-12-02)
Game.UNDO_HOLD_VIEWPORT_MARGIN = 6; //screen px the grown button keeps from the window's edges (nudged sideways, or down from the top)
Game.UNDO_HOLD_DRAIN_DURATION = 150; //ms of a cancelled hold's drain and shrink back, before the button's copy goes
Game.UNDO_HOLD_PULSE_DURATION = 160; //the pulse once full, before the draft goes (none with animations off or reduced motion)
Game.UNDO_HOLD_VIBRATION = 30; //ms of navigator.vibrate once full, where available
Game.UNDO_HOLD_CLICK_SWALLOW_WINDOW = 500; //ms after a completed hold's release during which its click is swallowed
//[BGA] the "You can hold to undo all" hint (BoardHandler.showUndoAllHint) after an undo tap that leaves towers drafted: fades in, stays, fades
//out, gone UNDO_ALL_HINT_DURATION after it appeared (sooner on the next press anywhere, once it has shown for UNDO_ALL_HINT_DISMISS_GRACE).
//It pops in from its tail's tip (UNDO_ALL_HINT_POP_DURATION), nothing after. Shown at most once a turn and
//UNDO_ALL_HINT_MAX_SHOWS times on a device, never again once a hold has undone everything (UndoHoldHandler, localStorage)
Game.UNDO_ALL_HINT_DURATION = 3500;
Game.UNDO_ALL_HINT_DISMISS_GRACE = 800; //ms after it appears when a press doesn't dismiss it (and a rebuild of the controls moves it with the undo button)
Game.UNDO_ALL_HINT_POP_DURATION = 450; //from 0.6 to 1.15 then 1 ($undo-all-hint-pop-*), from the tail's tip
Game.UNDO_ALL_HINT_FADE_IN = 150;
Game.UNDO_ALL_HINT_FADE_OUT = 250;
Game.UNDO_ALL_HINT_MAX_SHOWS = 3;
Game.UNDO_ALL_HINT_TAIL_WIDTH = 12; //screen px: the speech bubble's tail, on its bottom right, its tip on the undo button's top
Game.UNDO_ALL_HINT_TAIL_HEIGHT = Game.UNDO_ALL_HINT_TAIL_WIDTH / 2; //a square turned 45deg (Game.scss): its tip half its diagonal out
Game.UNDO_ALL_HINT_TAIL_INSET = 14; //screen px from the bubble's right edge to the tail's centre, over the undo button's centre
Game.UNDO_ALL_HINT_EDGE_MARGIN = 6; //screen px kept between the hint and the board's edges
//[BGA] a log row's towers jump on the board (LogHighlightHandler, BoardHandler.jumpTowers; the jump itself is CSS only, Game.scss:
//$tower-jump-*): after hovering a row this long (skimming the log jumps nothing), this many jumps; a tap, once the mobile log
//has closed (at most LOG_CLOSE_MAX_WAIT), this many
Game.LOG_JUMP_HOVER_DELAY = 120;
Game.LOG_JUMP_HOVER_COUNT = 2;
Game.LOG_JUMP_TAP_COUNT = 2;
Game.LOG_CLOSE_MAX_WAIT = 800;
Game.SCORE_HIGHLIGHT_HOVER_DELAY = 200; //[BGA] ms a mouse or pen rests on the top edge's zones before the scoring highlight starts (ScoreHighlightHandler): a pointer passing over shows nothing
Game.SCORE_HIGHLIGHT_HOP_COUNT = 1; //[BGA] the scoring highlight's towers hop this many times as it starts (BoardHandler.hopScoringTowers, the log rows' hop)
Game.TOWER_JUMP_SAFETY_PER_JUMP = 400; //ms per jump, well over $tower-jump-duration, before a jump's class goes anyway
Game.TOWER_JUMP_SAFETY_MARGIN = 500;
Game.BOARD_VIEWPORT_MARGIN = 10; //screen px from the board to the window's bottom (BoardHandler.fitToViewport); the status bar's gap is #nexo-board-container's padding (the avatars above the board are in #nexo-board-column's)
Game.MIN_BOARD_CELL_SIZE = 40; //px of a spot, however short the window
Game.FIT_ROOM_THRESHOLD = 4; //px the room for the board must change by before its spot size is computed again (BoardHandler.fitToViewport)
Game.FIT_GROW_BACK_WINDOW = 1000; //ms after a shrink during which the board doesn't grow straight back into the room it shrank from, unless the window is resized
//[BGA] BGA's mobile layout, portrait (BoardHandler.computeMobileCellSize): the board's height limit
Game.MOBILE_HEIGHT_FIT_MIN_SHARE = 0.8; //the height limit never takes the board under this share of its width fit; past it, the page scrolls
Game.BOARD_FIT_SETTLE_WINDOW = 3000; //ms after setup during which what is above the board is measured (BGA is still laying the page out)
Game.BOARD_FIT_RESIZE_SETTLE_WINDOW = 1000; //ms after a real resize or rotation (BackgroundHandler.getLastRealResizeAt) during which it is measured again
Game.ZOOM_MIN = 0.2; //BGA's zoom on the game area, read up the chain (getEffectiveZoom): outside these, not trusted
Game.ZOOM_MAX = 3;
Game.ZOOM_CROSS_CHECK_TOLERANCE = 0.05; //nor when BGA's --bga-game-zoom is set and differs by more than this share
Game.ZOOM_SCROLL_TEST_MIN = 2; //px of scroll from which isScrollAfterZoom can tell the two orders apart (below, they differ by under 1px)
Game.zoomRectModel = null; //getZoomRectModel's one test
Game.CONTAINER_UNITS_FALLBACK_CLASS = 'nexo-no-container-units'; //on <html> when container query units don't resolve our pattern (detectContainerUnits): Game.scss's without-container-units fallbacks apply
//[BGA] a pass (PlayerHandler.animatePass): the big PASSED stamp pops in at the centre, holds, flies onto the player
//board's stamp, then settles there (or fades out when both players have passed). About 1.5s in all
Game.PASS_BANNER_POP_DURATION = 150;
Game.PASS_BANNER_HOLD = 600;
Game.PASS_BANNER_FLIGHT_DURATION = 450;
Game.PASS_BANNER_SETTLE_DURATION = 300; //the board's stamp fades in under the banner (its own 0.3s transition)

export { Game };
