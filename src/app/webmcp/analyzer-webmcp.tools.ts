import {
  declareExperimentalWebMcpTool,
  EnvironmentProviders,
  inject,
  makeEnvironmentProviders,
  provideEnvironmentInitializer,
} from '@angular/core';
import { ChessGameService } from '../services/chess-game.service';
import { GameAnalysisService } from '../services/game-analysis.service';

/**
 * Provides route-scoped WebMCP tools for the SabioChess analyzer so browser-native
 * AI agents can load positions, play moves, inspect state, and run analysis.
 */
export function provideAnalyzerWebMcpTools(): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideEnvironmentInitializer(() => {
      declareExperimentalWebMcpTool({
        name: 'load_pgn',
        description:
          'Load a chess game from a PGN string into the SabioChess board and start analysis.',
        inputSchema: {
          type: 'object',
          properties: {
            pgn: {
              type: 'string',
              description: 'Valid PGN text including moves and optional headers.',
            },
          },
          required: ['pgn'],
        },
        execute: ({ pgn }) => {
          const chess = inject(ChessGameService);
          const ok = chess.loadPgn(pgn);
          return ok
            ? {
                ok: true,
                fen: chess.fen(),
                moveCount: chess.history().length,
                pgn: chess.getPgn(),
              }
            : { ok: false, error: 'Invalid or empty PGN.' };
        },
      });

      declareExperimentalWebMcpTool({
        name: 'load_fen',
        description: 'Load a chess position from a FEN string onto the SabioChess board.',
        inputSchema: {
          type: 'object',
          properties: {
            fen: {
              type: 'string',
              description: 'Valid FEN position string.',
            },
          },
          required: ['fen'],
        },
        execute: ({ fen }) => {
          const chess = inject(ChessGameService);
          const ok = chess.loadFen(fen);
          return ok
            ? { ok: true, fen: chess.fen(), turn: chess.turn() }
            : { ok: false, error: 'Invalid FEN.' };
        },
      });

      declareExperimentalWebMcpTool({
        name: 'play_move',
        description:
          'Play a legal chess move on the current board using SAN (e.g. "Nf3", "e4", "O-O").',
        inputSchema: {
          type: 'object',
          properties: {
            move: {
              type: 'string',
              description: 'Move in Standard Algebraic Notation (SAN).',
            },
          },
          required: ['move'],
        },
        execute: ({ move }) => {
          const chess = inject(ChessGameService);
          const ok = chess.move(move);
          return ok
            ? {
                ok: true,
                fen: chess.fen(),
                turn: chess.turn(),
                evalFormatted: chess.evalFormatted(),
              }
            : { ok: false, error: `Illegal or invalid move: ${move}` };
        },
      });

      declareExperimentalWebMcpTool({
        name: 'get_game_state',
        description:
          'Get the current board FEN, turn, ply index, PGN, evaluation, and analysis summary.',
        inputSchema: {
          type: 'object',
          properties: {},
        },
        execute: () => {
          const chess = inject(ChessGameService);
          const analysis = inject(GameAnalysisService);
          return {
            fen: chess.fen(),
            turn: chess.turn(),
            plyIndex: chess.currentPlyIndex(),
            moveCount: chess.history().length,
            pgn: chess.getPgn(),
            evalScore: chess.evalScore(),
            evalFormatted: chess.evalFormatted(),
            isAnalyzing: analysis.isAnalyzing(),
            summary: analysis.summary(),
          };
        },
      });

      declareExperimentalWebMcpTool({
        name: 'analyze_game',
        description:
          'Run Stockfish game review analysis on the currently loaded game moves and return the summary.',
        inputSchema: {
          type: 'object',
          properties: {},
        },
        execute: async (_args, client) => {
          const chess = inject(ChessGameService);
          const analysis = inject(GameAnalysisService);
          const history = chess.history();
          if (history.length === 0) {
            return { ok: false, error: 'No moves to analyze.' };
          }

          const onAbort = () => analysis.clearAnalysis();
          client.signal.addEventListener('abort', onAbort, { once: true });
          try {
            const meta = chess.matchMetadata();
            await analysis.runAnalysis(history, undefined, {
              white: meta.white.rating,
              black: meta.black.rating,
            });
            if (client.signal.aborted) {
              return { ok: false, error: 'Analysis aborted.' };
            }
            return {
              ok: true,
              movesAnalyzed: analysis.movesAnalysis().length,
              summary: analysis.summary(),
            };
          } finally {
            client.signal.removeEventListener('abort', onAbort);
          }
        },
      });
    }),
  ]);
}
