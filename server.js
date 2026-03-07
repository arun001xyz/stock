const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const { spawn } = require('child_process');
const path = require('path');

// --- CONFIGURATION ---
// UPDATED: Points to your specific directory and executable
const STOCKFISH_PATH = path.join(__dirname, 'stockfish', process.platform === 'win32' 
  ? 'stockfish-windows-x86-64-avx2.exe' 
  : 'stockfish-ubuntu-x86-64-avx2');
// ---------------------

const app = express();
app.use(cors());
app.use(bodyParser.json());

// Mock Premium Status (Unlocks depth/multipv in UI)
const MOCK_STATUS = {
  ok: true,
  isActive: true,
  isPaid: true,
  requestsToday: 0,
  dailyLimit: 9999,
  requestsRemaining: 9999
};

app.get(['/status', '/chess/status'], (req, res) => res.json(MOCK_STATUS));
app.post(['/register', '/chess/register'], (req, res) => res.json({ ...MOCK_STATUS, token: 'local-token' }));
app.post(['/bootstrap', '/chess/bootstrap'], (req, res) => res.json({ ...MOCK_STATUS, token: 'local-token' }));
app.post(['/feature-usage', '/chess/feature-usage'], (req, res) => res.json({ ok: true }));

// Handle Best Move Analysis
app.post(['/bestmove', '/chess/bestmove'], async (req, res) => {
  const { fen, depth, multipv } = req.body;
  
  // --- VERIFICATION LOG ---
  console.log(`[${new Date().toLocaleTimeString()}] Request received! Depth: ${depth}`);
  // ------------------------

  if (!fen) return res.status(400).json({ error: 'No FEN provided' });

  try {
    const result = await runStockfish(fen, depth || 10, multipv || 1);
    res.json({
      ok: true,
      ...result,
      ...MOCK_STATUS
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, error: e.message });
  }
});

function runStockfish(fen, depth, multipv) {
  return new Promise((resolve, reject) => {
    try {
      const engine = spawn(STOCKFISH_PATH);
      let bestmove = null;
      let lines = [];
      
      engine.on('error', (err) => {
        reject(new Error(`Failed to start Stockfish at ${STOCKFISH_PATH}. Check if path is correct. Details: ${err.message}`));
      });

      engine.stdin.write(`uci\n`);
      engine.stdin.write(`setoption name MultiPV value ${multipv}\n`);
      engine.stdin.write(`position fen ${fen}\n`);
      engine.stdin.write(`go depth ${depth}\n`);

      engine.stdout.on('data', (data) => {
        const linesStr = data.toString().split('\n');
        for (const line of linesStr) {
          if (line.startsWith('info') && line.includes(' score ')) {
            parseInfoLine(line, lines);
          }
          if (line.startsWith('bestmove')) {
            const parts = line.split(' ');
            bestmove = parts[1];
            engine.stdin.end();
            engine.kill();
            
            const bestLine = lines.find(l => l.uci === bestmove) || lines[0];
            resolve({
              bestmove,
              score: bestLine ? bestLine.score : { type: 'cp', value: 0 },
              lines: lines
            });
          }
        }
      });
    } catch (err) {
      reject(err);
    }
  });
}

function parseInfoLine(line, linesCollection) {
  const parts = line.split(' ');
  
  let multipvIndex = 1;
  const mpvIdx = parts.indexOf('multipv');
  if (mpvIdx !== -1) multipvIndex = parseInt(parts[mpvIdx + 1]);

  let score = { type: 'cp', value: 0 };
  const scoreIdx = parts.indexOf('score');
  if (scoreIdx !== -1) {
    const type = parts[scoreIdx + 1];
    const val = parseInt(parts[scoreIdx + 2]);
    score = { type, value: val };
  }

  const pvIdx = parts.indexOf('pv');
  if (pvIdx !== -1) {
    const moves = parts.slice(pvIdx + 1).filter(x => x && !['info', 'string'].includes(x));
    const uci = moves[0];
    
    const existing = linesCollection.find(l => l.id === multipvIndex);
    if (existing) {
      existing.uci = uci;
      existing.score = score;
    } else {
      linesCollection.push({ id: multipvIndex, uci, score });
    }
  }
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Local Chess Backend running on port ${PORT}`);
});
