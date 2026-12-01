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
 * click undoes the active tower as before (isTap). Held longer: the button grows and fills bottom to top (.undo-holding,
 * Game.scss), the fill reaching the top at Game.UNDO_HOLD_DURATION, when the hold completes without waiting for the release:
 * a vibration, one pulse (.undo-hold-pulse, none with animations off or reduced motion), then onHold (PlaceTowers.undoAllClicked),
 * and the click that follows the release is swallowed. Let go before that, slide off the button, or a pointercancel: nothing is
 * undone, the fill drains and the button shrinks back (CSS transitions, so it reverses from wherever it was). Sliding off is
 * pointerleave or, where the touch stays captured on the button, a pointermove outside its box. One undo button
 * at a time: attach() takes the new one each time the board rebuilds its controls, and drops any press on the old one
 */
export class UndoHoldHandler {
    private button: HTMLButtonElement | null = null;
    private onHold: (() => void) | null = null;
    private listeners: AbortController | null = null;
    private press: { pointerID: number; timers: number[]; completing: boolean; moves: AbortController; } | null = null;
    private suppressClick: boolean = false; //the press was a cancelled or completed hold: its click is not a tap
    private clickSwallow: AbortController | null = null; //after a completed hold, until the click that follows the release

    constructor(private game: Game) {
    }

    //the undo button just built; onHold takes the whole draft back
    public attach(button: HTMLButtonElement, onHold: () => void): void {
        this.detach();
        this.button = button;
        this.onHold = onHold;
        this.suppressClick = false;
        button.style.setProperty('--undo-hold-fill-duration', `${Game.UNDO_HOLD_DURATION - Game.UNDO_HOLD_TAP_WINDOW}ms`);
        button.style.setProperty('--undo-hold-pulse-duration', `${Game.UNDO_HOLD_PULSE_DURATION}ms`);

        this.listeners = new AbortController();
        const signal = this.listeners.signal;
        button.addEventListener('pointerdown', (event: PointerEvent) => this.onPointerDown(event), { signal });
        button.addEventListener('pointerup', (event: PointerEvent) => this.onPointerUp(event), { signal });
        button.addEventListener('pointercancel', (event: PointerEvent) => this.cancel(event.pointerId), { signal });
        button.addEventListener('pointerleave', (event: PointerEvent) => this.cancel(event.pointerId), { signal });
        button.addEventListener('contextmenu', (event: MouseEvent) => event.preventDefault(), { signal }); //a long press opens no menu
        button.addEventListener('keydown', () => { this.suppressClick = false; }, { signal }); //Enter or Space is always a tap
    }

    //the board rebuilt its controls (or the draft ended): any press on the old button ends with nothing undone. A completed
    //hold's click swallow stays: its own undo is what rebuilt them
    public detach(): void {
        this.clearPress();
        this.listeners?.abort();
        this.listeners = null;
        this.button = null;
        this.onHold = null;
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
        this.suppressClick = false;
        //touch captures the pointer on the button implicitly: released, so a finger sliding off fires pointerleave. Not every
        //browser lets go of it, so a move off the button (its box as drawn, grown included) cancels too
        if(button.hasPointerCapture(event.pointerId))
            button.releasePointerCapture(event.pointerId);
        const moves = new AbortController();
        const pointerID = event.pointerId;
        window.addEventListener('pointermove', (moveEvent: PointerEvent) => {
            if(moveEvent.pointerId !== pointerID)
                return;
            const rect = Game.getScreenRect(button); //pointer coordinates are screen px; the button is in BGA's zoomed game area
            if(moveEvent.clientX < rect.left || moveEvent.clientX > rect.right || moveEvent.clientY < rect.top || moveEvent.clientY > rect.bottom)
                this.cancel(pointerID);
        }, { capture: true, passive: true, signal: moves.signal });
        button.classList.remove('undo-holding', 'undo-hold-pulse');
        button.classList.toggle('touch-hold', event.pointerType === 'touch'); //a finger: grows more, so the fill shows around it
        this.press = {
            pointerID: pointerID,
            completing: false,
            moves: moves,
            timers: [
                window.setTimeout(() => button.classList.add('undo-holding'), Game.UNDO_HOLD_TAP_WINDOW),
                window.setTimeout(() => this.completeHold(), Game.UNDO_HOLD_DURATION),
            ],
        };
    }

    //released within the tap window: a tap, its click undoes the active tower. Later, before the hold completes: a cancel
    private onPointerUp(event: PointerEvent): void {
        if(!this.press || this.press.pointerID !== event.pointerId || this.press.completing)
            return;
        if(this.button?.classList.contains('undo-holding'))
            this.cancel(event.pointerId);
        else this.clearPress();
    }

    //nothing undone: the fill drains and the button shrinks back (Game.scss transitions), and its click, if any, is not a tap
    private cancel(pointerID: number): void {
        if(!this.press || this.press.pointerID !== pointerID || this.press.completing)
            return;
        this.clearPress();
        this.suppressClick = true;
        this.button?.classList.remove('undo-holding');
    }

    private clearPress(): void {
        this.press?.timers.forEach(timer => window.clearTimeout(timer));
        this.press?.moves.abort();
        this.press = null;
    }

    //the fill has reached the top: undo everything now, without waiting for the release
    private completeHold(): void {
        const button = this.button;
        const onHold = this.onHold;
        if(!this.press || !button || !onHold)
            return;
        this.press.completing = true;
        this.press.moves.abort(); //full: sliding off no longer cancels
        this.suppressClick = true;
        this.swallowNextClick(this.press.pointerID);
        try {
            navigator.vibrate?.(Game.UNDO_HOLD_VIBRATION);
        } catch(error) {} //not every browser allows it

        const finish = () => {
            this.clearPress();
            onHold(); //PlaceTowers rebuilds the controls: this button goes with the drafted discs
            if(button.isConnected) //nothing was undone (the draft could not change): back to normal
                button.classList.remove('undo-holding', 'undo-hold-pulse');
        };
        const animate = this.game.bga.gameui.bgaAnimationsActive() && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if(!animate){
            finish();
            return;
        }
        button.classList.add('undo-hold-pulse');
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
