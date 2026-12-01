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
import { Game } from "./Game";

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
export class TooltipHandler{
    private static readonly TOOLTIP_DELAY = 400;
    private static readonly TOUCH_ONLY_QUERY = '(hover: none)';
    private static readonly TOUCH_TOOLTIP_EDGE_MARGIN = 6; //screen px kept between the touch tooltip and the board's left and right edges
    private static readonly TOUCH_TOOLTIP_ARROW_MARGIN = 8; //screen px kept between its arrow and its own corners

    private touchOnly: boolean = window.matchMedia(TooltipHandler.TOUCH_ONLY_QUERY).matches;
    private reserveTooltipHTML: Record<number, string> = {}; //each player's reserve text, kept current even while no BGA tooltip shows it
    private touchTooltip: { element: HTMLDivElement; playerID: number; } | null = null;
    private touchTooltipSide: HTMLElement | null = null; //the open touch tooltip's player side, which it sits under
    private touchTooltipFrame: number = 0;
    private readonly viewportChangeListener = () => this.scheduleTouchTooltipPlacement();

    constructor(private game: Game) {
        this.addTooltipsToBoards();
        window.matchMedia(TooltipHandler.TOUCH_ONLY_QUERY).addEventListener('change', (event: MediaQueryListEvent) => this.syncTouchOnly(event.matches));
	}

    public isTouchOnly(): boolean { return this.touchOnly; }

    private addTooltipsToBoards(){
        for(const player_id in this.game.players){
            this.updateReserveTooltip(parseInt(player_id), this.game.players[player_id].getReserve());
            this.addTopEdgeTooltips(parseInt(player_id));

            //BGA's score: the largest group
            const scoreElement = document.getElementById('player_score_' + player_id);
            if(scoreElement)
                this.game.bga.gameui.addTooltip(scoreElement.id, _('Score: the number of towers in your largest area of orthogonally connected towers'), '', TooltipHandler.TOOLTIP_DELAY);
        }
    }

    //the one text of the PASSED stamp, BGA's tooltip on desktop and the touch tooltip alike
    private static getPassedStampText(): string { return _('No valid move on the last turn: passed automatically. Back in the game as soon as a move is possible.'); }

    //the reserve and PASSED stamp BGA tooltips on the board's top edge, none on touch-only devices (the touch tooltip shows them there)
    private addTopEdgeTooltips(playerID: number): void {
        if(this.touchOnly)
            return;
        this.game.bga.gameui.addTooltipHtml('reserve-stacks-' + playerID, this.reserveTooltipHTML[playerID] ?? '', TooltipHandler.TOOLTIP_DELAY);
        this.game.bga.gameui.addTooltip('passed-stamp-' + playerID, TooltipHandler.getPassedStampText(), '', TooltipHandler.TOOLTIP_DELAY);
    }

    //the device can now hover, or no longer can: BGA's tooltips or the touch tooltip on the board's top edge, whichever fits
    private syncTouchOnly(touchOnly: boolean): void {
        if(touchOnly === this.touchOnly)
            return;
        this.touchOnly = touchOnly;
        this.hideTouchTooltip();
        for(const player_id in this.game.players){
            if(touchOnly){
                this.game.bga.gameui.removeTooltip('reserve-stacks-' + player_id);
                this.game.bga.gameui.removeTooltip('passed-stamp-' + player_id);
            }
            else this.addTopEdgeTooltips(parseInt(player_id));
        }
    }

    //the reserve stacks: the exact number of discs left, kept current by PlayerHandler on every change (adding a tooltip to the
    //same id again replaces it, like Riviera's updateDieTooltip). The touch tooltip reads the same HTML
    public updateReserveTooltip(playerID: number, reserve: number): void {
        const countText = (reserve === 1) ? _('1 disc left') : _('${count} discs left').replace('${count}', reserve.toString());
        this.reserveTooltipHTML[playerID] = `<b>${countText}</b><br>${_('Discs in reserve. Discs of a replaced tower come back here.')}`;
        if(!this.touchOnly)
            this.game.bga.gameui.addTooltipHtml('reserve-stacks-' + playerID, this.reserveTooltipHTML[playerID], TooltipHandler.TOOLTIP_DELAY);
        if(this.touchTooltip?.playerID === playerID)
            this.fillTouchTooltip(); //never expected (a reserve changes with a turn, which closes it), but never stale
    }

    //[BGA] the touch tooltip's text: the reserve's, then the PASSED stamp's while that stamp shows (the desktop's two tooltips, in one)
    private getTouchTooltipHTML(playerID: number): string {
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
    public showTouchTooltip(playerID: number, sideElement: HTMLElement): void {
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

    public hideTouchTooltip(): void {
        if(!this.touchTooltip)
            return;
        if(this.touchTooltipFrame){
            cancelAnimationFrame(this.touchTooltipFrame);
            this.touchTooltipFrame = 0;
        }
        window.removeEventListener('scroll', this.viewportChangeListener, true);
        window.removeEventListener('resize', this.viewportChangeListener);
        this.touchTooltip.element.remove();
        this.touchTooltip = null;
        this.touchTooltipSide = null;
    }

    public isTouchTooltipOpen(): boolean { return !!this.touchTooltip; }
    public isInTouchTooltip(target: EventTarget | null): boolean { return !!this.touchTooltip && target instanceof Node && this.touchTooltip.element.contains(target); }

    private fillTouchTooltip(): void {
        if(!this.touchTooltip)
            return;
        this.touchTooltip.element.querySelector('.dijitTooltipContainer').innerHTML = this.getTouchTooltipHTML(this.touchTooltip.playerID);
    }

    private scheduleTouchTooltipPlacement(): void {
        if(!this.touchTooltip || this.touchTooltipFrame)
            return;
        this.touchTooltipFrame = requestAnimationFrame(() => {
            this.touchTooltipFrame = 0;
            this.placeTouchTooltip();
        });
    }

    //its top on the side's bottom edge (or the reserve count label's, mobile only, which reaches a little below it), its arrow over
    //the reserve's centre, shifted sideways only to stay inside the board's width
    private placeTouchTooltip(): void {
        const element = this.touchTooltip?.element;
        const side = this.touchTooltipSide;
        const board = document.getElementById('nexo-board');
        if(!element || !side || !board)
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
        const countLabelBottom = countLabel ? Game.getScreenRect(countLabel).bottom : 0; //0 when hidden (desktop)
        element.style.top = `${Math.max(sideRect.bottom, countLabelBottom)}px`;

        const connector = element.querySelector('.dijitTooltipConnector') as HTMLElement;
        const connectorWidth = Game.getScreenRect(connector).width;
        const arrowLeft = Math.min(width - TooltipHandler.TOUCH_TOOLTIP_ARROW_MARGIN - connectorWidth, Math.max(TooltipHandler.TOUCH_TOOLTIP_ARROW_MARGIN, anchorX - left - connectorWidth / 2));
        connector.style.left = `${arrowLeft}px`;
    }
}
