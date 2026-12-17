import React, { useEffect, useState } from 'react';
import { HomePage } from './pages/HomePage';
import { RoomPage } from './pages/RoomPage';
import { TvView } from './pages/TvView';
import { getSavedProfile } from './lib/session';

type Route =
  | { kind: 'home'; prefillCode?: string }
  | { kind: 'room'; code: string; playerId?: string | null }
  | { kind: 'tv'; code: string };

function parseRoute(pathname: string): Route {
  const clean = pathname.replace(/\/+$/, '') || '/';
  const tvMatch = clean.match(/^\/tv\/([A-Za-z0-9]+)$/i);
  if (tvMatch) {
    return { kind: 'tv', code: tvMatch[1].toUpperCase() };
  }
  const roomMatch = clean.match(/^\/room\/([A-Za-z0-9]+)$/i);
  if (roomMatch) {
    const code = roomMatch[1].toUpperCase();
    // If returning user already has a saved display name, enter room smoothly;
    // otherwise let them pick their name & Dong Ho mascot on HomePage with code prefilled!
    const saved = getSavedProfile();
    if (saved.name.trim()) {
      return { kind: 'room', code };
    }
    return { kind: 'home', prefillCode: code };
  }
  return { kind: 'home' };
}

export const App: React.FC = () => {
  const [route, setRoute] = useState<Route>(() =>
    parseRoute(window.location.pathname)
  );

  useEffect(() => {
    const onPopState = () => {
      setRoute(parseRoute(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = (path: string, nextRoute: Route) => {
    window.history.pushState({}, '', path);
    setRoute(nextRoute);
  };

  if (route.kind === 'tv') {
    return <TvView roomCode={route.code} />;
  }

  if (route.kind === 'room') {
    return (
      <RoomPage
        roomCode={route.code}
        initialPlayerId={route.playerId}
        onLeave={() => navigate('/', { kind: 'home' })}
      />
    );
  }

  return (
    <HomePage
      prefillCode={route.prefillCode}
      onEnterRoom={(code, playerId) =>
        navigate(`/room/${code}`, { kind: 'room', code, playerId })
      }
    />
  );
};

export default App;
