<?php
/**
 *------
 * BGA framework: Gregory Isabelli & Emmanuel Colin & BoardGameArena
 * Nexo implementation : © Doruk Kicikoglu <doruk.kicikoglu@gmail.com>
 *
 * This code has been produced on the BGA studio platform for use on http://boardgamearena.com.
 * See http://en.boardgamearena.com/#!doc/Studio for more information.
 * -----
 *
 * PlaceTowers.php
 */

declare(strict_types=1);

namespace Bga\Games\Nexo\States;

use Bga\GameFramework\StateType;
use Bga\GameFramework\States\GameState;
use Bga\GameFramework\States\PossibleAction;
use Bga\GameFramework\Actions\Types\JsonParam;
use Bga\Games\Nexo\Game;
use Bga\Games\Nexo\NEXOTableManager;

/**
 * The active player uses 1 to 5 discs from their reserve, split into one or more towers, each a new tower on an empty
 * spot next to a tower or a replacement of an enemy tower by a higher one. [BGA] The turn is drafted on the client and
 * sent whole on confirm (actPlaceTowers); the server checks every rule again. NextPlayer only comes here when the player
 * has a valid move, so there is no pass action.
 */
class PlaceTowers extends GameState
{
    function __construct(
        protected Game $game,
    ) {
        parent::__construct($game,
            id: 10,
            type: StateType::ACTIVE_PLAYER,
        );
    }

    //everything is public: the draft limits of the active player (the board itself is in gamedatas and the notifications)
    public function getArgs(): array
    {
        $activePlayerID = (int) $this->game->getActivePlayerId();
        $reserve = $this->game->tableManager->getReserve($activePlayerID);

        return [
            'reserve' => $reserve,
            'discsThisTurn' => $this->game->tableManager->getDiscsLeftThisTurn($reserve),
        ];
    }

    /**
     * The whole turn, in the order the towers were drafted: a JSON list of {x, y, height}.
     */
    #[PossibleAction]
    public function actPlaceTowers(#[JsonParam] array $placements, int $activePlayerId)
    {
        $validatedPlacements = $this->game->tableManager->validateTurn($activePlayerId, array_values($placements));
        $result = $this->game->tableManager->applyTurn($activePlayerId, $validatedPlacements);
        $scores = $this->game->tableManager->updateScores();
        $this->game->bga->globals->set('consecutivePasses', 0);

        $newTowerCount = count(array_filter($validatedPlacements, fn(array $placement) => $placement['kind'] === PLACEMENT_NEW));
        $this->game->bga->tableStats->inc('turns', 1);
        $this->game->bga->playerStats->inc('turnsPlayed', 1, $activePlayerId);
        $this->game->bga->playerStats->inc('discsPlaced', $result['discs_used'], $activePlayerId);
        $this->game->bga->playerStats->inc('towersPlaced', $newTowerCount, $activePlayerId);
        $this->game->bga->playerStats->inc('towersReplaced', count($validatedPlacements) - $newTowerCount, $activePlayerId);
        if($result['discs_returned'] > 0)
            $this->game->bga->playerStats->inc('discsReturned', $result['discs_returned'], $this->game->tableManager->getOpponentID($activePlayerId));

        //each tower's height and spot, in the board's own x,y (the first tower at 0,0, y growing downwards), so every move is
        //identifiable on the replay page, which shows only this plain fallback
        $heightsLog = array_map(fn(array $placement) => $placement['height'].' at ('.NEXOTableManager::cellKey($placement['x'], $placement['y']).')'.($placement['kind'] === PLACEMENT_REPLACE ? ' replacing '.$placement['replaced_height'] : ''), $validatedPlacements);
        $this->bga->notify->all('towersPlaced', '${TOWERS_PLACED_LOG_STR}', [
            'preserve' => ['player_id', 'placements', 'log_spots'],
            'player_id' => $activePlayerId,
            'placements' => $validatedPlacements,
            //[BGA] every spot the turn touched, in the board's own x,y: the client rings them on the board when the turn's log row is
            //hovered or tapped (LogHighlightHandler), after a reload and in replays too
            'log_spots' => array_map(fn(array $placement) => ['x' => $placement['x'], 'y' => $placement['y']], $validatedPlacements),
            'reserves' => $this->game->tableManager->getReserves(),
            'scores' => $scores,
            'TOWERS_PLACED_LOG_STR' => $this->game->getPlayerNameById($activePlayerId).' places towers: '.implode(', ', $heightsLog), //plain fallback: the client builds the row from placements
        ]);

        return NextPlayer::class;
    }

    /**
     * This method is called each time it is the turn of a player who has quit the game (= "zombie" player).
     * Zombie level 1: like a real player's clicks, a random number of towers (1 to the discs it may use this turn, each tower
     * taking at least one), each on a random spot among the ones open after the towers before it (an empty spot next to the
     * board or to a tower drafted this turn, or an enemy tower the discs still free can replace), then random heights within
     * the discs left, and the turn is confirmed through actPlaceTowers, which checks every rule like a real player's turn.
     * With fewer spots open than drawn, it places on as many as there are.
     */
    function zombie(int $playerId) {
        $board = $this->game->tableManager->getBoard();
        $discsThisTurn = $this->game->tableManager->getDiscsLeftThisTurn($this->game->tableManager->getReserve($playerId));
        if($discsThisTurn < MIN_TOWER_HEIGHT) //never expected: NextPlayer passes for a player with no valid move
            return NextPlayer::class;

        $towerCount = (int) $this->getRandomZombieChoice(range(1, $discsThisTurn));

        //the spots, one at a time: "x,y" => the lowest height it takes (1, or the enemy height + 1), in the order drafted
        $minHeights = [];
        $draftBoard = $board; //the board plus the new towers drafted so far: they open spots and move the grid's bounds
        while(count($minHeights) < $towerCount){
            $freeDiscs = $discsThisTurn - array_sum($minHeights);
            if($freeDiscs < MIN_TOWER_HEIGHT)
                break;

            $choices = [];
            foreach(NEXOTableManager::getLegalNewSpots($draftBoard) as $spot)
                $choices[NEXOTableManager::cellKey($spot['x'], $spot['y'])] = MIN_TOWER_HEIGHT;
            foreach(NEXOTableManager::getReplaceableTowers($board, $playerId, $freeDiscs) as $tower){
                $towerKey = NEXOTableManager::cellKey($tower['x'], $tower['y']);
                if(!isset($minHeights[$towerKey])) //a spot is used once a turn
                    $choices[$towerKey] = $tower['height'] + 1;
            }
            if(empty($choices))
                break;

            $spotKey = (string) $this->getRandomZombieChoice(array_keys($choices));
            $minHeights[$spotKey] = $choices[$spotKey];
            if(!isset($board[$spotKey])){
                [$x, $y] = array_map('intval', explode(',', $spotKey));
                $draftBoard[$spotKey] = ['x' => $x, 'y' => $y, 'player_id' => $playerId, 'height' => MIN_TOWER_HEIGHT];
            }
        }

        if(empty($minHeights)) //never expected: NextPlayer passes for a player with no valid move
            return NextPlayer::class;

        //the heights, the towers taken in random order so none is favoured: each a random height from its lowest up to what
        //the discs not yet given out allow
        $heights = $minHeights;
        $spareDiscs = $discsThisTurn - array_sum($minHeights);
        $unsetKeys = array_keys($minHeights);
        while(!empty($unsetKeys)){
            $spotKey = (string) $this->getRandomZombieChoice($unsetKeys);
            $unsetKeys = array_values(array_diff($unsetKeys, [$spotKey]));

            $heights[$spotKey] = (int) $this->getRandomZombieChoice(range($minHeights[$spotKey], min(MAX_TOWER_HEIGHT, $minHeights[$spotKey] + $spareDiscs)));
            $spareDiscs -= $heights[$spotKey] - $minHeights[$spotKey];
        }

        $placements = [];
        foreach($heights as $spotKey => $height){
            [$x, $y] = array_map('intval', explode(',', (string) $spotKey));
            $placements[] = ['x' => $x, 'y' => $y, 'height' => $height];
        }

        return $this->actPlaceTowers($placements, $playerId);
    }
}
