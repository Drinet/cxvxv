let extractedData = null;

function formatBettingData(data) {
  if (!data || !data.players || data.players.length === 0) {
    return 'No betting data found';
  }

  let output = '';
  let currentMap = null;

  data.players.forEach((player, index) => {
    if (player.map !== currentMap) {
      if (currentMap !== null) {
        output += '\n\n';
      }
      currentMap = player.map;
      output += `${player.map}\n`;
      output += '═'.repeat(60) + '\n\n';
    }

    output += `${player.name}\n`;
    output += '─'.repeat(60) + '\n';

    player.bets.forEach(bet => {
      const betDisplay = `${bet.type} ${bet.threshold}`.padEnd(20);
      output += `  ${betDisplay} ${bet.odds.toFixed(2)}\n`;
    });

    output += '\n';
  });

  return output;
}

document.addEventListener('DOMContentLoaded', () => {
  const extractBtn = document.getElementById('extractBtn');
  const copyBtn = document.getElementById('copyBtn');
  const output = document.getElementById('output');
  const status = document.getElementById('status');

  extractBtn.addEventListener('click', extractOdds);
  copyBtn.addEventListener('click', copyToClipboard);
});

async function extractOdds() {
  const extractBtn = document.getElementById('extractBtn');
  const copyBtn = document.getElementById('copyBtn');
  const output = document.getElementById('output');
  const status = document.getElementById('status');

  extractBtn.disabled = true;
  extractBtn.textContent = 'Extracting...';

  showStatus('Scrolling through page to load all content...', 'info');

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: scrollToLoadAll,
    });

    await new Promise(resolve => setTimeout(resolve, 1000));

    showStatus('Extracting betting data...', 'info');

    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: extractBettingData,
    });

    if (results && results[0] && results[0].result) {
      extractedData = results[0].result;

      if (extractedData.total_bets && extractedData.total_bets > 0) {
        output.textContent = formatBettingData(extractedData);
        copyBtn.disabled = false;
        showStatus(`Successfully extracted ${extractedData.total_bets} bets for ${extractedData.total_players} players!`, 'success');
      } else {
        output.textContent = 'No betting data found on this page';
        showStatus('No betting data found on this page', 'error');
      }
    } else {
      showStatus('Failed to extract data from page', 'error');
      output.textContent = '';
    }
  } catch (error) {
    showStatus('Error: ' + error.message, 'error');
    output.textContent = '';
    console.error('Extraction error:', error);
  } finally {
    extractBtn.disabled = false;
    extractBtn.textContent = 'Extract Odds';
  }
}

function scrollToLoadAll() {
  return new Promise((resolve) => {
    let totalHeight = 0;
    const distance = 500;
    const scrollDelay = 200;

    const timer = setInterval(() => {
      const scrollHeight = document.body.scrollHeight;
      window.scrollBy(0, distance);
      totalHeight += distance;

      if (totalHeight >= scrollHeight) {
        clearInterval(timer);
        window.scrollTo(0, 0);
        setTimeout(resolve, 500);
      }
    }, scrollDelay);
  });
}

function extractBettingData() {
  function isVisibleElement(element) {
    if (!element.offsetParent && element.offsetWidth === 0 && element.offsetHeight === 0) {
      return false;
    }
    const style = window.getComputedStyle(element);
    return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
  }

  function isValidOdds(odds) {
    return !isNaN(odds) && odds >= 1.01 && odds <= 50;
  }

  function getCleanText(element) {
    return element ? element.textContent.trim() : '';
  }

  function getElementYPosition(element) {
    const rect = element.getBoundingClientRect();
    return rect.top + window.scrollY;
  }

  function isValidPlayerName(text) {
    const sportCategories = /^(Over|Under|Map|Total|Match|Headshots|Players|by|the|Baseball|Basketball|Bowling|Chess|Cricket|Darts|Esports|Futsal|Golf|Handball|Motorsports|Politics|Snooker|Soccer|Tennis|Trot|Bandy|Badminton|Boxing|Cycling|Diving|Field|Hockey|Ice|Lacrosse|MMA|Rugby|Volleyball|Waterpolo|Badminton|American|Aussie|Arena|League|Kabaddi|Netball|Hurling|Camogie|Handball|Floorball|Sepak|Takraw)$/i;

    return text &&
           text.length > 0 &&
           text.length < 30 &&
           !text.match(/\d+\.\d{2}/) &&
           !text.match(sportCategories) &&
           !text.match(/^\d+$/) &&
           text.match(/^[a-zA-Z0-9]+$/);
  }

  console.log('Starting extraction...');

  const playerElements = [];
  const allElements = Array.from(document.querySelectorAll('*'));

  allElements.forEach(element => {
    if (!isVisibleElement(element)) return;

    const text = getCleanText(element);

    if (text && text.length >= 2 && text.length <= 15) {
      if (isValidPlayerName(text)) {
        const hasOnlyTextNode = Array.from(element.childNodes).every(
          node => node.nodeType === Node.TEXT_NODE || (node.nodeType === Node.ELEMENT_NODE && !getCleanText(node))
        );

        if (hasOnlyTextNode || element.children.length === 0) {
          playerElements.push({
            name: text,
            element: element,
            yPosition: getElementYPosition(element)
          });
        }
      }
    }
  });

  playerElements.sort((a, b) => a.yPosition - b.yPosition);
  console.log('Found potential players:', playerElements.map(p => p.name));

  const mapHeaders = [];
  allElements.forEach(element => {
    if (!isVisibleElement(element)) return;
    const text = getCleanText(element);
    const mapMatch = text.match(/^(Map\s+\d+)/i);
    if (mapMatch) {
      mapHeaders.push({
        name: mapMatch[1],
        element: element,
        yPosition: getElementYPosition(element)
      });
    }
  });

  mapHeaders.sort((a, b) => a.yPosition - b.yPosition);
  console.log('Found maps:', mapHeaders.map(m => m.name));

  function findPlayerForElement(element) {
    const elementY = getElementYPosition(element);

    let closestPlayer = null;
    let minDistance = Infinity;

    for (let i = 0; i < playerElements.length; i++) {
      const player = playerElements[i];
      const distance = elementY - player.yPosition;

      if (distance >= 0 && distance < minDistance) {
        minDistance = distance;
        closestPlayer = player.name;
      }
    }

    return closestPlayer;
  }

  function findMapForElement(element) {
    const elementY = getElementYPosition(element);

    let closestMap = 'Map 1';
    let minDistance = Infinity;

    for (let i = 0; i < mapHeaders.length; i++) {
      const map = mapHeaders[i];
      const distance = elementY - map.yPosition;

      if (distance >= 0 && distance < minDistance) {
        minDistance = distance;
        closestMap = map.name;
      }
    }

    return closestMap;
  }

  const betsMap = new Map();
  const processedElements = new Set();

  allElements.forEach(element => {
    if (!isVisibleElement(element)) return;
    if (processedElements.has(element)) return;

    const text = getCleanText(element);
    if (!text || text.length > 50) return;

    const betMatch = text.match(/(Over|Under)\s*(\d+\.?\d*)\s*(\d+\.\d{2})/i);

    if (betMatch) {
      const type = betMatch[1].charAt(0).toUpperCase() + betMatch[1].slice(1).toLowerCase();
      const threshold = parseFloat(betMatch[2]);
      const odds = parseFloat(betMatch[3]);

      if (isValidOdds(odds) && !isNaN(threshold) && threshold > 0) {
        processedElements.add(element);

        const playerName = findPlayerForElement(element);
        const mapName = findMapForElement(element);

        if (playerName) {
          const key = `${mapName}|${playerName}|${type}|${threshold}|${odds}`;

          if (!betsMap.has(key)) {
            betsMap.set(key, {
              map: mapName,
              player: playerName,
              type: type,
              threshold: threshold,
              odds: odds
            });
            console.log(`Found: ${playerName} - ${type} ${threshold} @ ${odds}`);
          }
        }
      }
    }
  });

  const allBets = Array.from(betsMap.values());
  console.log('Total unique bets extracted:', allBets.length);

  const mapGroups = {};
  allBets.forEach(bet => {
    if (!mapGroups[bet.map]) {
      mapGroups[bet.map] = {};
    }
    if (!mapGroups[bet.map][bet.player]) {
      mapGroups[bet.map][bet.player] = [];
    }
    mapGroups[bet.map][bet.player].push({
      type: bet.type,
      threshold: bet.threshold,
      odds: bet.odds
    });
  });

  const players = [];
  Object.keys(mapGroups).sort().forEach(mapName => {
    const playerMap = mapGroups[mapName];
    Object.keys(playerMap).sort().forEach(playerName => {
      const bets = playerMap[playerName].sort((a, b) => {
        if (a.threshold !== b.threshold) {
          return a.threshold - b.threshold;
        }
        return a.type === 'Over' ? -1 : 1;
      });

      players.push({
        map: mapName,
        name: playerName,
        bets: bets
      });
    });
  });

  return {
    extracted_at: new Date().toISOString(),
    url: window.location.href,
    total_players: players.length,
    total_bets: allBets.length,
    players: players
  };
}

function copyToClipboard() {
  const copyBtn = document.getElementById('copyBtn');
  const status = document.getElementById('status');

  if (!extractedData) {
    showStatus('No data to copy', 'error');
    return;
  }

  const formattedText = formatBettingData(extractedData);

  navigator.clipboard.writeText(formattedText).then(() => {
    const originalText = copyBtn.textContent;
    copyBtn.textContent = 'Copied!';
    showStatus('Betting data copied to clipboard!', 'success');

    setTimeout(() => {
      copyBtn.textContent = originalText;
    }, 2000);
  }).catch(err => {
    showStatus('Failed to copy: ' + err.message, 'error');
  });
}

function showStatus(message, type) {
  const status = document.getElementById('status');
  status.textContent = message;
  status.className = `status ${type}`;
}
