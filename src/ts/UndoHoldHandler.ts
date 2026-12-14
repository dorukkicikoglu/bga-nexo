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
import { Game } from "./Game";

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
export class UndoHoldHandler {
    private button: HTMLButtonElement | null = null;
    private onHold: (() => void) | null = null;
    private listeners: AbortController | null = null;
    private press: { pointerID: number; scale: number; timers: number[]; completing: boolean; listeners: AbortController; } | null = null;
    private ghost: { overlay: HTMLElement; copy: HTMLElement; source: HTMLElement; scale: number; drainTimer: number | null; } | null = null;
    private repositionFrame: number | null = null;
    private suppressClick: boolean = false; //the press was a cancelled or completed hold: its click is not a tap
    private clickSwallow: AbortController | null = null; //after a completed hold, until the click that follows the release
    //[BGA] the "Hold to undo all" hint's bookkeeping, also kept in memory for when storage is off (private browsing): a hold that
    //undid everything (learned) ends it for good, and it shows at most Game.UNDO_ALL_HINT_MAX_SHOWS times
    private hintLearned: boolean = UndoHoldHandler.readStorage(UndoHoldHandler.HINT_LEARNED_STORAGE_KEY) === '1';
    private hintShows: number = parseInt(UndoHoldHandler.readStorage(UndoHoldHandler.HINT_SHOWN_STORAGE_KEY) ?? '0') || 0;
    private static readonly HINT_LEARNED_STORAGE_KEY = 'nexo.undoAllLearned';
    private static readonly HINT_SHOWN_STORAGE_KEY = 'nexo.undoAllHintShown';

    constructor(private game: Game) {
    }

    //the undo button just built; onHold takes the whole draft back
    public attach(button: HTMLButtonElement, onHold: () => void): void {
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
        button.addEventListener('pointerdown', (event: PointerEvent) => this.onPointerDown(event), { signal });
        button.addEventListener('pointerleave', (event: PointerEvent) => { //once the copy shows, the pointer may leave the button and stay on the copy
            if(!this.ghost)
                this.cancel(event.pointerId);
        }, { signal });
        button.addEventListener('contextmenu', (event: MouseEvent) => event.preventDefault(), { signal }); //a long press opens no menu
        button.addEventListener('keydown', () => { this.suppressClick = false; }, { signal }); //Enter or Space is always a tap
    }

    //the board rebuilt its controls (or the draft ended): any press on the old button ends with nothing undone, its copy gone at
    //once. A completed hold's click swallow stays: its own undo is what rebuilt them
    public detach(): void {
        this.clearPress();
        this.removeGhost();
        this.listeners?.abort();
        this.listeners = null;
        this.button = null;
        this.onHold = null;
    }

    //[BGA] asked by BoardHandler before it shows the "Hold to undo all" hint: false once learned or shown its last time; true
    //counts this showing
    public takeHintTurn(): boolean {
        if(this.hintLearned || this.hintShows >= Game.UNDO_ALL_HINT_MAX_SHOWS)
            return false;
        this.hintShows++;
        UndoHoldHandler.writeStorage(UndoHoldHandler.HINT_SHOWN_STORAGE_KEY, this.hintShows.toString());
        return true;
    }

    private markHintLearned(): void {
        this.hintLearned = true;
        UndoHoldHandler.writeStorage(UndoHoldHandler.HINT_LEARNED_STORAGE_KEY, '1');
    }

    //[BGA] the hint as on a new device: not learned, never shown (storage and memory). Game.debug_resetUndoHint (console)
    public resetHint(): void {
        this.hintLearned = false;
        this.hintShows = 0;
        [UndoHoldHandler.HINT_LEARNED_STORAGE_KEY, UndoHoldHandler.HINT_SHOWN_STORAGE_KEY].forEach(key => {
            try {
                window.localStorage.removeItem(key);
            } catch(error) {}
        });
    }

    private static readStorage(key: string): string | null {
        try {
            return window.localStorage.getItem(key);
        } catch(error) {
            return null;
        }
    }

    private static writeStorage(key: string, value: string): void {
        try {
            window.localStorage.setItem(key, value);
        } catch(error) {} //storage off (private browsing): kept for this page only
    }

    //asked by the button's click listener: whether this click is a tap (undo the active tower), never one ending a hold
    public isTap(): boolean {
        const tap = !this.suppressClick && !this.press;
        this.suppressClick = false;
        return tap;
    }

    private onPointerDown(event: PointerEvent): void {
        const button = this.button;
        if(!button || this.press || button.disabled || (event.pointerType === 'mouse' && event.button !== 0))
            return;
        this.removeGhost(); //a cancelled hold's copy still draining
        this.suppressClick = false;
        //touch captures the pointer on the button implicitly: released, so a finger sliding off fires pointerleave. Not every
        //browser lets go of it, so a move off the button (and off its grown copy) cancels too
        if(button.hasPointerCapture(event.pointerId))
            button.releasePointerCapture(event.pointerId);
        const listeners = new AbortController();
        const signal = listeners.signal;
        const pointerID = event.pointerId;
        window.addEventListener('pointermove', (moveEvent: PointerEvent) => {
            if(moveEvent.pointerId === pointerID && !this.isOverButton(moveEvent))
                this.cancel(pointerID);
        }, { capture: true, passive: true, signal });
        window.addEventListener('pointerup', (upEvent: PointerEvent) => this.onPointerUp(upEvent), { capture: true, signal });
        window.addEventListener('pointercancel', (cancelEvent: PointerEvent) => this.cancel(cancelEvent.pointerId), { capture: true, signal });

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
    private onPointerUp(event: PointerEvent): void {
        if(!this.press || this.press.pointerID !== event.pointerId || this.press.completing)
            return;
        if(this.ghost)
            this.cancel(event.pointerId);
        else this.clearPress();
    }

    //nothing undone: the fill drains and the copy shrinks back (Game.scss transitions), and the press's click, if any, is not a tap
    private cancel(pointerID: number): void {
        if(!this.press || this.press.pointerID !== pointerID || this.press.completing)
            return;
        this.clearPress();
        this.suppressClick = true;
        this.releaseGhost();
    }

    private clearPress(): void {
        this.press?.timers.forEach(timer => window.clearTimeout(timer));
        this.press?.listeners.abort();
        this.press = null;
        if(this.repositionFrame !== null){
            cancelAnimationFrame(this.repositionFrame);
            this.repositionFrame = null;
        }
    }

    //the pointer (screen px) is on the button or on its copy as drawn, grown and nudged included
    private isOverButton(event: PointerEvent): boolean {
        const boxes = [this.button, this.ghost?.copy].filter((element): element is HTMLElement => !!element).map(element => Game.getScreenRect(element));
        return boxes.some(rect => event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom);
    }

    //the tap window is over: the copy takes the button's place, then grows and fills (.undo-holding)
    private showGhost(): void {
        const button = this.button;
        if(!this.press || !button)
            return;
        const overlay = document.createElement('div');
        overlay.className = 'undo-hold-overlay';
        const copy = button.cloneNode(true) as HTMLElement; //its inline timings come along; no listener does
        copy.removeAttribute('title');
        copy.removeAttribute('aria-label');
        copy.setAttribute('aria-hidden', 'true');
        copy.tabIndex = -1;
        copy.addEventListener('contextmenu', (event: MouseEvent) => event.preventDefault());
        overlay.appendChild(copy);
        document.body.appendChild(overlay);
        this.ghost = { overlay: overlay, copy: copy, source: button, scale: this.press.scale, drainTimer: null };
        this.placeGhost();
        button.classList.add('undo-hold-source');
        copy.getBoundingClientRect(); //the transitions start from the button's own look
        copy.classList.add('undo-holding');

        //the copy is fixed: placed again if the page or a scrolling ancestor moves the button meanwhile, once per frame
        const reposition = () => {
            if(this.repositionFrame === null)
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
    private placeGhost(): void {
        const ghost = this.ghost;
        if(!ghost || !ghost.source.isConnected)
            return;
        const rect = Game.getScreenRect(ghost.source);
        const zoom = Game.getEffectiveZoom(ghost.overlay) || 1;
        const margin = Game.UNDO_HOLD_VIEWPORT_MARGIN;
        const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
        const grownWidth = rect.width * ghost.scale;
        const grownLeft = rect.left + (rect.width - grownWidth) / 2;
        const grownRight = grownLeft + grownWidth;
        let shiftX = 0;
        if(grownLeft < margin)
            shiftX = margin - grownLeft;
        else if(grownRight > viewportWidth - margin)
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
    private releaseGhost(): void {
        const ghost = this.ghost;
        if(!ghost || ghost.drainTimer !== null)
            return;
        ghost.copy.classList.remove('undo-holding', 'undo-hold-pulse');
        ghost.drainTimer = window.setTimeout(() => this.removeGhost(), Game.UNDO_HOLD_DRAIN_DURATION);
    }

    private removeGhost(): void {
        const ghost = this.ghost;
        if(!ghost)
            return;
        if(ghost.drainTimer !== null)
            window.clearTimeout(ghost.drainTimer);
        ghost.overlay.remove();
        ghost.source.classList.remove('undo-hold-source');
        this.ghost = null;
    }

    //the fill has reached the top: undo everything now, without waiting for the release
    private completeHold(): void {
        const button = this.button;
        const onHold = this.onHold;
        if(!this.press || !button || !onHold)
            return;
        this.press.completing = true;
        this.press.listeners.abort(); //full: sliding off no longer cancels, and the release does nothing more
        this.suppressClick = true;
        this.swallowNextClick(this.press.pointerID);
        this.markHintLearned(); //[BGA] the hold has been found: no more "Hold to undo all" hint
        try {
            navigator.vibrate?.(Game.UNDO_HOLD_VIBRATION);
        } catch(error) {} //not every browser allows it

        const finish = () => {
            this.clearPress();
            onHold(); //PlaceTowers rebuilds the controls: this button and its copy go with the drafted discs (detach)
            if(button.isConnected) //nothing was undone (the draft could not change): back to normal
                this.releaseGhost();
        };
        const animate = this.game.bga.gameui.bgaAnimationsActive() && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if(!animate || !this.ghost){
            finish();
            return;
        }
        this.ghost.copy.classList.add('undo-hold-pulse');
        this.press.timers.push(window.setTimeout(finish, Game.UNDO_HOLD_PULSE_DURATION));
    }

    //the click that follows a completed hold's release does nothing, wherever it lands (the button is gone by then); given up
    //UNDO_HOLD_CLICK_SWALLOW_WINDOW after the release if no click comes
    private swallowNextClick(pointerID: number): void {
        this.clickSwallow?.abort();
        const swallow = new AbortController();
        this.clickSwallow = swallow;
        const end = () => {
            swallow.abort();
            if(this.clickSwallow === swallow)
                this.clickSwallow = null;
        };
        document.addEventListener('click', (event: MouseEvent) => {
            event.stopImmediatePropagation();
            event.preventDefault();
            end();
        }, { capture: true, signal: swallow.signal });
        const onRelease = (event: PointerEvent) => {
            if(event.pointerId === pointerID)
                window.setTimeout(end, Game.UNDO_HOLD_CLICK_SWALLOW_WINDOW);
        };
        window.addEventListener('pointerup', onRelease, { capture: true, signal: swallow.signal });
        window.addEventListener('pointercancel', onRelease, { capture: true, signal: swallow.signal });
    }
}
