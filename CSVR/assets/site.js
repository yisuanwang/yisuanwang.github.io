'use strict';

const {highlights, chapters, comparisons} = JSON.parse(document.querySelector('#media-data').textContent);
const feature = document.querySelector('#feature-video');
const featureProgress = document.querySelector('#feature-progress');
const featureTitle = document.querySelector('#feature-title');
const featureKind = document.querySelector('#feature-kind');
const featureNote = document.querySelector('#feature-note');
const reelToggle = document.querySelector('#reel-toggle');
const film = document.querySelector('#film-video');
const comparisonMedia = document.querySelector('#compare-media');
const comparisonNote = document.querySelector('#compare-note');
const compareToggle = document.querySelector('#compare-toggle');
const comparisonTime = document.querySelector('#compare-time');
const comparisonClock = document.querySelector('#compare-clock');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

let highlightIndex = 0;
let autoReel = !reducedMotion.matches;
let featureVisible = true;
let comparisonPlaying = false;
let comparisonLimit = 0;
let activeTracks = [];

function chooseButtons(items, holder, setup, onChoose) {
  return items.map((item, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    setup(button, item);
    button.addEventListener('click', () => onChoose(index));
    holder.append(button);
    return button;
  });
}

function mark(buttons, index, attribute = 'aria-pressed') {
  buttons.forEach((button, i) => button.setAttribute(attribute, String(i === index)));
}

function syncReel() {
  reelToggle.textContent = autoReel ? 'Pause highlights' : 'Play highlights';
  if (!autoReel || !featureVisible || !film.paused || comparisonPlaying || document.hidden) {
    feature.pause();
    return;
  }
  if (feature.ended) feature.currentTime = 0;
  feature.play().catch(error => {
    if (error.name === 'NotAllowedError') {
      autoReel = false;
      reelToggle.textContent = 'Play highlights';
    }
  });
}

function pickHighlight(index) {
  highlightIndex = index;
  const {title, category, description, video, poster} = highlights[index];
  featureTitle.textContent = title;
  featureKind.textContent = category;
  featureNote.textContent = description;
  feature.setAttribute('aria-label', title);
  feature.poster = poster;
  feature.src = video;
  featureProgress.value = 0;
  mark(reelButtons, index);
  syncReel();
}

const reelButtons = chooseButtons(highlights, document.querySelector('#reel'), (button, item) => {
  const image = document.createElement('img');
  image.src = item.poster;
  image.alt = '';
  image.decoding = 'async';
  const label = document.createElement('span');
  label.textContent = item.title;
  button.append(image, label);
}, index => {
  film.pause();
  pauseComparisons();
  autoReel = true;
  pickHighlight(index);
});

feature.addEventListener('timeupdate', () => {
  featureProgress.value = feature.duration ? feature.currentTime / feature.duration : 0;
});
feature.addEventListener('ended', () => {
  if (autoReel) pickHighlight((highlightIndex + 1) % highlights.length);
});
reelToggle.addEventListener('click', () => {
  autoReel = !autoReel;
  syncReel();
});
document.addEventListener('visibilitychange', syncReel);
reducedMotion.addEventListener('change', event => {
  autoReel = !event.matches;
  syncReel();
});
if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(entries => {
    featureVisible = entries[0].isIntersecting;
    syncReel();
  }, {threshold: .12});
  observer.observe(feature);
}

function clock(seconds) {
  const rounded = Math.floor(seconds);
  return Math.floor(rounded / 60) + ':' + String(rounded % 60).padStart(2, '0');
}

const chapterButtons = chooseButtons(chapters, document.querySelector('#chapters'), (button, chapter) => {
  const label = document.createElement('span');
  label.textContent = chapter.title;
  const time = document.createElement('time');
  time.textContent = clock(chapter.start);
  time.dateTime = 'PT' + chapter.start + 'S';
  button.append(label, time);
}, index => {
  film.currentTime = chapters[index].start;
  film.play().catch(() => {});
});

film.addEventListener('timeupdate', () => {
  const index = Math.max(0, chapters.findLastIndex(chapter => chapter.start <= film.currentTime + .04));
  mark(chapterButtons, index, 'aria-current');
});
film.addEventListener('play', () => {
  pauseComparisons();
  syncReel();
});
film.addEventListener('pause', syncReel);
film.addEventListener('ended', syncReel);
document.querySelector('#watch-film').addEventListener('click', () => {
  film.play().catch(() => {});
});

function toggleClock(seconds) {
  comparisonTime.value = seconds;
  comparisonClock.value = seconds.toFixed(2) + ' s';
}

function pauseComparisons() {
  comparisonPlaying = false;
  for (const player of activeTracks) player.pause();
  compareToggle.textContent = 'Play together';
}

function seekComparison(seconds) {
  const time = Math.min(seconds, comparisonLimit);
  for (const player of activeTracks) player.currentTime = time;
  toggleClock(time);
}

function comparisonReady(players) {
  if (players !== activeTracks || !players.every(player => player.readyState >= 1)) return;
  comparisonLimit = Math.min(...players.map(player => player.duration)) - 1 / 24;
  comparisonTime.max = comparisonLimit;
  compareToggle.disabled = comparisonTime.disabled = !Number.isFinite(comparisonLimit) || comparisonLimit <= 0;
}

function showComparison(index) {
  pauseComparisons();
  const item = comparisons[index];
  mark(comparisonButtons, index);
  comparisonNote.textContent = item.note;
  comparisonMedia.replaceChildren();
  comparisonMedia.style.setProperty('--tracks', item.tracks.length);
  compareToggle.disabled = comparisonTime.disabled = true;
  comparisonLimit = 0;
  toggleClock(0);
  activeTracks = item.tracks.map(track => {
    const card = document.createElement('figure');
    const title = document.createElement('figcaption');
    const player = document.createElement('video');
    title.textContent = track.label;
    player.setAttribute('aria-label', track.label);
    player.preload = 'metadata';
    player.muted = true;
    player.playsInline = true;
    player.poster = track.poster;
    player.src = track.video;
    card.append(title, player);
    comparisonMedia.append(card);
    return player;
  });
  const players = activeTracks;
  const lead = players[0];
  for (const player of players) {
    player.addEventListener('loadedmetadata', () => comparisonReady(players));
    player.addEventListener('ended', () => {
      if (players === activeTracks) pauseComparisons();
    });
  }
  lead.addEventListener('timeupdate', () => {
    if (players !== activeTracks) return;
    if (comparisonPlaying) {
      for (const player of players.slice(1)) {
        if (!player.seeking && Math.abs(player.currentTime - lead.currentTime) > .14) {
          player.currentTime = lead.currentTime;
        }
      }
      if (lead.currentTime >= comparisonLimit) pauseComparisons();
    }
    toggleClock(lead.currentTime);
  });
  comparisonReady(players);
}

const comparisonButtons = chooseButtons(comparisons, document.querySelector('#compare-tabs'),
  (button, item) => { button.textContent = item.title; }, showComparison);

compareToggle.addEventListener('click', async () => {
  if (comparisonPlaying) {
    pauseComparisons();
    syncReel();
    return;
  }
  const players = activeTracks;
  if (!comparisonLimit || players.length === 0) return;
  film.pause();
  comparisonPlaying = true;
  syncReel();
  const current = players[0].currentTime;
  seekComparison(current >= comparisonLimit - .08 ? 0 : current);
  const started = await Promise.allSettled(players.map(player => player.play()));
  if (players !== activeTracks || !comparisonPlaying) return;
  if (started.some(result => result.status === 'rejected')) {
    pauseComparisons();
    syncReel();
  } else {
    compareToggle.textContent = 'Pause';
  }
});
comparisonTime.addEventListener('input', () => seekComparison(Number(comparisonTime.value)));

feature.autoplay = false;
mark(reelButtons, 0);
mark(chapterButtons, 0, 'aria-current');
showComparison(0);
syncReel();

for (const button of document.querySelectorAll('button[data-copy]')) {
  button.addEventListener('click', async () => {
    const source = document.getElementById(button.dataset.copy);
    const status = button.nextElementSibling;
    try {
      await navigator.clipboard.writeText(source.textContent);
      status.textContent = 'Copied.';
    } catch {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(source);
      selection.removeAllRanges();
      selection.addRange(range);
      status.textContent = 'Text selected. Use your device’s Copy command.';
    }
  });
}
