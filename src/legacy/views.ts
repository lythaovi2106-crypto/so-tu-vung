import { registerHkHomeCard, registerStopGame } from '../core/store';
import { addTab, mountWordBrowser, setAddTab, toTSV, viewAdd, viewLibrary } from './viewsAddLib';
import { deckDetail, goGames, goStudy, viewDecks, viewGrammar, viewMethod } from './viewsDecksGrammar';
import { startGame, stopGame, viewGames } from './viewsGames';
import { hkHomeCard, hkStop, viewHackers } from './viewsHackers';
import { bindStandalonePrefs, standalonePrefsHtml, viewPrefs, viewStats } from './viewsStatsPrefs';
import { viewStudy } from './viewsStudy';

// Register callbacks so store.ts and HomeView.tsx avoid circular imports
registerHkHomeCard(hkHomeCard);
registerStopGame(() => {
  stopGame();
  hkStop();
});

export {
  addTab,
  bindStandalonePrefs,
  deckDetail,
  goGames,
  goStudy,
  hkHomeCard,
  hkStop,
  mountWordBrowser,
  setAddTab,
  standalonePrefsHtml,
  startGame,
  stopGame,
  toTSV,
  viewAdd,
  viewDecks,
  viewGames,
  viewGrammar,
  viewHackers,
  viewLibrary,
  viewMethod,
  viewPrefs,
  viewStats,
  viewStudy,
};
