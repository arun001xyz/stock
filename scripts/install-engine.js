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
      
      // Find the extracted file (it usually has a long name)
      const files = fs.readdirSync(DEST_DIR);
      const binaryName = files.find(f => f.includes('stockfish-ubuntu') && !f.endsWith('.tar'));
      
      if (binaryName) {
        const oldPath = path.join(DEST_DIR, binaryName);
        // Rename to generic 'stockfish'
        if (fs.existsSync(DEST_FILE)) fs.unlinkSync(DEST_FILE);
        fs.renameSync(oldPath, DEST_FILE);
        
        // Make executable
        fs.chmodSync(DEST_FILE, '755');
        console.log('Stockfish installed successfully!');
        
        // Cleanup tar
        fs.unlinkSync(tarFile);
      } else {
        console.error('Could not find extracted binary.');
        process.exit(1);
      }
    } catch (e) {
      console.error('Extraction failed:', e);
      process.exit(1);
    }
  });
}
