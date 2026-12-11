'use strict';

(function () {
  var API = 'https://api.github.com/users/noppasit-nit/repos?per_page=100';
  var CACHE_KEY = 'noppasit-hub-repos';
  var HUB_REPO = 'noppasit-nit.github.io';
  var TOPIC = 'noppasit-hub';
  var MAX_PAGES = 20;

  var mainEl = document.getElementById('main');
  var countEl = document.getElementById('count');
  var searchEl = document.getElementById('search');
  var errorEl = document.getElementById('error');
  var errorText = document.getElementById('error-text');
  var retryEl = document.getElementById('retry');
  var gridEl = document.getElementById('grid');
  var emptyEl = document.getElementById('empty');

  var projects = [];
  var loaded = false;
  var loading = false;

  var updatedFormat = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok',
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });

  function tidyName(name) {
    var cleaned = String(name || '')
      .replace(/[-_]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleaned) return '';
    return cleaned.charAt(0).toLocaleUpperCase('en-US') + cleaned.slice(1);
  }

  function initials(tidy) {
    var words = String(tidy || '').split(' ').filter(Boolean);
    if (!words.length) return '';
    if (words.length === 1) return words[0].slice(0, 2).toLocaleUpperCase('en-US');
    return (words[0].charAt(0) + words[1].charAt(0)).toLocaleUpperCase('en-US');
  }

  function formatUpdated(iso) {
    if (!iso) return '';
    var date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    var parts = updatedFormat.formatToParts(date);
    var day = '';
    var month = '';
    var year = '';
    for (var i = 0; i < parts.length; i += 1) {
      if (parts[i].type === 'day') day = parts[i].value;
      if (parts[i].type === 'month') month = parts[i].value;
      if (parts[i].type === 'year') year = parts[i].value;
    }
    if (!day || !month || !year) return '';
    return 'Updated ' + day + ' ' + month + ' ' + year;
  }

  function projectUrl(repo) {
    var home = typeof repo.homepage === 'string' ? repo.homepage.trim() : '';
    if (home) {
      try {
        var parsed = new URL(home);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return home;
      } catch (e) {
        /* Fall through to the GitHub Pages URL. */
      }
    }
    return 'https://noppasit-nit.github.io/' + encodeURIComponent(repo.name) + '/';
  }

  function isListed(repo) {
    return !!repo
      && repo.has_pages === true
      && repo.fork === false
      && repo.archived === false
      && Array.isArray(repo.topics)
      && repo.topics.indexOf(TOPIC) !== -1
      && repo.name !== HUB_REPO;
  }

  function toProject(repo) {
    var description = typeof repo.description === 'string' ? repo.description.trim() : '';
    return {
      name: repo.name,
      tidy: tidyName(repo.name) || repo.name,
      description: description,
      pushedAt: repo.pushed_at,
      url: projectUrl(repo)
    };
  }

  function selectProjects(repos) {
    return repos.filter(isListed).map(toProject).sort(function (a, b) {
      return a.tidy.localeCompare(b.tidy, 'en', { sensitivity: 'base' });
    });
  }

  function mountPicture(pic, project) {
    var local = 'previews/' + encodeURIComponent(project.name) + '.png';
    var remote = 'https://raw.githubusercontent.com/noppasit-nit/'
      + encodeURIComponent(project.name) + '/HEAD/preview.png';
    var img = document.createElement('img');
    img.alt = '';
    img.onerror = function () {
      if (img.dataset.step !== 'remote') {
        img.dataset.step = 'remote';
        img.src = remote;
        return;
      }
      img.remove();
      pic.textContent = initials(project.tidy);
    };
    img.src = local;
    pic.appendChild(img);
  }

  function createCard(project) {
    var card = document.createElement('li');
    card.className = 'card';
    card.dataset.search = [project.tidy, project.name, project.description].join('\n').toLocaleLowerCase('en-US');

    var pic = document.createElement('div');
    pic.className = 'pic';
    pic.setAttribute('aria-hidden', 'true');
    mountPicture(pic, project);

    var body = document.createElement('div');
    body.className = 'body';

    var name = document.createElement('p');
    name.className = 'name';
    name.textContent = project.tidy;
    body.appendChild(name);

    if (project.description) {
      var desc = document.createElement('p');
      desc.className = 'desc';
      desc.textContent = project.description;
      body.appendChild(desc);
    }

    var updated = formatUpdated(project.pushedAt);
    if (updated) {
      var date = document.createElement('p');
      date.className = 'date';
      date.textContent = updated;
      body.appendChild(date);
    }

    var link = document.createElement('a');
    link.className = 'open';
    link.href = project.url;
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = 'Open ↗';
    link.setAttribute('aria-label', 'Open ' + project.tidy + ' (opens in a new tab)');
    body.appendChild(link);

    card.appendChild(pic);
    card.appendChild(body);
    return card;
  }

  function applyFilter() {
    var query = searchEl.value.trim().toLocaleLowerCase('en-US');
    var shown = 0;
    var cards = gridEl.children;
    for (var i = 0; i < cards.length; i += 1) {
      var match = query === '' || (cards[i].dataset.search || '').indexOf(query) !== -1;
      cards[i].hidden = !match;
      if (match) shown += 1;
    }
    countEl.hidden = false;
    countEl.textContent = shown === 1 ? '1 project' : shown + ' projects';
    emptyEl.hidden = !(query !== '' && shown === 0);
    gridEl.hidden = shown === 0;
  }

  function paint() {
    var fragment = document.createDocumentFragment();
    for (var i = 0; i < projects.length; i += 1) {
      fragment.appendChild(createCard(projects[i]));
    }
    gridEl.replaceChildren(fragment);
    applyFilter();
  }

  function showError(message) {
    errorText.textContent = '';
    errorEl.hidden = false;
    errorText.textContent = message;
  }

  function hideError() {
    errorEl.hidden = true;
    errorText.textContent = '';
  }

  function errorMessage(error, hasProjects) {
    var lead = error && error.rateLimited
      ? 'GitHub API rate limit reached (60 requests per hour).'
      : 'Could not load projects from GitHub.';
    return hasProjects ? lead + ' Showing saved projects.' : lead;
  }

  function slimRepo(repo) {
    var topics = [];
    if (Array.isArray(repo.topics)) {
      for (var i = 0; i < repo.topics.length; i += 1) {
        if (typeof repo.topics[i] === 'string') topics.push(repo.topics[i]);
      }
    }
    return {
      name: typeof repo.name === 'string' ? repo.name : '',
      description: typeof repo.description === 'string' ? repo.description : null,
      homepage: typeof repo.homepage === 'string' ? repo.homepage : null,
      pushed_at: typeof repo.pushed_at === 'string' ? repo.pushed_at : null,
      has_pages: repo.has_pages === true,
      fork: repo.fork === true,
      archived: repo.archived === true,
      topics: topics
    };
  }

  function writeCache(repos) {
    try {
      var slim = [];
      for (var i = 0; i < repos.length; i += 1) {
        if (repos[i] && typeof repos[i].name === 'string') slim.push(slimRepo(repos[i]));
      }
      localStorage.setItem(CACHE_KEY, JSON.stringify(slim));
    } catch (e) {
      /* Private mode or a full disk should not block the list. */
    }
  }

  function readCache() {
    try {
      var raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!Array.isArray(data)) return null;
      return data.filter(function (repo) {
        return repo && typeof repo.name === 'string' && repo.name;
      });
    } catch (e) {
      return null;
    }
  }

  async function fetchAllRepos() {
    var repos = [];
    var seen = Object.create(null);
    for (var page = 1; page <= MAX_PAGES; page += 1) {
      var url = page === 1 ? API : API + '&page=' + page;
      var response;
      try {
        response = await fetch(url, { signal: AbortSignal.timeout(20000) });
      } catch (cause) {
        var networkError = new Error('Could not reach GitHub.');
        networkError.rateLimited = false;
        networkError.cause = cause;
        throw networkError;
      }
      if (!response.ok) {
        var message = '';
        try {
          var body = await response.json();
          if (body && typeof body.message === 'string') message = body.message;
        } catch (e) {
          message = '';
        }
        var remaining = response.headers.get('X-RateLimit-Remaining');
        var apiError = new Error(message || ('GitHub API returned ' + response.status));
        apiError.status = response.status;
        apiError.rateLimited = response.status === 429
          || remaining === '0'
          || /rate limit/i.test(message);
        throw apiError;
      }
      var pageRepos;
      try {
        pageRepos = await response.json();
      } catch (cause) {
        var parseError = new Error('Unexpected response from GitHub.');
        parseError.cause = cause;
        throw parseError;
      }
      if (!Array.isArray(pageRepos)) {
        throw new Error('Unexpected response from GitHub.');
      }
      for (var i = 0; i < pageRepos.length; i += 1) {
        var repo = pageRepos[i];
        if (!repo || typeof repo.name !== 'string' || seen[repo.name]) continue;
        seen[repo.name] = true;
        repos.push(repo);
      }
      if (pageRepos.length < 100) break;
    }
    return repos;
  }

  function showSaved(cached) {
    projects = selectProjects(cached);
    loaded = true;
    paint();
  }

  async function load() {
    if (loading) return;
    loading = true;
    retryEl.disabled = true;
    mainEl.setAttribute('aria-busy', 'true');
    if (!loaded) {
      countEl.hidden = false;
      countEl.textContent = 'Loading projects…';
      gridEl.hidden = true;
      emptyEl.hidden = true;
    }
    try {
      var repos = await fetchAllRepos();
      writeCache(repos);
      projects = selectProjects(repos);
      loaded = true;
      hideError();
      paint();
    } catch (error) {
      if (!loaded) {
        var cached = readCache();
        if (cached) showSaved(cached);
      }
      if (!loaded) {
        countEl.hidden = true;
        gridEl.replaceChildren();
        gridEl.hidden = true;
        emptyEl.hidden = true;
      }
      showError(errorMessage(error, loaded));
    } finally {
      loading = false;
      retryEl.disabled = false;
      mainEl.setAttribute('aria-busy', 'false');
    }
  }

  searchEl.addEventListener('input', function () {
    if (loaded) applyFilter();
  });
  retryEl.addEventListener('click', function () {
    load();
  });

  load();
}());
