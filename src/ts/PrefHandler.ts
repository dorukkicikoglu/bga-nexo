/**
 *------
 * BGA framework: Gregory Isabelli & Emmanuel Colin & BoardGameArena
 * Nexo implementation : © Doruk Kicikoglu <doruk.kicikoglu@gmail.com>
 *
 * This code has been produced on the BGA studio platform for use on http://boardgamearena.com.
 * See http://en.boardgamearena.com/#!doc/Studio for more information.
 * -----
 *
 * PrefHandler.ts
 */
import { Game } from "./Game";

export class PrefHandler{
    //"Always show stack heights" (gamepreferences.jsonc, pref 100): the height number on top of every tower, 1 Enabled, 2 Disabled,
    //3 Mobile only (Enabled in BGA's mobile layout, Disabled in its desktop layout)
    private static readonly STACK_HEIGHTS_DISABLED = 2;
    private static readonly STACK_HEIGHTS_MOBILE_ONLY = 3;
    //Game.php $userPrefs, for gamedatas without pref_names: a replay starts from the gamedatas saved when its game began, so a
    //game begun before a preference existed has no pref_names (or lacks the newer ones). Keep in sync with Game.php
    private static readonly DEFAULT_PREF_NAMES: GamePrefs = {
        show_stack_heights: 100,
    };

    private prefNameToIndex: GamePrefs;

    constructor(private game: Game, prefNameToIndex: GamePrefs | undefined) {
        this.prefNameToIndex = { ...PrefHandler.DEFAULT_PREF_NAMES, ...prefNameToIndex };
        this.game.bga.userPreferences.onChange = (prefIndex, prefValue) => this.onGameUserPreferenceChanged(prefIndex, prefValue);

        for(const prefName in this.prefNameToIndex){
            const prefIndex = this.prefNameToIndex[prefName];
            this.onGameUserPreferenceChanged(prefIndex, this.game.bga.userPreferences.get(prefIndex), true);
        }
    }

    //on page load (isInitialLoad) the state classes haven't received their args yet, so nothing is redrawn
    private onGameUserPreferenceChanged(prefIndex: number, prefValue: number, isInitialLoad: boolean = false): void{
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
    private applyStackHeights(prefValue: number): void{
        document.documentElement.classList.toggle('hide-stack-heights', prefValue == PrefHandler.STACK_HEIGHTS_DISABLED);
        document.documentElement.classList.toggle('hide-stack-heights-desktop', prefValue == PrefHandler.STACK_HEIGHTS_MOBILE_ONLY);
    }

    //end game specific functions
}
