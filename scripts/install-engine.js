const fs = require('fs');
const path = require('path');
const https = require('https');
const { execSync } = require('child_process');

const DEST_DIR = path.join(__dirname, '..', 'stockfish');
const DEST_FILE = path.join(DEST_DIR, 'stockfish'); // We will name the binary simply 'stockfish'

// URL for Stockfish 16.1 Linux x64 AVX2 (tar archive)
const URL = 'https://github.com/official-stockfish/Stockfish/releases/download/sf_16.1/stockfish-ubuntu-x86-64-avx2.tar';

// Only run this on Linux (Render), skip on Windows local dev
if (process.platform !== 'linux') {
  console.log('Not running on Linux. Skipping Stockfish download.');
  process.exit(0);
}

if (!fs.existsSync(DEST_DIR)) {
  fs.mkdirSync(DEST_DIR, { recursive: true });
}

console.log(`Downloading Stockfish from ${URL}...`);

https.get(URL, (res) => {
  if (res.statusCode === 302 || res.statusCode === 301) {
    // Handle redirect
    https.get(res.headers.location, (res2) => processResponse(res2));
  } else {
    processResponse(res);
  }
}).on('error', (e) => {
  console.error('Download error:', e);
  process.exit(1);
});

function processResponse(res) {
  const tarFile = path.join(DEST_DIR, 'stockfish.tar');
  const fileStream = fs.createWriteStream(tarFile);
  res.pipe(fileStream);

  fileStream.on('finish', () => {
    fileStream.close();
    console.log('Download complete. Extracting...');
    
    try {
      // Extract tar
      execSync(`tar -xf ${tarFile} -C ${DEST_DIR}`);
      
      // Helper to find binary recursively
      const findStockfishBinary = (dir) => {
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const entry of entries) {
          const fullPath = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            const found = findStockfishBinary(fullPath);
            if (found) return found;
          } else if (entry.isFile() && !entry.name.endsWith('.tar') && entry.name !== 'stockfish') {
             if (entry.name.includes('stockfish')) {
               return fullPath;
             }
          }
        }
        return null;
      };

      const binaryPath = findStockfishBinary(DEST_DIR);
      
      if (binaryPath) {
        // Rename to generic 'stockfish'
        if (fs.existsSync(DEST_FILE)) try { fs.unlinkSync(DEST_FILE); } catch(e) {}
        if (path.resolve(binaryPath) !== path.resolve(DEST_FILE)) {
            fs.renameSync(binaryPath, DEST_FILE);
        }
        
        // Make executable
        fs.chmodSync(DEST_FILE, '755');
        console.log('Stockfish installed successfully!');
        
        // Cleanup tar
        try { fs.unlinkSync(tarFile); } catch(e) {}
      } else {
        console.error('Could not find extracted binary. Directory contents:');
        try {
            const listDir = (d, i = '') => {
                fs.readdirSync(d, {withFileTypes:true}).forEach(e => {
                    console.log(i + e.name + (e.isDirectory()?'/':''));
                    if(e.isDirectory()) listDir(path.join(d, e.name), i+'  ');
                });
            };
            listDir(DEST_DIR);
        } catch(e) { console.error(e); }
        process.exit(1);
      }
    } catch (e) {
      console.error('Extraction failed:', e);
      process.exit(1);
    }
  });
}
