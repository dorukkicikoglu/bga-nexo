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
import { Game } from "./Game";

//one of the three places on the board's top edge that show the scoring highlight: the scoreboard (both players' areas) or a
//player's side (their avatar, reserve and the band up to the scoreboard: their own area alone)
type ScoreHighlightZone = {
    key: string; //'scoreboard', 'left' or 'right' (the side's data-side)
    element: HTMLElement;
    playerIDs: number[];
};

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
export class ScoreHighlightHandler {
    private static readonly TAP_MOVE_TOLERANCE = 10; //px: a finger moving further is scrolling, not tapping

    private zones: ScoreHighlightZone[] = [];
    private shown: ScoreHighlightZone | null = null; //the zone whose highlight shows
    private tooltipZone: ScoreHighlightZone | null = null; //the side whose touch tooltip is open (with its highlight, or alone once the game is over)
    private highlightOff: boolean = false; //the game is over (disable)
    private tapStart: { zone: ScoreHighlightZone; pointerId: number; x: number; y: number; } | null = null; //a touch on a zone, until it lifts
    private swallowBoardClick: boolean = false; //a touch on the board's column cleared the highlight: its click does nothing else
    private hoverTimer: number = 0; //a mouse or pen's wait before the highlight starts (Game.SCORE_HIGHLIGHT_HOVER_DELAY), 0 when none
    private hoverZone: ScoreHighlightZone | null = null; //the zone the pointer is in while it waits: the one shown when the wait ends

    constructor(private game: Game) {
        this.zones = this.getZones();
        if(this.zones.length === 0)
            return;

        for(const zone of this.zones){
            zone.element.addEventListener('pointerenter', (event: PointerEvent) => this.onPointerEnter(event, zone), { passive: true });
            zone.element.addEventListener('pointerleave', (event: PointerEvent) => this.onPointerLeave(event), { passive: true });
            zone.element.addEventListener('contextmenu', (event: Event) => event.preventDefault()); //a long touch is a tap here: no browser menu
        }
        document.addEventListener('pointerdown', (event: PointerEvent) => this.onDocumentPointerDown(event), { capture: true, passive: true });
        document.addEventListener('pointerup', (event: PointerEvent) => this.onDocumentPointerUp(event), { capture: true, passive: true });
        document.addEventListener('pointercancel', () => { this.tapStart = null; }, { capture: true, passive: true }); //the browser took the touch over to scroll
        document.addEventListener('click', (event: MouseEvent) => this.onDocumentClick(event), { capture: true }); //capture: before any listener on the board
    }

    //the scoreboard (both players) and each player's side (that player alone, whichever side Game.getTopBarSide put them on)
    private getZones(): ScoreHighlightZone[] {
        const playerIDs = Object.keys(this.game.players).map(Number);
        const zones: ScoreHighlightZone[] = [];
        const scoreboard = document.querySelector<HTMLElement>('#nexo-top-bar .top-bar-scoreboard');
        if(scoreboard)
            zones.push({ key: 'scoreboard', element: scoreboard, playerIDs: playerIDs });
        for(const side of ['left', 'right'] as TopBarSide[]){
            const sideElement = document.querySelector<HTMLElement>(`#nexo-top-bar .top-bar-player[data-side="${side}"]`);
            const sidePlayerIDs = playerIDs.filter(player_id => this.game.getTopBarSide(player_id) === side);
            if(sideElement && sidePlayerIDs.length > 0)
                zones.push({ key: side, element: sideElement, playerIDs: sidePlayerIDs });
        }
        return zones;
    }

    private getZoneAt(target: EventTarget | null): ScoreHighlightZone | null {
        return (target instanceof Node) ? (this.zones.find(zone => zone.element.contains(target)) ?? null) : null;
    }

    private isGameOver(): boolean { return this.highlightOff || this.game.isGameOver(); }

    //the game is over: the end-game display takes over, so no highlight shows any more, for good (live, or from setup after a
    //reload); a side's touch tooltip still opens on its own
    public disable(): void {
        this.clear();
        this.highlightOff = true;
    }

    //the highlight and the touch tooltip, both gone, and a hover still waiting to start it: every way it ends (leaving the zones, the
    //turn changing, towers starting to fly, the game's end) goes through here
    public clear(): void {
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
    private onPointerEnter(event: PointerEvent, zone: ScoreHighlightZone): void {
        if(event.pointerType === 'touch')
            return;
        if(this.shown){
            this.show(zone);
            return;
        }
        this.hoverZone = zone;
        if(!this.hoverTimer)
            this.hoverTimer = window.setTimeout(() => {
                const hoverZone = this.hoverZone;
                this.hoverTimer = 0;
                this.hoverZone = null;
                if(hoverZone)
                    this.show(hoverZone);
            }, Game.SCORE_HIGHLIGHT_HOVER_DELAY);
    }

    //into another zone: its pointerenter switches, or takes over the wait (this one comes first), so nothing clears in between.
    //Anywhere else: the highlight goes at once, and a wait is cancelled
    private onPointerLeave(event: PointerEvent): void {
        if(event.pointerType === 'touch' || this.getZoneAt(event.relatedTarget))
            return;
        this.clear();
    }

    private cancelHover(): void {
        window.clearTimeout(this.hoverTimer);
        this.hoverTimer = 0;
        this.hoverZone = null;
    }

    private onDocumentPointerDown(event: PointerEvent): void {
        this.swallowBoardClick = false;
        this.tapStart = null;
        if(event.pointerType !== 'touch')
            return;

        const zone = this.getZoneAt(event.target);
        if(zone){ //a tap starting on a zone: decided when it lifts (onDocumentPointerUp)
            this.tapStart = { zone, pointerId: event.pointerId, x: event.clientX, y: event.clientY };
            return;
        }
        if(!this.shown && !this.tooltipZone)
            return;
        this.swallowBoardClick = !this.game.tooltipHandler?.isInTouchTooltip(event.target) && !!(event.target as Element | null)?.closest?.('#nexo-board-column');
        this.clear();
    }

    //a tap on a zone, of any length: lifted where it started (a finger that moved is scrolling)
    private onDocumentPointerUp(event: PointerEvent): void {
        const tapStart = this.tapStart;
        this.tapStart = null;
        if(!tapStart || event.pointerId !== tapStart.pointerId || Math.hypot(event.clientX - tapStart.x, event.clientY - tapStart.y) > ScoreHighlightHandler.TAP_MOVE_TOLERANCE)
            return;
        this.onTap(tapStart.zone);
    }

    //the same zone again: everything off. Another zone: its highlight (a switch: no clear in between, so the saved view stays) and,
    //for a side on a touch-only device, its touch tooltip; the scoreboard closes the tooltip. Once the game is over, a side's
    //tooltip alone
    private onTap(zone: ScoreHighlightZone): void {
        if((this.shown ?? this.tooltipZone) === zone){
            this.clear();
            return;
        }

        const gameOver = this.isGameOver();
        if(!gameOver)
            this.show(zone);
        const isSide = zone.key !== 'scoreboard';
        const withTooltip = isSide && !!this.game.tooltipHandler?.isTouchOnly() && (gameOver || this.shown === zone);
        if(withTooltip){
            this.tooltipZone = zone;
            this.game.tooltipHandler.showTouchTooltip(zone.playerIDs[0], zone.element);
        }
        else {
            this.tooltipZone = null;
            this.game.tooltipHandler?.hideTouchTooltip();
        }
    }

    //the click of a touch that ended the highlight on the board's column: it only ended the highlight (no draft, no undo, no confirm)
    private onDocumentClick(event: MouseEvent): void {
        if(!this.swallowBoardClick)
            return;
        this.swallowBoardClick = false;
        if((event.target as Element | null)?.closest?.('#nexo-board-column')){
            event.preventDefault();
            event.stopImmediatePropagation();
        }
    }

    //[BGA] a player's side shown alone dims the other side of the top edge too (their avatar, reserve and its count and PASSED
    //stamp, and their score), like the board's dimmed towers (Game.scss: .score-highlight-dimmed, a filter only, so clicks and
    //the touch tooltip are untouched); the scoreboard dims nothing, nor does no zone. A switch moves the class, so both fade
    private dimTopBarSides(zone: ScoreHighlightZone | null): void {
        const dimmedSide = (zone && zone.key !== 'scoreboard') ? (zone.key === 'left' ? 'right' : 'left') : null;
        for(const side of ['left', 'right'] as TopBarSide[]){
            const dim = side === dimmedSide;
            document.querySelector(`#nexo-top-bar .top-bar-player[data-side="${side}"]`)?.classList.toggle('score-highlight-dimmed', dim);
            document.querySelector(`#nexo-top-bar .top-bar-score[data-side="${side}"]`)?.classList.toggle('score-highlight-dimmed', dim);
        }
    }

    //a zone's highlight, from nothing or switching from another zone: a new start either way, so its towers hop once
    private show(zone: ScoreHighlightZone): void {
        if(this.isGameOver()){ //never expected: disable came first
            this.disable();
            return;
        }
        if(this.shown === zone || this.game.boardHandler.isApplyingPlacements())
            return;

        const hideDraft = this.game.placeTowers?.hasDraftToHide() ?? false;
        if(!this.game.boardHandler.showScoringTowers(zone.playerIDs, hideDraft))
            return;
        this.shown = zone;
        this.dimTopBarSides(zone);
        this.game.boardHandler.hopScoringTowers(); //once per start or switch: never again while it stays on
        if(hideDraft)
            this.game.confirmPopover.close(); //a question about the draft, which is hidden: the confirm button asks again
    }
}
