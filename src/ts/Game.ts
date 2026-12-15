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
import { PlaceTowers } from "./States/PlaceTowers";
import { GameEnd } from "./States/GameEnd";
import { PlayerHandler } from "./PlayerHandler";
import { BoardHandler } from "./BoardHandler";
import { BoardRules } from "./BoardRules";
import { LogMutationObserver } from "./LogMutationObserver";
import { LogHighlightHandler } from "./LogHighlightHandler";
import { ScoreHighlightHandler } from "./ScoreHighlightHandler";
import { TooltipHandler } from "./TooltipHandler";
import { EndGameScoringHandler } from "./EndGameScoringHandler";
import { PrefHandler } from "./PrefHandler";
import { BackgroundHandler } from "./BackgroundHandler";
import { ConfirmPopover } from "./ConfirmPopover";

//optional settings of Game.animateTowerSlide / animateTowerSlideAway
export type SlideOptions = {
    easing?: string; //CSS timing function, Game.TOWER_SLIDE_EASING by default
    delayMs?: number; //the copy waits this long at its start before it moves (a stagger)
    onDiscLanded?: (landingDisc: HTMLDivElement) => void; //animateTowerSlideAway: a disc has landed and its reserve disc shows
};

//[BGA] whether the engine divides getBoundingClientRect()'s position and size by an ancestor's CSS zoom (Game.getZoomRectModel),
//and whether it divides the position on the page before taking the scroll off (Game.isScrollAfterZoom; null: not tested yet)
type ZoomRectModel = { positionDivided: boolean; sizeDivided: boolean; scrollAfterZoom: boolean | null; };

export class Game {
    //every board animation's timing, in one place to tune them together (BoardHandler reads them too)
    public static readonly TOWER_SLIDE_DURATION = 520; //ms of a disc flying between a player board's reserve and its spot; a turn plays its spots one after the other
    public static readonly TOWER_SPOT_DELAY_SHARE = 0.3; //share of a spot's flight time (TOWER_SLIDE_DURATION plus its disc staggers) before the next spot's discs leave; 1: the next spot waits until every disc has landed (until 2026-11-18), then 0.5, then 0.4
    public static readonly CONFIRM_RING_STAGGER = 50; //ms between two segments of the confirm button's ring filling when it first shows (BoardHandler.createConfirmRing)
    public static readonly TOWER_DISC_STAGGER = 50; //ms between two discs of the same tower leaving (bottom disc first onto the board, top disc first off it); a spot takes TOWER_SLIDE_DURATION plus this much per disc above the first
    public static readonly TOWER_SLIDE_EASING = 'ease-in-out';
    //ms of the board's contents sliding to stay centred (BoardHandler.centerContents; Yaxha's was 400ms). A confirmed turn's
    //slide runs during its flights (BoardHandler.applyPlacements): keep it under TOWER_SLIDE_DURATION, so the board is in place before a disc lands
    public static readonly BOARD_RECENTER_DURATION = 280;
    public static readonly BOARD_RECENTER_EASING = 'ease-out';
    //[BGA] the bubble over a tower a click can't draft on (BoardHandler.showTowerWarning); its shake is CSS only (Game.scss: $tower-shake-*)
    public static readonly TOWER_MESSAGE_FADE_IN = 150;
    public static readonly TOWER_MESSAGE_HOLD = 1800;
    public static readonly TOWER_MESSAGE_FADE_OUT = 250;
    public static readonly TOWER_MESSAGE_EDGE_MARGIN = 6; //screen px kept between the bubble and the board's edges
    //[BGA] press and hold on the board's undo button takes the whole draft back (UndoHoldHandler; the look, the grow's timing and
    //its origin are Game.scss: $undo-hold-*). Released within the tap window: a tap (undo the active tower); later but before the
    //hold's end: nothing undone. The button grows and fills from the tap window's end, the fill reaching the top at UNDO_HOLD_DURATION
    public static readonly UNDO_HOLD_DURATION = 700;
    public static readonly UNDO_HOLD_TAP_WINDOW = 250;
    public static readonly UNDO_HOLD_SCALE = 1.6; //how much the held button grows under a mouse or pen (1.3 until 2026-12-02)
    public static readonly UNDO_HOLD_TOUCH_SCALE = 2.6; //under a finger, from its bottom centre, so most of it and its fill show above the thumb (1.6 until 2026-12-02)
    public static readonly UNDO_HOLD_VIEWPORT_MARGIN = 6; //screen px the grown button keeps from the window's edges (nudged sideways, or down from the top)
    public static readonly UNDO_HOLD_DRAIN_DURATION = 150; //ms of a cancelled hold's drain and shrink back, before the button's copy goes
    public static readonly UNDO_HOLD_PULSE_DURATION = 160; //the pulse once full, before the draft goes (none with animations off or reduced motion)
    public static readonly UNDO_HOLD_VIBRATION = 30; //ms of navigator.vibrate once full, where available
    public static readonly UNDO_HOLD_CLICK_SWALLOW_WINDOW = 500; //ms after a completed hold's release during which its click is swallowed
    //[BGA] the "You can hold to undo all" hint (BoardHandler.showUndoAllHint) after an undo tap that leaves towers drafted: fades in, stays, fades
    //out, gone UNDO_ALL_HINT_DURATION after it appeared (sooner on the next press anywhere, once it has shown for UNDO_ALL_HINT_DISMISS_GRACE).
    //It pops in from its tail's tip (UNDO_ALL_HINT_POP_DURATION), nothing after. Shown at most once a turn and
    //UNDO_ALL_HINT_MAX_SHOWS times on a device, never again once a hold has undone everything (UndoHoldHandler, localStorage)
    public static readonly UNDO_ALL_HINT_DURATION = 3500;
    public static readonly UNDO_ALL_HINT_DISMISS_GRACE = 800; //ms after it appears when a press doesn't dismiss it (and a rebuild of the controls moves it with the undo button)
    public static readonly UNDO_ALL_HINT_POP_DURATION = 450; //from 0.6 to 1.15 then 1 ($undo-all-hint-pop-*), from the tail's tip
    public static readonly UNDO_ALL_HINT_FADE_IN = 150;
    public static readonly UNDO_ALL_HINT_FADE_OUT = 250;
    public static readonly UNDO_ALL_HINT_MAX_SHOWS = 3;
    public static readonly UNDO_ALL_HINT_TAIL_WIDTH = 12; //screen px: the speech bubble's tail, on its bottom right, its tip on the undo button's top
    public static readonly UNDO_ALL_HINT_TAIL_HEIGHT = Game.UNDO_ALL_HINT_TAIL_WIDTH / 2; //a square turned 45deg (Game.scss): its tip half its diagonal out
    public static readonly UNDO_ALL_HINT_TAIL_INSET = 14; //screen px from the bubble's right edge to the tail's centre, over the undo button's centre
    public static readonly UNDO_ALL_HINT_EDGE_MARGIN = 6; //screen px kept between the hint and the board's edges
    //[BGA] a log row's towers jump on the board (LogHighlightHandler, BoardHandler.jumpTowers; the jump itself is CSS only, Game.scss:
    //$tower-jump-*): after hovering a row this long (skimming the log jumps nothing), this many jumps; a tap, once the mobile log
    //has closed (at most LOG_CLOSE_MAX_WAIT), this many
    public static readonly LOG_JUMP_HOVER_DELAY = 120;
    public static readonly LOG_JUMP_HOVER_COUNT = 2;
    public static readonly LOG_JUMP_TAP_COUNT = 2;
    public static readonly LOG_CLOSE_MAX_WAIT = 800;
    public static readonly SCORE_HIGHLIGHT_HOVER_DELAY = 200; //[BGA] ms a mouse or pen rests on the top edge's zones before the scoring highlight starts (ScoreHighlightHandler): a pointer passing over shows nothing
    public static readonly SCORE_HIGHLIGHT_HOP_COUNT = 1; //[BGA] the scoring highlight's towers hop this many times as it starts (BoardHandler.hopScoringTowers, the log rows' hop)
    public static readonly TOWER_JUMP_SAFETY_PER_JUMP = 400; //ms per jump, well over $tower-jump-duration, before a jump's class goes anyway
    public static readonly TOWER_JUMP_SAFETY_MARGIN = 500;
    public static readonly BOARD_VIEWPORT_MARGIN = 10; //screen px from the board to the window's bottom (BoardHandler.fitToViewport); the status bar's gap is #nexo-board-container's padding (the avatars above the board are in #nexo-board-column's)
    public static readonly MIN_BOARD_CELL_SIZE = 40; //px of a spot, however short the window
    public static readonly FIT_ROOM_THRESHOLD = 4; //px the room for the board must change by before its spot size is computed again (BoardHandler.fitToViewport)
    public static readonly FIT_GROW_BACK_WINDOW = 1000; //ms after a shrink during which the board doesn't grow straight back into the room it shrank from, unless the window is resized
    //[BGA] BGA's mobile layout, portrait (BoardHandler.computeMobileCellSize): the board's height limit
    public static readonly MOBILE_HEIGHT_FIT_MIN_SHARE = 0.8; //the height limit never takes the board under this share of its width fit; past it, the page scrolls
    public static readonly BOARD_FIT_SETTLE_WINDOW = 3000; //ms after setup during which what is above the board is measured (BGA is still laying the page out)
    public static readonly BOARD_FIT_RESIZE_SETTLE_WINDOW = 1000; //ms after a real resize or rotation (BackgroundHandler.getLastRealResizeAt) during which it is measured again
    public static readonly ZOOM_MIN = 0.2; //BGA's zoom on the game area, read up the chain (getEffectiveZoom): outside these, not trusted
    public static readonly ZOOM_MAX = 3;
    public static readonly ZOOM_CROSS_CHECK_TOLERANCE = 0.05; //nor when BGA's --bga-game-zoom is set and differs by more than this share
    private static readonly ZOOM_SCROLL_TEST_MIN = 2; //px of scroll from which isScrollAfterZoom can tell the two orders apart (below, they differ by under 1px)
    private static zoomRectModel: ZoomRectModel | null = null; //getZoomRectModel's one test
    public static readonly CONTAINER_UNITS_FALLBACK_CLASS = 'nexo-no-container-units'; //on <html> when container query units don't resolve our pattern (detectContainerUnits): Game.scss's without-container-units fallbacks apply
    //[BGA] a pass (PlayerHandler.animatePass): the big PASSED stamp pops in at the centre, holds, flies onto the player
    //board's stamp, then settles there (or fades out when both players have passed). About 1.5s in all
    public static readonly PASS_BANNER_POP_DURATION = 150;
    public static readonly PASS_BANNER_HOLD = 600;
    public static readonly PASS_BANNER_FLIGHT_DURATION = 450;
    public static readonly PASS_BANNER_SETTLE_DURATION = 300; //the board's stamp fades in under the banner (its own 0.3s transition)

    public bga: Bga<NexoPlayer, NexoGamedatas>;
    private gamedatas: NexoGamedatas;

    public placeTowers: PlaceTowers;
    public players: Record<number, PlayerHandler> = {};
    private myPlayerID: number;

    public boardRules: BoardRules;
    public boardHandler: BoardHandler;
    public logMutationObserver: LogMutationObserver;
    public logHighlightHandler: LogHighlightHandler;
    public scoreHighlightHandler: ScoreHighlightHandler;
    public tooltipHandler: TooltipHandler;
    public prefHandler: PrefHandler;
    public backgroundHandler: BackgroundHandler;
    public confirmPopover: ConfirmPopover;
    private endGameScoringHandler: EndGameScoringHandler;

    constructor(bga: Bga<NexoPlayer, NexoGamedatas>) {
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

    setup(gamedatas: NexoGamedatas) {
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
        for(let player_id in gamedatas.players) {
            const {reserve, passed, score} = this.gamedatas.players[player_id];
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
        Object.assign(this.bga.gameui, { //client-only console helpers (debug_passAnim)
            debug_passAnim: (who: number | string) => this.debug_passAnim(who),
            debug_clearPassed: () => this.debug_clearPassed(),
            debug_towerWarning: (x?: number, y?: number) => this.debug_towerWarning(x, y),
            debug_resetUndoHint: () => this.debug_resetUndoHint(),
        });

        if(gamedatas.hasOwnProperty('endGameScoring'))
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
    private bgaFormatText(log, args) {
        try {
            log = _(log);
            //no args.processed guard (Riviera's): when BGA formats the same args object a second time, a guarded pass returns the
            //plain *_LOG_STR fallback, a row with no log-class-tag that the log CSS hides (black replaying from the first move lost
            //red's first row). Each row is built from args alone, so building it again is harmless
            if (log && args) {
                // list of special keys we want to replace with images
                const keys = ['TOWERS_PLACED_LOG_STR', 'PASS_LOG_STR', 'GAME_END_LOG_STR'];
                for(let key of keys) {
                    if(key in args) {
                        if(key == 'TOWERS_PLACED_LOG_STR')
                            log = this.logMutationObserver.createLogTowersPlaced(args['player_id'], args['placements'], args['log_spots']).log_html;
                        else if(key == 'PASS_LOG_STR')
                            log = this.logMutationObserver.createLogPlayerPassed(args['player_id']).log_html;
                        else if(key == 'GAME_END_LOG_STR')
                            log = this.logMutationObserver.createLogGameEnd(args['winner_ids'], args['winning_score'], args['end_result'], args['loser_score'], args['endGameScoring']?.scores).log_html;
                    }
                }
            }
        } catch (e) {
            console.error(log,args,"Exception thrown", e.stack);
        }
        return { log, args };
    }
    public divYou(attributes = {}): string {
        let color = this.gamedatas.players[this.myPlayerID].color;
        let html = "<span style=\"font-weight:bold;color:#" + color + ";\" " + this.getAttributesHTML(attributes) + ">" + _("You") + "</span>";
        return html;
    }
    public divColoredPlayer(player_id, attributes = {}, detectYou = true): string {
        if(detectYou && parseInt(player_id) === this.myPlayerID)
            return this.divYou(attributes);

        player_id = player_id.toString();

        let color = this.gamedatas.players[player_id].color;
        let html = "<span style=\"color:#" + color + ";\" " + this.getAttributesHTML(attributes) + ">" + this.gamedatas.players[player_id].name + "</span>";
        return html;
    }
    private getAttributesHTML(attributes): string{ return Object.entries(attributes || {}).map(([key, value]) => `${key}="${value}"`).join(' '); }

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
    public async animateTowerSlide(towerElement: HTMLDivElement, fromDiscRects: DOMRect[], fallbackFromRect: DOMRect, durationMs: number, staggerMs: number = Game.TOWER_DISC_STAGGER, options: SlideOptions = {}, placeholder: HTMLDivElement | null = null, toRectOverride: DOMRect | null = null): Promise<void> {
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
    public async animateTowerSlideAway(towerElement: HTMLDivElement, landingDiscs: (HTMLDivElement | null)[], fallbackToRect: DOMRect, durationMs: number, staggerMs: number = Game.TOWER_DISC_STAGGER, options: SlideOptions = {}): Promise<void> {
        const fromRect = Game.getScreenRect(towerElement);
        const shownOpacity = Game.getShownOpacity(towerElement);
        const discCount = Game.getTowerDiscParts(towerElement).length;

        await Promise.all(Array.from({ length: discCount }, async (_, discIndex) => {
            const slidingClone = this.createDiscSlidingClone(towerElement, discIndex);
            if(shownOpacity < 1)
                slidingClone.style.opacity = shownOpacity.toString();
            const landingDisc = landingDiscs[discIndex] ?? null;
            const toRect = landingDisc ? this.getCloneRectOverDisc(slidingClone, discIndex, Game.getScreenRect(landingDisc)) : fallbackToRect;
            await this.moveSlidingClone(slidingClone, fromRect, toRect, durationMs, { ...options, delayMs: (options.delayMs ?? 0) + (discCount - 1 - discIndex) * staggerMs });
            if(landingDisc){
                landingDisc.style.visibility = null;
                options.onDiscLanded?.(landingDisc);
            }
        }));
    }

    //the on-screen rect the whole copy (a fresh createDiscSlidingClone, untransformed) must cover for its disc discIndex to lie
    //exactly over discRect, a disc of the same art at any size (a reserve stack's): scaled by the discs' widths, aligned on their
    //top-left corners, so the top faces match. Read by getSlidingCloneTransform, which scales by height and centres by width
    private getCloneRectOverDisc(slidingClone: HTMLDivElement, discIndex: number, discRect: DOMRect): DOMRect {
        const boxRect = Game.getScreenRect(slidingClone);
        const cloneDiscRect = Game.getScreenRect(Game.getTowerDiscParts(slidingClone)[discIndex][0]);
        const scale = (cloneDiscRect.width > 0) ? discRect.width / cloneDiscRect.width : 1;
        return new DOMRect(discRect.left - (cloneDiscRect.left - boxRect.left) * scale, discRect.top - (cloneDiscRect.top - boxRect.top) * scale, boxRect.width * scale, boxRect.height * scale);
    }

    //a tower's discs, bottom first, each with what shows and goes with it: the top disc carries the height number
    private static getTowerDiscParts(towerElement: HTMLDivElement): HTMLElement[][] {
        const discs = Array.from(towerElement.querySelectorAll<HTMLElement>(':scope > .tower-disc'));
        const heightNumber = towerElement.querySelector<HTMLElement>(':scope > .tower-height-number');
        return discs.map((disc, discIndex) => (discIndex === discs.length - 1 && heightNumber) ? [disc, heightNumber] : [disc]);
    }

    //a sliding copy of the whole tower showing only one of its discs (and the height number if it is the top one)
    private createDiscSlidingClone(towerElement: HTMLDivElement, discIndex: number): HTMLDivElement {
        const slidingClone = this.createSlidingClone(towerElement);
        Game.getTowerDiscParts(slidingClone).forEach((part, partIndex) => part.forEach(element => element.style.visibility = (partIndex === discIndex) ? null : 'hidden'));
        return slidingClone;
    }

    //element's own opacity times its ancestors'
    private static getShownOpacity(element: HTMLElement): number {
        let opacity = 1;
        for(let node: HTMLElement | null = element; node && node !== document.body; node = node.parentElement)
            opacity *= parseFloat(getComputedStyle(node).opacity);
        return opacity;
    }

    public createSlidingClone(element: HTMLDivElement): HTMLDivElement {
        const slidingClone = element.cloneNode(true) as HTMLDivElement;
        slidingClone.removeAttribute('id');
        slidingClone.classList.add('sliding-clone');
        slidingClone.style.removeProperty('visibility'); //element may already wait hidden in its place
        document.body.appendChild(slidingClone);
        return slidingClone;
    }

    //moves the copy from fromRect to toRect (both on screen), after options.delayMs at its start, then removes it
    private async moveSlidingClone(slidingClone: HTMLDivElement, fromRect: DOMRect, toRect: DOMRect, durationMs: number, options: SlideOptions): Promise<void> {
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
    public getSlidingCloneTransform(slidingClone: HTMLDivElement): (rect: DOMRect) => string {
        const baseRect = Game.getScreenRect(slidingClone); //on screen, untransformed at the viewport's top-left corner
        const cssWidth = parseFloat(getComputedStyle(slidingClone).width); //unrounded, unlike offsetWidth
        const zoom = (cssWidth > 0) ? baseRect.width / cssWidth : 1;

        return (rect: DOMRect): string => {
            const scale = (baseRect.height > 0) ? rect.height / baseRect.height : 1;
            const left = rect.left + (rect.width - baseRect.width * scale) / 2;
            return `translate(${(left - baseRect.left) / zoom}px, ${(rect.top - baseRect.top) / zoom}px) scale(${scale})`;
        };
    }
    public onScreenWidthChange(): void { //BGA's resize hook (window resize, including orientation changes, and BGA's own relayout); also fires once at load
        this.boardHandler?.requestFit(); //batched with the resize and layout observers' fits: one per frame
    }
    public isReplay(): boolean { return typeof g_replayFrom != 'undefined' || g_archive_mode; } //"replay from this move" in an ongoing game, or an archived game
    public isInterfaceLocked(): boolean { return document.body.classList.contains('lockedInterface'); } //gameui.isInterfaceLocked() is not in this framework version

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
    public static getScreenRect(element: Element): DOMRect {
        const rect = element.getBoundingClientRect();
        const model = Game.getZoomRectModel();
        if(!model.positionDivided && !model.sizeDivided)
            return rect;

        const zoom = Game.getEffectiveZoom(element);
        let left = rect.left;
        let top = rect.top;
        if(model.positionDivided){
            const scrollX = window.scrollX;
            const scrollY = window.scrollY;
            if(Game.isScrollAfterZoom(model, scrollX, scrollY)){
                left = (left + scrollX) * zoom - scrollX;
                top = (top + scrollY) * zoom - scrollY;
            }else{
                left *= zoom;
                top *= zoom;
            }
        }
        const sizeScale = model.sizeDivided ? zoom : 1;
        return new DOMRect(left, top, rect.width * sizeScale, rect.height * sizeScale);
    }

    //the product of the zoom of the element and of every ancestor up to <html> (1 where there is none)
    public static getEffectiveZoom(element: Element): number {
        let zoom = 1;
        for(let node: Element | null = element; node; node = node.parentElement){
            const value = getComputedStyle(node).getPropertyValue('zoom').trim();
            const factor = parseFloat(value) / (value.endsWith('%') ? 100 : 1);
            if(factor > 0)
                zoom *= factor;
        }
        return zoom;
    }

    //tested once: a 10px box 10px from its parent's left edge, inside a zoom: 2 box, against the same box with no zoom, both in
    //one host. A screen-px engine measures the zoomed one twice as far and twice as wide; the legacy model measures it the same
    //as the plain one, for its offset and, where it divides sizes too, its width. Comparing the two (never a fixed number) keeps
    //the test right under a zoom on body or html. No zoom support (an older Firefox): nothing to correct
    private static getZoomRectModel(): ZoomRectModel {
        if(Game.zoomRectModel)
            return Game.zoomRectModel;
        if(typeof CSS === 'undefined' || !CSS.supports?.('zoom', '2'))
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

        const isDivided = (zoomedValue: number, plainValue: number): boolean => plainValue > 0 && zoomedValue / plainValue < 1.5; //1 legacy, 2 screen px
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
    private static isScrollAfterZoom(model: ZoomRectModel, scrollX: number, scrollY: number): boolean {
        if(model.scrollAfterZoom !== null)
            return model.scrollAfterZoom;
        const useY = Math.abs(scrollY) >= Math.abs(scrollX);
        const scroll = useY ? scrollY : scrollX;
        if(Math.abs(scroll) < Game.ZOOM_SCROLL_TEST_MIN)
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
        if(Math.min(zoomFirstError, scrollFirstError) > Math.abs(scroll) / 2)
            return true; //neither: not decided, tested again on the next call
        model.scrollAfterZoom = zoomFirstError <= scrollFirstError;
        return model.scrollAfterZoom;
    }

    //[BGA] puts CONTAINER_UNITS_FALLBACK_CLASS on <html> unless container query units resolve our exact pattern: a 200px container
    //declares a custom property with 50cqw inside calc() inside min(), and a child reading it as its width must measure 100px.
    //Game.scss's @supports not (width: 1cqw) already covers a browser without the unit, before any script runs; this also catches
    //one that parses it but resolves it wrong (an early Safari 16), whatever its version. offsetWidth: both boxes are in the same
    //zoom, so BGA's mobile scaling (and WebKit's zoom bug) doesn't matter
    private static detectContainerUnits(): void {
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
    public getGameStateName(): string { return this.gamedatas.gamestate.name; }

    public getRules(): NexoRulesData { return this.gamedatas.rules; }
    public getPlayerColor(playerID: number): string { return this.gamedatas.players[playerID]?.color; }
    public getPlayerName(playerID: number): string { return this.gamedatas.players[playerID]?.name ?? ''; }
    //the disc color of a player's towers, from their BGA color (material.inc.php's DISC_COLOR_BY_PLAYER_COLOR)
    public getDiscColor(playerID: number): DiscColor {
        const playerColor = this.getPlayerColor(playerID) ?? '';
        return this.gamedatas.discColorByPlayerColor?.[playerColor] ?? (playerColor === '000000' ? 'black' : 'red');
    }
    //BGA's final state, or the largest groups already shown (they arrive in EndScore, just before gameEnd)
    public isGameOver(): boolean { return this.getGameStateName() === 'gameEnd' || !!this.endGameScoringHandler?.isDisplayed(); }
    //[BGA] the PASSED stamp shows only while exactly one player is passed: both passed means the game is over, and the
    //end-game display says so. Hidden on both boards once the game is over (live or after a reload)
    public updatePassedStamps(): void {
        const players = Object.values(this.players);
        const passedCount = players.filter(player => player.isPassed()).length;
        const showStamp = passedCount === 1 && !this.isGameOver();
        players.forEach(player => player.showPassedStamp(showStamp && player.isPassed()));
    }
    public getMyPlayerID(): number{ return this.myPlayerID; }

    //[BGA] which top corner of the board a player takes: a player sees themselves on the left, whatever their color, the opponent on
    //the right; a spectator (a replay watched by someone not at the table too) sees red on the left, black on the right, by
    //the players' colors (never their seat order)
    public getTopBarSide(playerID: number): TopBarSide {
        if(!this.bga.players.isCurrentPlayerSpectator() && this.gamedatas.players[this.myPlayerID])
            return (playerID === this.myPlayerID) ? 'left' : 'right';
        return (this.getDiscColor(playerID) === 'red') ? 'left' : 'right';
    }

    //[BGA] the active player's avatar glows on the board's corner: set on entering PlaceTowers (every viewer), cleared at the game's end
    public setActivePlayer(activePlayerID: number | null): void {
        const activeID = (activePlayerID === null) ? null : Number(activePlayerID); //BGA may hand the id over as a string
        for(const player_id in this.players)
            this.players[player_id].setActive(parseInt(player_id) === activeID);
    }

    //[BGA] the scoreboard's "would be" scores while the player drafts (PlaceTowers.update), one per player, or null to hide them all
    public setScorePreviews(scores: Record<number, number> | null): void {
        for(const player_id in this.players)
            this.players[player_id].setScorePreview(scores?.[player_id] ?? null);
    }

    //[BGA] the discs the player's draft would give back to each player (PlaceTowers.update), shown on their count under the
    //stacks as "3+2 Discs", or null to hide them all. Works for either side; only the opponent can ever gain
    public setReserveGainPreviews(gains: Record<number, number> | null): void {
        for(const player_id in this.players)
            this.players[player_id].setReserveGainPreview(gains?.[player_id] ?? 0);
    }

    //[BGA] the discs the player's draft would take from each player's reserve (PlaceTowers.update), shown on their count under
    //the stacks as "25-4 Discs", or null to hide them all. Only the drafting player ever has a cost
    public setReserveCostPreviews(costs: Record<number, number> | null): void {
        for(const player_id in this.players)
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
    public async notif_towersPlaced(args: TowersPlacedArgs) {
        this.players[args.player_id]?.setPassed(false);

        await this.boardHandler.applyPlacements(args.player_id, args.placements);

        for(let player_id in args.reserves)
            this.players[player_id]?.setReserve(args.reserves[player_id]);

        for(let player_id in args.scores)
            this.players[player_id]?.setScore(args.scores[player_id]);

        await this.boardHandler.recenter();
    }

    //[BGA] the automatic pass: the log row, the big PASSED banner flying onto the player board's stamp (the notification
    //lasts as long as it does, so a second pass or the game end waits for it), and the stamp. A player whose stamp already
    //shows gets no banner: it spins in place, holding nothing up (PlayerHandler.animatePass). No banner, no spin with animations off
    //(instantaneous mode, fast replay, a hidden tab) or in a replay: the stamp just applies
    public async notif_playerPassed(args: PlayerPassedArgs) {
        const player = this.players[args.player_id];
        if(!player)
            return;

        player.setReserve(args.reserve);
        await this.showPass(player);
    }

    //a pass on a player board, for the notification and debug_passAnim alike: the big banner flying onto the board's stamp
    //(or the stamp's spin if it already shows), or, with animations off or in a replay, just the stamp
    private async showPass(player: PlayerHandler): Promise<void> {
        if(this.bga.gameui.bgaAnimationsActive() && !this.isReplay())
            await player.animatePass(); //marks the player passed as it lands
        else player.setPassed(true);
    }

    //client-only console helpers, nothing reaches the server (on gameui in setup()): window[0].gameui.debug_passAnim(2).
    //`who` is a turn-order position (1 to 4, by player_no, the same for every viewer) or a player id. The pass plays
    //exactly as a real one: again for the same player, their stamp spins in place; with the other player already passed it is the game-ending pass (the banner fades out)
    public async debug_passAnim(who: number | string): Promise<void> {
        const order = Object.keys(this.gamedatas.players).map(Number).sort((a, b) => Number(this.gamedatas.players[a].player_no) - Number(this.gamedatas.players[b].player_no));
        const value = Number(who);
        const playerID = (Number.isInteger(value) && value >= 1 && value <= 4) ? order[value - 1] : value;
        const player = this.players[playerID];

        if(!player){
            const valid = order.map((id, index) => `${index + 1} or ${id} (${this.getPlayerName(id)})`).join(', ');
            console.warn(`debug_passAnim: no player for ${JSON.stringify(who)}. Use a position or a player id: ${valid}`);
            return;
        }

        await this.showPass(player);
        console.log(`debug_passAnim: done for ${playerID} (${this.getPlayerName(playerID)})`);
    }

    //hides every PASSED stamp (client only), so debug_passAnim can run again from a clean state
    public debug_clearPassed(): void {
        Object.values(this.players).forEach(player => player.setPassed(false));
    }

    //client-only console helper: clicks a tower that answers with a warning (your own, or an enemy tower too high for the discs
    //left), as a player would (the first one, or the one at x y), so its shake and bubble play: window[0].gameui.debug_towerWarning()
    public debug_towerWarning(x?: number, y?: number): void {
        const selector = (x === undefined || y === undefined) ? '#nexo-board .warning-tower' : `#nexo-board .warning-tower[data-x="${x}"][data-y="${y}"]`;
        const tower = document.querySelector<HTMLElement>(selector);
        if(!tower){
            console.warn('debug_towerWarning: no tower with a warning' + (x === undefined ? '' : ` at ${x} ${y}`) + ' (only while you draft your turn)');
            return;
        }
        tower.click();
        console.log(`debug_towerWarning: clicked ${tower.getAttribute('data-x')} ${tower.getAttribute('data-y')}`);
    }

    //client-only console helper: the "Hold to undo all" hint as on a new device (not learned, never shown: localStorage in the
    //game's own frame and the copy in memory) and not yet shown this turn: window[0].gameui.debug_resetUndoHint(). Clearing
    //localStorage from the console's top frame reaches neither
    public debug_resetUndoHint(): void {
        this.boardHandler.resetUndoAllHint();
        this.placeTowers.resetUndoAllHintTurn();
        console.log('debug_resetUndoHint: the hint will show on the next undo tap that leaves towers drafted');
    }

    private async notif_displayEndGameScoring(args: DisplayEndGameScoringArgs) {
        this.endGameScoringHandler.displayEndGameScore(args.endGameScoring);
    }
}
