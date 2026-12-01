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
import { Game } from "./Game";

type PopoverPlacement = 'below' | 'above';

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
export class ConfirmPopover {
    private static readonly FLOATING_SCAN_STEP = 12; //screen px between the points getFloatingObstacle hit-tests in the card's place (BackgroundHandler's FLOATING_BUTTONS_SCAN_STEP)
    private static readonly FLOATING_MAX_HEIGHT_SHARE = 0.4; //of the window: anything fixed taller is not a floating button (the loading screen, an open chat window; BackgroundHandler's)

    private popoverElement: HTMLDivElement | null = null;
    private onConfirm: (() => void) | null = null;
    private repositionFrame: number = 0;

    private readonly pointerDownListener = (event: PointerEvent) => this.onDocumentPointerDown(event);
    private readonly keyDownListener = (event: KeyboardEvent) => this.onDocumentKeyDown(event);
    private readonly viewportChangeListener = () => this.scheduleReposition();

    constructor(private game: Game) {
    }

    public isOpen(): boolean { return !!this.popoverElement; }

    //opens the card under the confirm button (closing any other first); onConfirm sends the turn
    public open(onConfirm: () => void): void {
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
        buttons.append( //Cancel on the left, Confirm on the right, on one line
            this.createButton('bgabutton_gray confirm-popover-cancel', _('Cancel'), () => this.close()), //BGA's secondary button
            this.createButton('bgabutton_blue confirm-popover-confirm', _('Confirm'), () => this.confirm()), //BGA's primary button, recoloured green in Game.scss
        );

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
    public close(): void {
        if(this.repositionFrame){
            cancelAnimationFrame(this.repositionFrame);
            this.repositionFrame = 0;
        }
        this.removeListeners();
        this.popoverElement?.remove();
        this.popoverElement = null;
        this.onConfirm = null;
    }

    //"Confirm", or a second press of the board's confirm button while open (PlaceTowers)
    public confirm(): void {
        const onConfirm = this.onConfirm;
        this.close();
        onConfirm?.();
    }

    //one of BGA's own buttons (.bgabutton plus its color class in className), so it follows BGA's look
    private createButton(className: string, label: string, onClick: () => void): HTMLButtonElement {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'bgabutton confirm-popover-button ' + className;
        button.textContent = label;
        button.addEventListener('click', (event: MouseEvent) => {
            event.stopPropagation();
            onClick();
        });
        return button;
    }

    private addListeners(): void {
        document.addEventListener('pointerdown', this.pointerDownListener, true);
        document.addEventListener('keydown', this.keyDownListener);
        window.addEventListener('scroll', this.viewportChangeListener, true); //capture: any scrolling ancestor, not only the page
        window.addEventListener('resize', this.viewportChangeListener);
    }

    private removeListeners(): void {
        document.removeEventListener('pointerdown', this.pointerDownListener, true);
        document.removeEventListener('keydown', this.keyDownListener);
        window.removeEventListener('scroll', this.viewportChangeListener, true);
        window.removeEventListener('resize', this.viewportChangeListener);
    }

    //outside the card: closed. Not on the board's confirm button, whose click (after this pointer down) confirms
    private onDocumentPointerDown(event: PointerEvent): void {
        const target = event.target as HTMLElement;
        if(!this.popoverElement || this.popoverElement.contains(target) || target.closest?.('#nexo-board .pending-confirm-button'))
            return;
        this.close();
    }

    //never while typing (BGA's chat)
    private onDocumentKeyDown(event: KeyboardEvent): void {
        const target = event.target as HTMLElement;
        if(event.key !== 'Escape' || target?.closest?.('input, textarea, select, [contenteditable="true"]'))
            return;
        event.preventDefault();
        this.close();
    }

    private scheduleReposition(): void {
        if(!this.popoverElement || this.repositionFrame)
            return;
        this.repositionFrame = requestAnimationFrame(() => {
            this.repositionFrame = 0;
            this.reposition();
        });
    }

    //below the confirm button when the card fits there and misses BGA's floating buttons, else above it (else wherever has more
    //room), then kept inside the game area and the viewport across (the viewport alone when the game area is narrower than the
    //card) and inside the viewport down (below a fixed BGA top bar). The arrow keeps pointing at the button's centre
    private reposition(): void {
        if(!this.popoverElement)
            return;

        const anchor = this.game.boardHandler.getConfirmButton();
        if(!anchor){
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
        if(gameAreaRect){
            const areaMinLeft = Math.max(minLeft, gameAreaRect.left + margin);
            const areaMaxLeft = Math.min(maxLeft, gameAreaRect.right - margin - width);
            if(areaMinLeft <= areaMaxLeft){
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
        const clampTop = (candidate: number): number => Math.max(minTop, Math.min(candidate, viewportHeight - margin - height));
        let placement: PopoverPlacement = (roomBelow >= height || roomBelow >= roomAbove + height) ? 'below' : 'above';
        if(placement === 'below' && roomAbove >= height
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
    private getFloatingObstacle(place: DOMRect, anchorRect: DOMRect): Element | null {
        if(typeof document.elementsFromPoint !== 'function' || !(place.width > 0) || !(place.height > 0))
            return null;

        const root = document.documentElement;
        const maxHeight = window.innerHeight * ConfirmPopover.FLOATING_MAX_HEIGHT_SHARE;
        const anchorCenterY = anchorRect.top + anchorRect.height / 2;
        const fixedRoots = new Map<Element, Element | null>(); //each element's nearest position: fixed ancestor (or itself), null if none
        const getFixedRoot = (element: Element): Element | null => {
            if(fixedRoots.has(element))
                return fixedRoots.get(element);
            const fixedRoot = element === document.body || element === root ? null
                : getComputedStyle(element).position === 'fixed' ? element
                : element.parentElement ? getFixedRoot(element.parentElement) : null;
            fixedRoots.set(element, fixedRoot);
            return fixedRoot;
        };
        const isObstacle = (element: Element): boolean => {
            if(this.popoverElement?.contains(element))
                return false;
            const fixedRoot = getFixedRoot(element);
            if(!fixedRoot || Game.getScreenRect(fixedRoot).height > maxHeight)
                return false;
            const rect = Game.getScreenRect(element);
            return rect.height > 0 && rect.height <= maxHeight && rect.top + rect.height / 2 > anchorCenterY;
        };

        const step = ConfirmPopover.FLOATING_SCAN_STEP;
        const getPoints = (start: number, size: number): number[] => {
            const points: number[] = [];
            for(let offset = 1; offset < size - 1; offset += step)
                points.push(start + offset);
            points.push(start + size - 1);
            return points;
        };
        const xs = getPoints(place.left, place.width);
        for(const y of getPoints(place.top, place.height)){
            for(const x of xs){
                const obstacle = document.elementsFromPoint(x, y).find(isObstacle);
                if(obstacle)
                    return obstacle;
            }
        }
        return null;
    }

    //the card never goes under BGA's top bar when it is fixed (it paints over everything on mobile)
    private getMinTop(margin: number): number {
        const topBar = document.getElementById('topbar');
        if(!topBar || getComputedStyle(topBar).position !== 'fixed')
            return margin;
        return Math.max(margin, Game.getScreenRect(topBar).bottom + margin);
    }
}
