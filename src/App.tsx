import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { ScorecardModal } from './components/ScorecardModal';
import { PauseModal, VictoryModal } from './components/StatusModal';
import { TitleScreen } from './components/TitleScreen';
import { soundEngine } from './game/audio';
import { HOLES } from './game/holes';
import { MiniGolfEngine, type EngineHudState } from './game/MiniGolfEngine';
import {
  computeScorecardSummary,
  createInitialScorecard,
  loadBestCourseScore,
  saveBestCourseScore,
} from './game/scoring';
import type { GamePhase, ScorecardEntry } from './game/types';

function readInitialQueryParams(): { autostart: boolean; startHoleIdx: number } {
  if (typeof window === 'undefined') return { autostart: false, startHoleIdx: 0 };
  const params = new URLSearchParams(window.location.search);
  const autostart = params.get('autostart') === '1';
  const holeParam = Number.parseInt(params.get('hole') ?? '1', 10);
  const startHoleIdx =
    Number.isFinite(holeParam) && holeParam >= 1 && holeParam <= HOLES.length
      ? holeParam - 1
      : 0;
  return { autostart, startHoleIdx };
}

export default function App() {
  const initialParams = useMemo(() => readInitialQueryParams(), []);
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MiniGolfEngine | null>(null);

  const [gamePhase, setGamePhase] = useState<GamePhase>(
    initialParams.autostart ? 'playing' : 'title'
  );
  const [scorecardOpen, setScorecardOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [bestScore, setBestScore] = useState<number | null>(() => loadBestCourseScore());
  const [entries, setEntries] = useState<ScorecardEntry[]>(() => createInitialScorecard(HOLES));
  const [hud, setHud] = useState<EngineHudState>({
    holeIndex: initialParams.startHoleIdx,
    strokes: 0,
    holePhase: 'aiming',
    aimPower: 0.48,
    isAimingDrag: false,
    cameraMode: 'follow',
    hazardNotice: null,
    windMph: 5,
    windStrength: 0.4,
    windHudAngleDeg: 0,
  });

  const gamePhaseRef = useRef(gamePhase);
  gamePhaseRef.current = gamePhase;
  const hudRef = useRef(hud);
  hudRef.current = hud;
  const scorecardOpenRef = useRef(scorecardOpen);
  scorecardOpenRef.current = scorecardOpen;

  const summary = useMemo(() => computeScorecardSummary(entries), [entries]);
  const currentHole = HOLES[hud.holeIndex] ?? HOLES[0];

  // Mirror key state onto document.body attributes for clean observability
  useEffect(() => {
    document.body.dataset.state = gamePhase;
    document.body.dataset.hole = String(hud.holeIndex + 1);
    document.body.dataset.strokes = String(hud.strokes);
    document.body.dataset.phase = hud.holePhase;
  }, [gamePhase, hud.holeIndex, hud.strokes, hud.holePhase]);

  const handleHoleCompleted = useCallback((holeIdx: number, strokes: number) => {
    setEntries((prev) =>
      prev.map((item, i) => (i === holeIdx ? { ...item, strokes } : item))
    );
  }, []);

  // Mount Three.js engine once on isolated container
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new MiniGolfEngine(
      mount,
      {
        onHudUpdate: (nextHud) => setHud(nextHud),
        onHoleCompleted: handleHoleCompleted,
      },
      initialParams.startHoleIdx
    );
    engineRef.current = engine;
    engine.setGamePhase(initialParams.autostart ? 'playing' : 'title');

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [handleHoleCompleted, initialParams.autostart, initialParams.startHoleIdx]);

  const startCourse = useCallback((holeIdx = 0) => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setEntries(createInitialScorecard(HOLES));
    setScorecardOpen(false);
    setGamePhase('playing');
    if (engineRef.current) {
      engineRef.current.loadHole(holeIdx, true);
      engineRef.current.setGamePhase('playing');
    }
  }, []);

  const jumpToHole = useCallback((holeIdx: number) => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setScorecardOpen(false);
    setGamePhase('playing');
    if (engineRef.current) {
      engineRef.current.loadHole(holeIdx, true);
      engineRef.current.setGamePhase('playing');
    }
  }, []);

  const handleNextHole = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const nextIdx = hudRef.current.holeIndex + 1;
    if (nextIdx >= HOLES.length) {
      // Completed Hole 9! Save best score and transition to Victory modal
      const latestSummary = computeScorecardSummary(entries);
      if (latestSummary.holesCompleted === HOLES.length) {
        const updatedBest = saveBestCourseScore(latestSummary.totalStrokes);
        setBestScore(updatedBest);
      }
      setGamePhase('gameover');
      engineRef.current?.setGamePhase('gameover');
    } else {
      engineRef.current?.loadHole(nextIdx, true);
    }
  }, [entries]);

  const handlePauseToggle = useCallback(() => {
    if (scorecardOpenRef.current) {
      setScorecardOpen(false);
      engineRef.current?.setGamePhase(gamePhaseRef.current);
      return;
    }
    if (gamePhaseRef.current === 'playing') {
      setGamePhase('paused');
      engineRef.current?.setGamePhase('paused');
    } else if (gamePhaseRef.current === 'paused') {
      setGamePhase('playing');
      engineRef.current?.setGamePhase('playing');
    }
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      return next;
    });
  }, []);

  const handleResetHole = useCallback(() => {
    engineRef.current?.resetCurrentHole();
  }, []);

  const handleCycleCamera = useCallback(() => {
    engineRef.current?.cycleCameraMode();
  }, []);

  const handleExitToTitle = useCallback(() => {
    setScorecardOpen(false);
    setGamePhase('title');
    if (engineRef.current) {
      engineRef.current.loadHole(0, true);
      engineRef.current.setGamePhase('title');
    }
  }, []);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const phase = gamePhaseRef.current;

      if (phase === 'title') {
        if (scorecardOpenRef.current && e.code === 'Escape') {
          e.preventDefault();
          setScorecardOpen(false);
          return;
        }
        if (
          !scorecardOpenRef.current &&
          (e.code === 'Enter' || e.code === 'Space') &&
          !(e.target instanceof HTMLButtonElement)
        ) {
          e.preventDefault();
          startCourse(initialParams.startHoleIdx);
          return;
        }
      }

      if (phase === 'playing' || phase === 'paused') {
        if (e.code === 'Escape' || e.code === 'KeyP') {
          e.preventDefault();
          handlePauseToggle();
          return;
        }
        if (e.code === 'Tab') {
          e.preventDefault();
          setScorecardOpen((open) => {
            const next = !open;
            engineRef.current?.setGamePhase(next ? 'paused' : gamePhaseRef.current);
            return next;
          });
          return;
        }
      }

      if (phase === 'playing' && !scorecardOpenRef.current) {
        if (e.code === 'KeyR') {
          e.preventDefault();
          handleResetHole();
        } else if (e.code === 'KeyM') {
          e.preventDefault();
          handleToggleMute();
        } else if (e.code === 'KeyC') {
          e.preventDefault();
          handleCycleCamera();
        } else if (
          (e.code === 'Enter' || e.code === 'Space') &&
          hudRef.current.holePhase === 'holed'
        ) {
          e.preventDefault();
          handleNextHole();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleCycleCamera,
    handleNextHole,
    handlePauseToggle,
    handleResetHole,
    handleToggleMute,
    initialParams.startHoleIdx,
    startCourse,
  ]);

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#18221d]">
      {/* Isolated WebGL canvas container (never torn down by React HUD updates) */}
      <div
        ref={canvasMountRef}
        data-testid="golf-canvas-container"
        className="absolute inset-0 w-full h-full"
      />

      {gamePhase === 'title' && !scorecardOpen && (
        <TitleScreen
          bestScore={bestScore}
          totalPar={summary.totalPar}
          onStart={() => startCourse(initialParams.startHoleIdx)}
          onOpenHoleSelect={() => setScorecardOpen(true)}
        />
      )}

      {(gamePhase === 'playing' || gamePhase === 'paused') && (
        <GameHud
          hole={currentHole}
          totalHoles={HOLES.length}
          hud={hud}
          relativeToPar={summary.relativeToPar}
          holesCompleted={summary.holesCompleted}
          muted={muted}
          onOpenScorecard={() => {
            setScorecardOpen(true);
            engineRef.current?.setGamePhase('paused');
          }}
          onCycleCamera={handleCycleCamera}
          onResetHole={handleResetHole}
          onToggleMute={handleToggleMute}
          onPause={handlePauseToggle}
          onNextHole={handleNextHole}
        />
      )}

      {scorecardOpen && (
        <ScorecardModal
          entries={entries}
          currentHoleIndex={hud.holeIndex}
          onSelectHole={jumpToHole}
          onClose={() => {
            setScorecardOpen(false);
            if (gamePhase === 'playing') {
              engineRef.current?.setGamePhase('playing');
            }
          }}
        />
      )}

      {gamePhase === 'paused' && !scorecardOpen && (
        <PauseModal
          holeNumber={currentHole.number}
          holeName={currentHole.name}
          onResume={() => {
            setGamePhase('playing');
            engineRef.current?.setGamePhase('playing');
          }}
          onRestartHole={() => {
            setGamePhase('playing');
            engineRef.current?.setGamePhase('playing');
            handleResetHole();
          }}
          onOpenScorecard={() => setScorecardOpen(true)}
          onExitTitle={handleExitToTitle}
        />
      )}

      {gamePhase === 'gameover' && (
        <VictoryModal
          entries={entries}
          bestScore={bestScore}
          onPlayAgain={() => startCourse(0)}
          onExitTitle={handleExitToTitle}
        />
      )}
    </main>
  );
}
