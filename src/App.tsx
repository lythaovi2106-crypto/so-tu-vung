import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RepeatController, Speech } from './core/speech';
import {
  DK,
  GR,
  HK,
  S,
  Sync,
  applyTheme,
  closeModal,
  counts,
  currentStreak,
  effectiveTheme,
  refreshBadges,
  registerRouteRender,
  render,
  saveProfile,
  standaloneBoot,
  stopGame,
  useStoreTick,
  wordsInDeck,
} from './core/store';
import type { RouteKey } from './core/types';
import { $ } from './core/utils';
import { closeMindMap, isMindMapOpen } from './legacy/modals';
import {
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
} from './legacy/views';
import { HomeView } from './views/HomeView';
import { NewsfeedView } from './views/NewsfeedView';
import { DictionaryToolbar } from './components/Toolbar';
import { DictionaryDrawer } from './components/Drawer';

const LEGACY_ROUTES: Record<Exclude<RouteKey, 'home' | 'feed'>, (main: HTMLElement) => void> = {
  study: viewStudy,
  hackers: viewHackers,
  decks: viewDecks,
  grammar: viewGrammar,
  games: viewGames,
  add: viewAdd,
  library: viewLibrary,
  stats: viewStats,
  method: viewMethod,
  prefs: viewPrefs,
};

const VALID_ROUTES = new Set<RouteKey>([
  'home',
  'feed',
  'study',
  'hackers',
  'decks',
  'grammar',
  'games',
  'add',
  'library',
  'stats',
  'method',
  'prefs',
]);

function parseHashRoute(): RouteKey {
  if (typeof window === 'undefined') return 'home';
  const r = (window.location.hash || '').slice(1) as RouteKey;
  return VALID_ROUTES.has(r) ? r : 'home';
}

export default function App() {
  useStoreTick();
  const [route, setRoute] = useState<RouteKey>(() => parseHashRoute());
  const [renderNonce, setRenderNonce] = useState(0);
  const [moreOpen, setMoreOpen] = useState(false);
  const [dictOpen, setDictOpen] = useState(false);
  const [dictSelected, setDictSelected] = useState('');
  const [dictSentence, setDictSentence] = useState('');
  const [dictSource, setDictSource] = useState('');
  const legacyRef = useRef<HTMLDivElement | null>(null);

  const handleDictionaryLookup = useCallback(
    (text: string, sentence = '') => {
      setDictSelected(text);
      setDictSentence(sentence);
      setDictSource(route === 'feed' ? 'newsfeed' : route);
      setDictOpen(true);
    },
    [route],
  );

  // Sync S.route immediately
  S.route = route;

  // Boot storage, speech, AI config, reminders, and GitHub sync once
  useEffect(() => {
    registerRouteRender(() => {
      setRenderNonce(n => n + 1);
    });
    standaloneBoot().then(() => {
      refreshBadges();
      Sync.status();
      setRenderNonce(n => n + 1);
    });
  }, []);

  // Global navigation, keyboard shortcuts, and TTS [data-say] listeners
  useEffect(() => {
    const onHashChange = () => {
      closeModal();
      stopGame();
      RepeatController.stop();
      setMoreOpen(false);
      const next = parseHashRoute();
      S.route = next;
      setRoute(next);
      setRenderNonce(n => n + 1);
      window.scrollTo(0, 0);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if ($('.modal-back') || isMindMapOpen() || !S.onKey) return;
      const t = e.target as HTMLElement | null;
      if (t?.matches?.('textarea') && !(e.key === 'Enter' && (e.ctrlKey || e.metaKey))) return;
      if (t?.matches?.('input, select') && !['Enter', 'Control'].includes(e.key)) return;
      S.onKey(e);
    };

    const onClick = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (!target) return;

      const sayEl = target.closest<HTMLElement>('[data-say]');
      if (sayEl && sayEl.dataset.say) {
        e.stopPropagation();
        const rate = sayEl.dataset.rate ? parseFloat(sayEl.dataset.rate) : undefined;
        Speech.speak(sayEl.dataset.say, Number.isFinite(rate) ? rate : undefined);
        return;
      }

      const navEl = target.closest<HTMLElement>('a[data-nav]');
      if (!navEl || !navEl.dataset.nav) return;
      const nav = navEl.dataset.nav as RouteKey;
      setMoreOpen(false);

      if (nav === 'hackers') {
        HK.day = null;
        if (S.route === 'hackers') {
          e.preventDefault();
          stopGame();
          render();
          window.scrollTo(0, 0);
        }
        return;
      }
      if (nav === 'decks') {
        DK.open = null;
        DK.folder = null;
        if (S.route === 'decks') {
          e.preventDefault();
          render();
          window.scrollTo(0, 0);
        }
        return;
      }
      if (nav === 'grammar') {
        GR.topic = null;
        if (S.route === 'grammar') {
          e.preventDefault();
          render();
          window.scrollTo(0, 0);
        }
        return;
      }
      if (nav === S.route) {
        e.preventDefault();
        closeModal();
        stopGame();
        RepeatController.stop();
        render();
        window.scrollTo(0, 0);
      }
    };

    window.addEventListener('hashchange', onHashChange);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('click', onClick);
    };
  }, []);

  // Mount imperative legacy views cleanly when not on home/feed
  useEffect(() => {
    S.cleanup.forEach(f => f());
    S.cleanup = [];
    S.onKey = null;
    S.busy = false;
    closeMindMap();
    Speech.cancel();

    if (route === 'home' || route === 'feed') {
      refreshBadges();
      return;
    }

    const host = legacyRef.current;
    if (!host) return;
    host.innerHTML = '';
    const fn = LEGACY_ROUTES[route];
    if (fn) fn(host);
    refreshBadges();
  }, [route, renderNonce]);

  const toggleTheme = () => {
    const isDark = effectiveTheme() === 'dark';
    S.profile.settings.themeMode = isDark ? 'light' : 'dark';
    applyTheme();
    saveProfile();
  };

  const allCounts = counts(wordsInDeck('all'));
  const dueTotal = allCounts.due + allCounts.learn + allCounts.newAvail;
  const inboxTotal = S.profile.inbox.length;
  const streak = currentStreak();
  const isDark = effectiveTheme() === 'dark';
  const themeMode = S.profile.settings.themeMode;
  const themeIcon = themeMode === 'auto' ? '◐' : isDark ? '☀' : '☾';
  const themeLabel = themeMode === 'auto' ? 'Giao diện tự động' : isDark ? 'Giao diện sáng' : 'Giao diện tối';

  const navCls = (r: RouteKey) => (route === r ? 'active' : undefined);

  return (
    <>
      <div className="app" id="app">
        <nav className="side" aria-label="Điều hướng">
          <a className="brand" href="#home">
            <span className="brand-mark">Aa</span>
            <span className="brand-name">Sổ Từ Vựng</span>
          </a>

          <div className="nav-links">
            <a href="#home" data-nav="home" className={navCls('home')} aria-current={route === 'home' ? 'page' : undefined}>
              <span className="ni">⌂</span>
              <span>Trang chủ</span>
            </a>
            <a href="#feed" data-nav="feed" className={navCls('feed')} aria-current={route === 'feed' ? 'page' : undefined}>
              <span className="ni">📰</span>
              <span>Bảng tin</span>
            </a>
            <a href="#study" data-nav="study" className={navCls('study')} aria-current={route === 'study' ? 'page' : undefined}>
              <span className="ni">↻</span>
              <span>Ôn tập</span>
              <b className="badge" id="badge-due" hidden={!dueTotal}>
                {dueTotal || ''}
              </b>
            </a>
            <a
              href="#hackers"
              data-nav="hackers"
              data-hide-mobile="1"
              className={navCls('hackers')}
              aria-current={route === 'hackers' ? 'page' : undefined}
            >
              <span className="ni">🏆</span>
              <span className="lbl-l">TOEIC 30 ngày</span>
              <span className="lbl-s">TOEIC</span>
            </a>
            <a
              href="#decks"
              data-nav="decks"
              data-hide-mobile="1"
              className={navCls('decks')}
              aria-current={route === 'decks' ? 'page' : undefined}
            >
              <span className="ni">▤</span>
              <span>Bộ từ</span>
            </a>
            <a
              href="#grammar"
              data-nav="grammar"
              data-hide-mobile="1"
              className={navCls('grammar')}
              aria-current={route === 'grammar' ? 'page' : undefined}
            >
              <span className="ni">🧩</span>
              <span>Ngữ pháp</span>
            </a>
            <a href="#games" data-nav="games" className={navCls('games')} aria-current={route === 'games' ? 'page' : undefined}>
              <span className="ni">◆</span>
              <span>Trò chơi</span>
            </a>
            <a href="#add" data-nav="add" className={navCls('add')} aria-current={route === 'add' ? 'page' : undefined}>
              <span className="ni">＋</span>
              <span>Thêm từ</span>
              <b className="badge soft" id="badge-inbox" hidden={!inboxTotal}>
                {inboxTotal || ''}
              </b>
            </a>
            <a
              href="#library"
              data-nav="library"
              data-hide-mobile="1"
              className={navCls('library')}
              aria-current={route === 'library' ? 'page' : undefined}
            >
              <span className="ni">☰</span>
              <span>Thư viện</span>
            </a>
            <a
              href="#stats"
              data-nav="stats"
              data-hide-mobile="1"
              className={navCls('stats')}
              aria-current={route === 'stats' ? 'page' : undefined}
            >
              <span className="ni">▦</span>
              <span>Thống kê</span>
            </a>
            <a
              href="#method"
              data-nav="method"
              data-hide-mobile="1"
              className={navCls('method')}
              aria-current={route === 'method' ? 'page' : undefined}
            >
              <span className="ni">✦</span>
              <span>Phương pháp</span>
            </a>
            <a
              href="#prefs"
              data-nav="prefs"
              data-hide-mobile="1"
              className={navCls('prefs')}
              aria-current={route === 'prefs' ? 'page' : undefined}
            >
              <span className="ni">⚙</span>
              <span>Cài đặt</span>
            </a>

            <button
              type="button"
              className="nav-more-btn"
              onClick={() => setMoreOpen(true)}
              aria-label="Mở menu mở rộng"
            >
              <span className="ni">⋯</span>
              <span>Thêm</span>
            </button>
          </div>

          <div className="side-foot">
            <div className="wallet">
              <span className="streak" id="nav-streak" title="Chuỗi ngày học">
                🔥 {streak}
              </span>
              <span className="coins" id="nav-coins" title="Xu">
                {S.profile.coins} $
              </span>
            </div>
            <button
              className="btn ghost theme-toggle"
              id="theme-toggle"
              type="button"
              onClick={toggleTheme}
              aria-label="Chuyển giao diện sáng tối"
            >
              <span className="theme-icon">{themeIcon}</span>
              <strong>{themeLabel}</strong>
            </button>
            <div className="sync" id="sync-state" />
          </div>
        </nav>

        <main tabIndex={-1}>
          <DictionaryToolbar
            showQuickLookup={route === 'feed'}
            onLookup={handleDictionaryLookup}
          />
          {route === 'home' ? (
            <div className="page-transition-enter">
              <HomeView />
            </div>
          ) : route === 'feed' ? (
            <div className="page-transition-enter">
              <NewsfeedView onLookupText={handleDictionaryLookup} />
            </div>
          ) : (
            <div
              id="main"
              key={`${route}:${renderNonce}`}
              ref={legacyRef}
              className="page-transition-enter"
            />
          )}
        </main>
        {dictOpen && (
          <DictionaryDrawer
            open={dictOpen}
            selectedText={dictSelected}
            sentence={dictSentence}
            sourceModule={dictSource}
            onClose={() => setDictOpen(false)}
          />
        )}

      </div>

      {moreOpen && (
        <div
          className="mobile-more-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Menu mở rộng"
          onClick={e => {
            if (e.target === e.currentTarget) setMoreOpen(false);
          }}
        >
          <div className="mobile-more-sheet">
            <div className="row between">
              <b>Khám phá thêm</b>
              <button type="button" className="icon-btn" onClick={() => setMoreOpen(false)} aria-label="Đóng">
                ✕
              </button>
            </div>
            <div className="mobile-more-grid">
              <a href="#hackers" data-nav="hackers">
                <span>🏆</span>
                <span>TOEIC 30 ngày</span>
              </a>
              <a href="#decks" data-nav="decks">
                <span>▤</span>
                <span>Bộ từ</span>
              </a>
              <a href="#grammar" data-nav="grammar">
                <span>🧩</span>
                <span>Ngữ pháp</span>
              </a>
              <a href="#library" data-nav="library">
                <span>☰</span>
                <span>Thư viện</span>
              </a>
              <a href="#stats" data-nav="stats">
                <span>▦</span>
                <span>Thống kê</span>
              </a>
              <a href="#method" data-nav="method">
                <span>✦</span>
                <span>Phương pháp</span>
              </a>
              <a href="#prefs" data-nav="prefs">
                <span>⚙</span>
                <span>Cài đặt</span>
              </a>
              <button
                type="button"
                onClick={() => {
                  toggleTheme();
                }}
              >
                <span>{themeIcon}</span>
                <span>{themeLabel}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <canvas
        id="confetti"
        style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 70 }}
      />
      <div id="modal-root" />
      <div id="toasts" aria-live="polite" />
    </>
  );
}
