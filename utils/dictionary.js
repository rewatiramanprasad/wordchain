const https = require('https');

let wordCache = new Set();
let isInitialized = false;

// Fallback list of very common words in case the server is offline or fetch fails
const fallbackWords = [
  "apple", "apricot", "avocado", "banana", "blackberry", "blueberry", "cherry", 
  "coconut", "cranberry", "date", "dragonfruit", "durian", "elderberry", "fig", 
  "grape", "grapefruit", "guava", "kiwi", "lemon", "lime", "lychee", "mango", 
  "melon", "nectarine", "orange", "papaya", "peach", "pear", "persimmon", 
  "pineapple", "plum", "pomegranate", "raspberry", "strawberry", "tangerine", 
  "watermelon", "elephant", "tiger", "rabbit", "lion", "zebra", "giraffe", 
  "monkey", "donkey", "kangaroo", "dolphin", "whale", "shark", "octopus",
  "cat", "dog", "bird", "fish", "horse", "sheep", "goat", "chicken", "duck",
  "computer", "keyboard", "mouse", "screen", "phone", "cable", "network",
  "water", "house", "window", "door", "table", "chair", "bed", "kitchen",
  "green", "blue", "yellow", "orange", "purple", "white", "black", "brown",
  "happy", "sad", "angry", "excited", "tired", "sleepy", "hungry", "thirsty",
  "run", "walk", "jump", "swim", "fly", "read", "write", "speak", "listen",
  "game", "play", "win", "lose", "score", "player", "chain", "word", "puzzle"
];

// Initialize the local cache
async function initDictionary() {
  if (isInitialized) return;
  
  // Add all fallback words first
  fallbackWords.forEach(w => wordCache.add(w.toLowerCase().trim()));
  
  try {
    console.log("Loading common English word list...");
    const url = "https://raw.githubusercontent.com/first20hours/google-10000-english/master/google-10000-english-usa-no-swears-medium.txt";
    
    // Fetch using standard https module to avoid extra dependencies on backend
    const data = await fetchText(url);
    const words = data.split('\n');
    let count = 0;
    
    words.forEach(w => {
      const cleaned = w.trim().toLowerCase();
      if (cleaned.length >= 3) {
        wordCache.add(cleaned);
        count++;
      }
    });
    
    console.log(`Loaded ${count} words from online wordlist. Cache size: ${wordCache.size}`);
    isInitialized = true;
  } catch (error) {
    console.warn("Failed to fetch online word list, using fallback offline dictionary:", error.message);
    isInitialized = true; // Use fallback
  }
}

// Helper to fetch text without dependencies
function fetchText(url) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      if (res.statusCode !== 200) {
        reject(new Error(`Failed to fetch: ${res.statusCode}`));
        return;
      }
      let body = '';
      res.on('data', (chunk) => body += chunk);
      res.on('end', () => resolve(body));
    }).on('error', (err) => reject(err));
  });
}

// Live lookup in free English dictionary API
async function checkDictionaryApi(word) {
  return new Promise((resolve) => {
    const url = `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`;
    
    https.get(url, (res) => {
      if (res.statusCode === 200) {
        resolve(true);
      } else {
        resolve(false); // 404 or other errors mean invalid word
      }
    }).on('error', () => {
      resolve(false); // Offline / API error -> treat as invalid or skip
    });
  });
}

// Validation function
async function isValidWord(word) {
  const cleaned = word.trim().toLowerCase();
  
  // Rule: Min length 3
  if (cleaned.length < 3) return false;
  
  // Rule: Only alphabetical characters
  if (!/^[a-z]+$/.test(cleaned)) return false;
  
  // Check local cache
  if (wordCache.has(cleaned)) {
    return true;
  }
  
  // Check API as fallback
  console.log(`Word "${cleaned}" not in cache, checking Dictionary API...`);
  const isReal = await checkDictionaryApi(cleaned);
  if (isReal) {
    wordCache.add(cleaned); // Add to cache for next time
    return true;
  }
  
  return false;
}

module.exports = {
  initDictionary,
  isValidWord
};
