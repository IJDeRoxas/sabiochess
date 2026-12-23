import { createEnvironmentInjector, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChessGameService } from '../services/chess-game.service';
import { GameAnalysisService } from '../services/game-analysis.service';
import { provideAnalyzerWebMcpTools } from './analyzer-webmcp.tools';

interface RegisteredTool {
  name: string;
  description: string;
  inputSchema: unknown;
  execute: (args: Record<string, unknown>, client: { signal: AbortSignal }) => Promise<unknown> | unknown;
}

describe('provideAnalyzerWebMcpTools', () => {
  let registered: Map<string, RegisteredTool>;
  let envInjector: EnvironmentInjector;
  let originalModelContext: unknown;

  beforeEach(() => {
    registered = new Map<string, RegisteredTool>();
    originalModelContext = (navigator as unknown as Record<string, unknown>)['modelContext'];

    Object.defineProperty(navigator, 'modelContext', {
      configurable: true,
      value: {
        registerTool: vi.fn(async (tool: RegisteredTool) => {
          registered.set(tool.name, tool);
        }),
      },
    });

    TestBed.configureTestingModule({
      providers: [ChessGameService, GameAnalysisService],
    });

    envInjector = createEnvironmentInjector(
      [provideAnalyzerWebMcpTools()],
      TestBed.inject(EnvironmentInjector)
    );
  });

  afterEach(() => {
    envInjector.destroy();
    if (originalModelContext === undefined) {
      delete (navigator as unknown as Record<string, unknown>)['modelContext'];
    } else {
      Object.defineProperty(navigator, 'modelContext', {
        configurable: true,
        value: originalModelContext,
      });
    }
  });

  it('registers all 5 analyzer WebMCP tools', () => {
    expect([...registered.keys()]).toEqual([
      'load_pgn',
      'load_fen',
      'play_move',
      'get_game_state',
      'analyze_game',
    ]);
  });

  it('executes load_fen, play_move, and get_game_state', async () => {
    const signal = new AbortController().signal;

    const fenRes = (await registered.get('load_fen')!.execute(
      { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' },
      { signal }
    )) as { ok: boolean; turn: string };
    expect(fenRes.ok).toBe(true);
    expect(fenRes.turn).toBe('w');

    const moveRes = (await registered.get('play_move')!.execute(
      { move: 'e4' },
      { signal }
    )) as { ok: boolean; turn: string };
    expect(moveRes.ok).toBe(true);
    expect(moveRes.turn).toBe('b');

    const badMove = (await registered.get('play_move')!.execute(
      { move: 'Ke8' },
      { signal }
    )) as { ok: boolean; error: string };
    expect(badMove.ok).toBe(false);

    const state = (await registered.get('get_game_state')!.execute({}, { signal })) as {
      turn: string;
      moveCount: number;
    };
    expect(state.turn).toBe('b');
    expect(state.moveCount).toBe(1);
  });

  it('executes load_pgn and analyze_game', async () => {
    const signal = new AbortController().signal;
    const analysis = TestBed.inject(GameAnalysisService);
    vi.spyOn(analysis, 'runAnalysis').mockResolvedValue();

    const pgnRes = (await registered.get('load_pgn')!.execute(
      { pgn: '1. e4 e5 2. Nf3 Nc6' },
      { signal }
    )) as { ok: boolean; moveCount: number };
    expect(pgnRes.ok).toBe(true);
    expect(pgnRes.moveCount).toBe(4);

    const analyzeRes = (await registered.get('analyze_game')!.execute({}, { signal })) as {
      ok: boolean;
    };
    expect(analyzeRes.ok).toBe(true);
    expect(analysis.runAnalysis).toHaveBeenCalled();
  });
});
