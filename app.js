/* 认知拓展 · 交互学习页
   Plain static JS. No dependencies, no eval, no external requests except the
   learner-clicked GitHub "new issue" page. All article content comes from the
   backend-generated public JSON described in the cloud blueprint. */
(function () {
  'use strict';

  document.documentElement.classList.remove('no-js');

  var DATA_ROOT = './data/';
  var ISSUE_BASE = 'https://github.com/Abagnale-J/AI-/issues/new';
  var MAX_REFLECTION = 1200;
  /* GitHub rejects new-issue URLs somewhere above 8 KB (414). Stay below that. */
  var MAX_ISSUE_URL = 7600;
  var STORE_PREFIX = 'cog-expansion.v1.';
  var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  var QIDS = ['q1', 'q2', 'q3'];
  var KEY_LETTERS = ['A', 'B', 'C', 'D'];
  /* C0 controls other than tab (\u0009) and newline (\u000A). These can make
     JSON.stringify emit six-byte \u00XX escapes and blow up the base64 marker,
     so they are removed during input/submit normalisation. */
  var REFLECTION_CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g;

  function dataUrl(rel) { return new URL(rel, document.baseURI).href; }
  var INDEX_URL = dataUrl('./data/index.json');
  function articleUrl(date) { return dataUrl('./data/articles/' + encodeURIComponent(date) + '.json'); }
  function keysUrl(date) { return dataUrl('./data/keys/' + encodeURIComponent(date) + '.json'); }

  var reduceMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  function scrollBehavior() { return reduceMotionQuery.matches ? 'auto' : 'smooth'; }

  var byId = function (id) { return document.getElementById(id); };

  var els = {
    topbar: byId('topbar'),
    brandHome: byId('brandHome'),
    issueSelect: byId('issueSelect'),
    readProgressBar: byId('readProgressBar'),

    loadingView: byId('loadingView'),
    stateView: byId('stateView'),
    stateEyebrow: byId('stateEyebrow'),
    stateTitle: byId('stateTitle'),
    stateMessage: byId('stateMessage'),
    stateRetry: byId('stateRetry'),
    stateLatest: byId('stateLatest'),

    issueView: byId('issueView'),
    archiveDrawer: byId('archiveDrawer'),
    archiveDrawerCount: byId('archiveDrawerCount'),
    archiveList: byId('archiveList'),
    archiveListMobile: byId('archiveListMobile'),
    recoveryPanel: byId('recoveryPanel'),
    recoveryText: byId('recoveryText'),
    recoveryList: byId('recoveryList'),
    recoveryRetryBtn: byId('recoveryRetryBtn'),

    heroKicker: document.querySelector('.hero-kicker'),
    heroIssue: byId('heroIssue'),
    heroDate: byId('heroDate'),
    articleTitle: byId('articleTitle'),
    articleSubtitle: byId('articleSubtitle'),
    heroLevel: byId('heroLevel'),
    heroMinutes: byId('heroMinutes'),
    heroQuizMeta: byId('heroQuizMeta'),
    heroJump: document.querySelector('.hero-jump'),

    articleBody: byId('articleBody'),
    footerNoteWrap: byId('footerNoteWrap'),
    footerNote: byId('footerNote'),
    sourcesWrap: byId('sourcesWrap'),
    sourcesCount: byId('sourcesCount'),
    sourcesList: byId('sourcesList'),

    quiz: byId('quiz'),
    quizStatus: byId('quizStatus'),
    importBanner: byId('importBanner'),
    importBannerText: byId('importBannerText'),
    importReviewBtn: byId('importReviewBtn'),
    importRedoBtn: byId('importRedoBtn'),
    importError: byId('importError'),
    answerForm: byId('answerForm'),
    quizList: byId('quizList'),

    reflection: byId('reflection'),
    reflectionCount: byId('reflectionCount'),
    clearDraftBtn: byId('clearDraftBtn'),

    submitCard: byId('submitCard'),
    submitBtn: byId('submitBtn'),
    submitBtnLabel: byId('submitBtnLabel'),
    submitProgress: byId('submitProgress'),
    submitError: byId('submitError'),

    result: byId('result'),
    scoreRing: byId('scoreRing'),
    scoreValue: byId('scoreValue'),
    scoreTotal: byId('scoreTotal'),
    resultEyebrow: byId('resultEyebrow'),
    resultHeading: byId('resultHeading'),
    resultSummary: byId('resultSummary'),
    deliveryBanner: byId('deliveryBanner'),
    deliveryIcon: byId('deliveryIcon'),
    deliveryTitle: byId('deliveryTitle'),
    deliveryText: byId('deliveryText'),
    cloudStatus: byId('cloudStatus'),
    refreshCloudBtn: byId('refreshCloudBtn'),
    retryDeliveryBtn: byId('retryDeliveryBtn'),
    copyBtn: byId('copyBtn'),
    redoBtn: byId('redoBtn'),
    popupNote: byId('popupNote'),
    copyStatus: byId('copyStatus'),
    lengthNote: byId('lengthNote'),
    saveNoticePending: byId('saveNoticePending'),
    saveNoticePendingIcon: byId('saveNoticePendingIcon'),
    saveNoticePendingTitle: byId('saveNoticePendingTitle'),
    saveNoticePendingText: byId('saveNoticePendingText'),
    saveNoticeDone: byId('saveNoticeDone'),
    reflectionSnapshot: byId('reflectionSnapshot'),

    stepQuiz: byId('stepQuiz'),
    stepWrite: byId('stepWrite'),
    stepGrade: byId('stepGrade'),
    railTip: byId('railTip'),
    stepEls: {
      quiz: document.querySelector('.step[data-step="quiz"]'),
      write: document.querySelector('.step[data-step="write"]'),
      grade: document.querySelector('.step[data-step="grade"]')
    },

    liveRegion: byId('liveRegion')
  };

  var state = {
    index: null,
    date: null,
    article: null,
    view: 'idle', // idle | loading | editing | graded | imported | error
    keys: null,
    graded: null,
    issue: null,
    draft: { answers: {}, reflection: '' },
    warnMissing: [],
    submitErrorKind: null,
    submitting: false,
    reviewLoading: false,
    importedRevealed: false,
    importErrorShown: false,
    pendingLocal: false,
    cloudConfirmed: false,
    freshGuard: false,
    refreshLoading: false,
    loadSeq: 0,
    loadAbort: null,
    retry: null
  };

  /* ------------------------------------------------------------------ *
   * small helpers
   * ------------------------------------------------------------------ */

  function setTextIfChanged(node, text) {
    if (node && node.textContent !== text) node.textContent = text;
  }

  function pad2(n) { return String(n).padStart(2, '0'); }

  function issueLabel(issue) {
    return (Number.isInteger(issue) && issue > 0) ? ('第 ' + pad2(issue) + ' 篇') : '本篇';
  }

  function isValidDateString(value) {
    if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
    var parts = value.split('-').map(Number);
    var dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    return dt.getUTCFullYear() === parts[0] && dt.getUTCMonth() === parts[1] - 1 && dt.getUTCDate() === parts[2];
  }

  function rawDateParam() {
    try { return new URLSearchParams(window.location.search).get('d'); }
    catch (err) { return null; }
  }

  function makeKindError(kind, message) {
    var e = new Error(message || kind);
    e.kind = kind;
    return e;
  }

  function announce(message) {
    if (!els.liveRegion) return;
    els.liveRegion.textContent = '';
    window.setTimeout(function () { els.liveRegion.textContent = message; }, 30);
  }

  /* Normalise text to well-formed UTF-16 without touching ordinary emoji or
     multi-codepoint sequences. String.prototype.toWellFormed is available in
     current browsers; the small loop is a fallback for older ones. */
  function toWellFormedText(text) {
    if (typeof text.toWellFormed === 'function') return text.toWellFormed();
    var out = '';
    for (var i = 0; i < text.length; i++) {
      var code = text.charCodeAt(i);
      if (code >= 0xD800 && code <= 0xDBFF) {
        var next = text.charCodeAt(i + 1);
        if (next >= 0xDC00 && next <= 0xDFFF) {
          out += text.charAt(i) + text.charAt(i + 1);
          i += 1;
        } else {
          out += '\uFFFD';
        }
      } else if (code >= 0xDC00 && code <= 0xDFFF) {
        out += '\uFFFD';
      } else {
        out += text.charAt(i);
      }
    }
    return out;
  }

  function normalizeReflection(text) {
    if (typeof text !== 'string') return '';
    var value = toWellFormedText(text).replace(REFLECTION_CONTROL_RE, '');
    if (value.length > MAX_REFLECTION) value = value.slice(0, MAX_REFLECTION);
    /* Do not leave half of a surrogate pair at the truncation boundary. */
    if (value.length && /[\uD800-\uDBFF]$/.test(value)) value = value.slice(0, -1);
    return value;
  }

  /* ------------------------------------------------------------------ *
   * local storage (best effort: private mode may throw)
   * ------------------------------------------------------------------ */

  function storageGet(key) {
    try {
      var raw = window.localStorage.getItem(STORE_PREFIX + key);
      return raw ? JSON.parse(raw) : null;
    } catch (err) { return null; }
  }

  function storageSet(key, value) {
    try {
      window.localStorage.setItem(STORE_PREFIX + key, JSON.stringify(value));
      return true;
    } catch (err) { return false; }
  }

  function storageRemove(key) {
    try { window.localStorage.removeItem(STORE_PREFIX + key); } catch (err) { /* ignore */ }
  }

  function draftKey(date) { return 'draft.' + date; }
  function gradedKey(date) { return 'graded.' + date; }

  function persistDraft() {
    if (!state.article) return;
    var empty = Object.keys(state.draft.answers).length === 0 && state.draft.reflection === '';
    if (empty) storageRemove(draftKey(state.article.date));
    else storageSet(draftKey(state.article.date), {
      answers: state.draft.answers,
      reflection: state.draft.reflection,
      updatedAt: Date.now()
    });
  }

  function readDraft(article) {
    var out = { answers: {}, reflection: '' };
    var raw = storageGet(draftKey(article.date));
    if (!raw || typeof raw !== 'object') return out;
    if (raw.answers && typeof raw.answers === 'object') {
      article.quiz.forEach(function (q) {
        var picked = raw.answers[q.id];
        if (typeof picked === 'string' && q.options.some(function (o) { return o.key === picked; })) {
          out.answers[q.id] = picked;
        }
      });
    }
    if (typeof raw.reflection === 'string') out.reflection = normalizeReflection(raw.reflection);
    return out;
  }

  function readLocalGraded(article) {
    var g = storageGet(gradedKey(article.date));
    if (!g || typeof g !== 'object' || g.date !== article.date) return null;
    if (!g.answers || !g.keyAnswers || typeof g.answers !== 'object' || typeof g.keyAnswers !== 'object') return null;
    if (typeof g.reflection !== 'string') return null;
    var answers = {};
    var keyAnswers = {};
    var explanations = {};
    var score = 0;
    for (var i = 0; i < article.quiz.length; i++) {
      var q = article.quiz[i];
      var picked = g.answers[q.id];
      var correct = g.keyAnswers[q.id];
      if (typeof picked !== 'string' || !q.options.some(function (o) { return o.key === picked; })) return null;
      if (typeof correct !== 'string' || !q.options.some(function (o) { return o.key === correct; })) return null;
      answers[q.id] = picked;
      keyAnswers[q.id] = correct;
      explanations[q.id] = (g.explanations && typeof g.explanations[q.id] === 'string') ? g.explanations[q.id] : '';
      if (picked === correct) score += 1;
    }
    return {
      date: article.date,
      issue: Number.isInteger(g.issue) ? g.issue : article.issue,
      clientId: typeof g.clientId === 'string' && g.clientId ? g.clientId : undefined,
      submittedAt: typeof g.submittedAt === 'string' && g.submittedAt ? g.submittedAt : undefined,
      answers: answers,
      reflection: normalizeReflection(g.reflection),
      keyAnswers: keyAnswers,
      explanations: explanations,
      score: score,
      total: article.quiz.length,
      gradedAt: typeof g.gradedAt === 'number' ? g.gradedAt : Date.now()
    };
  }

  /* ------------------------------------------------------------------ *
   * network
   * ------------------------------------------------------------------ */

  function cloneData(value) {
    if (value === null || typeof value !== 'object') return value;
    if (typeof window.structuredClone === 'function') {
      try { return window.structuredClone(value); } catch (err) { /* fall through */ }
    }
    return JSON.parse(JSON.stringify(value));
  }

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  /* Optional single-file deployment: the publisher may inline the data and set
     window.__COG_DATA__ = { index, articles: { "YYYY-MM-DD": article }, keys: { "YYYY-MM-DD": key } }
     before this script runs. Lookups are lazy (the keys bucket is not touched by
     boot or by ordinary editing) and every read returns a fresh deep copy, so
     the bootstrap object itself is never mutated. When __COG_DATA__ is absent
     the normal fetch path below is used unchanged for local development. */
  function bootstrapLookup(url) {
    var data = window.__COG_DATA__;
    if (!data || typeof data !== 'object') return null;
    var href;
    try { href = new URL(url, document.baseURI).href; } catch (err) { return null; }
    if (href === INDEX_URL) {
      if (hasOwn(data, 'index') && data.index !== null && data.index !== undefined) {
        return { found: true, value: data.index };
      }
      return { found: true, missing: true };
    }
    var path;
    try { path = new URL(href).pathname; } catch (err) { return null; }
    var m = /(?:^|\/)data\/(articles|keys)\/(\d{4}-\d{2}-\d{2})\.json$/.exec(path);
    if (!m) return null;
    var bucketName = m[1];
    var date = m[2];
    var bucket = data[bucketName];
    if (bucket && typeof bucket === 'object' && hasOwn(bucket, date) && bucket[date] !== null && bucket[date] !== undefined) {
      return { found: true, value: bucket[date] };
    }
    return { found: true, missing: true };
  }

  async function fetchJson(url, options) {
    options = options || {};
    var boot = bootstrapLookup(url);
    if (boot) {
      if (boot.missing) {
        var missing = makeKindError('not-found', 'bootstrap data missing');
        missing.status = 404;
        throw missing;
      }
      return cloneData(boot.value);
    }
    var external = options.signal || null;
    var timeoutMs = options.timeoutMs || 15000;
    var ctrl = new AbortController();
    var timedOut = false;
    function onExternalAbort() { ctrl.abort(); }
    if (external) {
      if (external.aborted) ctrl.abort();
      else external.addEventListener('abort', onExternalAbort, { once: true });
    }
    var timer = window.setTimeout(function () { timedOut = true; ctrl.abort(); }, timeoutMs);
    try {
      var res;
      try {
        res = await fetch(url, {
          signal: ctrl.signal,
          cache: 'no-store',
          headers: { Accept: 'application/json' }
        });
      } catch (err) {
        if (timedOut) throw makeKindError('timeout', '请求超时');
        if (external && external.aborted) {
          var aborted = new Error('aborted');
          aborted.kind = 'abort';
          aborted.name = 'AbortError';
          throw aborted;
        }
        throw makeKindError('network', '网络请求失败');
      }
      if (!res.ok) {
        var httpErr = makeKindError(res.status === 404 ? 'not-found' : 'http', 'HTTP ' + res.status);
        httpErr.status = res.status;
        throw httpErr;
      }
      try { return await res.json(); }
      catch (err) { throw makeKindError('bad-json', '返回的不是合法 JSON'); }
    } finally {
      window.clearTimeout(timer);
      if (external) external.removeEventListener('abort', onExternalAbort);
    }
  }

  /* ------------------------------------------------------------------ *
   * data normalisation (contract is trusted; guard against a broken deploy)
   * ------------------------------------------------------------------ */

  function normalizeIndex(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.issues)) throw makeKindError('index-format');
    var issues = [];
    raw.issues.forEach(function (it) {
      if (!it || typeof it !== 'object' || !isValidDateString(it.date)) return;
      issues.push({
        date: it.date,
        issue: Number.isInteger(it.issue) ? it.issue : null,
        title: typeof it.title === 'string' ? it.title : '',
        level: typeof it.level === 'string' ? it.level : '',
        estimatedMinutes: Number.isFinite(it.estimatedMinutes) ? it.estimatedMinutes : null,
        answered: Boolean(it.answered),
        score: (typeof it.score === 'number' && Number.isFinite(it.score)) ? it.score : null
      });
    });
    if (!issues.length) throw makeKindError('index-empty');
    var latest = isValidDateString(raw.latest) ? raw.latest : issues[0].date;
    return { latest: latest, issues: issues };
  }

  function normalizeArticle(raw, requestedDate, entry) {
    if (!raw || typeof raw !== 'object') throw makeKindError('article-format');
    if (typeof raw.title !== 'string' || !raw.title.trim()) throw makeKindError('article-format');
    if (typeof raw.bodyHtml !== 'string' || !raw.bodyHtml.trim()) throw makeKindError('article-format');
    if (!Array.isArray(raw.quiz) || raw.quiz.length !== QIDS.length) throw makeKindError('article-format');

    var quiz = raw.quiz.map(function (q, index) {
      var qid = 'q' + (index + 1);
      if (!q || typeof q !== 'object' || q.id !== qid) throw makeKindError('article-format');
      if (typeof q.prompt !== 'string' || !q.prompt.trim()) throw makeKindError('article-format');
      if (!Array.isArray(q.options) || q.options.length !== KEY_LETTERS.length) throw makeKindError('article-format');
      var options = q.options.map(function (o, oi) {
        if (!o || typeof o !== 'object' || o.key !== KEY_LETTERS[oi]) throw makeKindError('article-format');
        if (typeof o.text !== 'string' || !o.text.trim()) throw makeKindError('article-format');
        return { key: o.key, text: o.text };
      });
      return { id: qid, prompt: q.prompt, options: options };
    });

    var sources = [];
    if (Array.isArray(raw.sources)) {
      raw.sources.forEach(function (s, i) {
        if (!s || typeof s !== 'object') return;
        var label = typeof s.label === 'string' ? s.label : '';
        var note = typeof s.note === 'string' ? s.note : '';
        var url = typeof s.url === 'string' ? s.url : '';
        if (!label && !note && !url) return;
        sources.push({
          id: (typeof s.id === 'string' && s.id) ? s.id : ('S' + (i + 1)),
          label: label || url,
          url: url,
          note: note
        });
      });
    }

    var date = isValidDateString(raw.date) ? raw.date : requestedDate;
    return {
      date: date,
      issue: Number.isInteger(raw.issue) ? raw.issue : (entry && Number.isInteger(entry.issue) ? entry.issue : null),
      level: typeof raw.level === 'string' ? raw.level : ((entry && entry.level) || ''),
      title: raw.title,
      subtitle: typeof raw.subtitle === 'string' ? raw.subtitle : '',
      estimatedMinutes: Number.isFinite(raw.estimatedMinutes) ? raw.estimatedMinutes : null,
      bodyHtml: raw.bodyHtml,
      sources: sources,
      quiz: quiz,
      footerNote: typeof raw.footerNote === 'string' ? raw.footerNote : ''
    };
  }

  function normalizeKeys(raw, article) {
    if (!raw || typeof raw !== 'object') throw makeKindError('keys-format');
    if (raw.date !== undefined && raw.date !== article.date) throw makeKindError('keys-format');
    if (!raw.answers || typeof raw.answers !== 'object') throw makeKindError('keys-format');
    var answers = {};
    var explanations = {};
    article.quiz.forEach(function (q) {
      var a = raw.answers[q.id];
      if (typeof a !== 'string' || !q.options.some(function (o) { return o.key === a; })) {
        throw makeKindError('keys-format');
      }
      answers[q.id] = a;
      explanations[q.id] = (raw.explanations && typeof raw.explanations[q.id] === 'string') ? raw.explanations[q.id] : '';
    });
    return { answers: answers, explanations: explanations };
  }

  function getIssueEntry(date) {
    if (!state.index) return null;
    for (var i = 0; i < state.index.issues.length; i++) {
      if (state.index.issues[i].date === date) return state.index.issues[i];
    }
    return null;
  }

  /* ------------------------------------------------------------------ *
   * direct inbox delivery (webhook.site) + raw cloud confirmation
   * ------------------------------------------------------------------ */

  var deliveryInFlight = {};
  var deliveryPromises = {};
  var deliveryErrors = {};
  var recoveryAttempt = null;
  var recoveryAttemptRunning = false;

  function inboxConfigUrl() {
    var data = window.__COG_DATA__;
    var url = data && data.inbox && typeof data.inbox.url === 'string' ? data.inbox.url.trim() : '';
    return /^https?:\/\//i.test(url) ? url : '';
  }

  function makeClientId() {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
    } catch (err) { /* fall through */ }
    var hex = '0123456789abcdef';
    var out = '';
    try {
      if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
        var bytes = new Uint8Array(16);
        window.crypto.getRandomValues(bytes);
        for (var i = 0; i < bytes.length; i++) out += hex.charAt(bytes[i] & 15);
        return 'fallback-' + Date.now().toString(36) + '-' + out;
      }
    } catch (err) { /* fall through */ }
    for (var j = 0; j < 32; j++) out += hex.charAt(Math.floor(Math.random() * 16));
    return 'fallback-' + Date.now().toString(36) + '-' + out;
  }

  function ensureGradedIdentity(graded) {
    var changed = false;
    if (!graded.clientId) { graded.clientId = makeClientId(); changed = true; }
    if (!graded.submittedAt) {
      var stamp = (typeof graded.gradedAt === 'number' && isFinite(graded.gradedAt)) ? graded.gradedAt : Date.now();
      graded.submittedAt = new Date(stamp).toISOString();
      changed = true;
    }
    if (!Number.isInteger(graded.issue)) {
      var entry = getIssueEntry(graded.date);
      if (entry && Number.isInteger(entry.issue)) { graded.issue = entry.issue; changed = true; }
      else if (state.article && state.article.date === graded.date && Number.isInteger(state.article.issue)) {
        graded.issue = state.article.issue; changed = true;
      }
    }
    if (changed) storageSet(gradedKey(graded.date), graded);
    return graded;
  }

  function buildInboxPayload(graded) {
    ensureGradedIdentity(graded);
    return {
      v: 1,
      kind: 'cognitive-answer',
      clientId: graded.clientId,
      date: graded.date,
      issue: graded.issue,
      answers: { q1: graded.answers.q1, q2: graded.answers.q2, q3: graded.answers.q3 },
      reflection: graded.reflection,
      submittedAt: graded.submittedAt
    };
  }

  function hasInboxSent(graded) {
    var sent = storageGet('inboxSent.' + graded.date);
    return Boolean(sent && typeof sent === 'object' && sent.clientId && sent.clientId === graded.clientId);
  }

  function markInboxSent(graded) {
    storageSet('inboxSent.' + graded.date, {
      clientId: graded.clientId,
      d: graded.date,
      date: graded.date,
      issue: graded.issue,
      score: graded.score,
      reflection: graded.reflection,
      submittedAt: graded.submittedAt
    });
  }

  async function postToInbox(graded) {
    var url = inboxConfigUrl();
    if (!url) throw makeKindError('no-inbox', '缺少云端收件箱配置');
    var payload = buildInboxPayload(graded);
    if (!Number.isInteger(payload.issue)) throw makeKindError('bad-payload', '缺少期号');
    var ctrl = new AbortController();
    var timer = window.setTimeout(function () { ctrl.abort(); }, 15000);
    try {
      var res;
      try {
        res = await fetch(url, {
          method: 'POST',
          mode: 'cors',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: ctrl.signal
        });
      } catch (err) {
        throw makeKindError('network', '网络异常');
      }
      if (!res.ok) {
        var httpErr = makeKindError('http', 'HTTP ' + res.status);
        httpErr.status = res.status;
        throw httpErr;
      }
      return payload;
    } finally {
      window.clearTimeout(timer);
    }
  }

  function deliveryErrorMessage(err) {
    if (err && err.kind === 'no-inbox') return '页面没有配置云端收件箱（inbox.url），所以这次还没送达。';
    if (err && err.kind === 'bad-payload') return '这份作答缺少必要信息，暂时无法送达云端收件箱。';
    if (err && err.kind === 'http') return '云端收件箱返回 HTTP ' + err.status + '，这次作答还没送达。';
    if (err && err.kind === 'timeout') return '送达云端收件箱超时，这次作答还没送达。';
    return '网络异常，没联系上云端收件箱，这次作答还没送达。';
  }

  async function deliverGraded(graded) {
    if (!graded || !graded.date) return false;
    ensureGradedIdentity(graded);
    var date = graded.date;
    if (hasInboxSent(graded)) {
      if (state.graded && state.graded.date === date) { updateDeliveryStatus(); updateProgressUI(); }
      return true;
    }
    if (deliveryPromises[date]) return deliveryPromises[date];
    deliveryInFlight[date] = true;
    delete deliveryErrors[date];
    if (state.graded && state.graded.date === date) { updateDeliveryStatus(); updateProgressUI(); }
    var promise = (async function () {
      try {
        await postToInbox(graded);
        markInboxSent(graded);
        delete deliveryErrors[date];
        return true;
      } catch (err) {
        deliveryErrors[date] = deliveryErrorMessage(err);
        return false;
      } finally {
        delete deliveryInFlight[date];
        delete deliveryPromises[date];
        if (state.graded && state.graded.date === date) {
          updateDeliveryStatus();
          updateProgressUI();
          if (state.deliveryStatus === 'delivered' && !pollTimer) startCloudPolling();
        }
        updateRecoveryPanel();
      }
    })();
    deliveryPromises[date] = promise;
    return promise;
  }

  function listPendingLocalGraded() {
    var storageKeys = [];
    try {
      for (var i = 0; i < window.localStorage.length; i++) {
        var key = window.localStorage.key(i);
        if (key && key.indexOf(STORE_PREFIX + 'graded.') === 0) storageKeys.push(key);
      }
    } catch (err) { return []; }
    var items = [];
    storageKeys.forEach(function (storageKey) {
      var date = storageKey.slice((STORE_PREFIX + 'graded.').length);
      if (!isValidDateString(date)) return;
      var entry = getIssueEntry(date);
      if (entry && entry.answered === true) return;
      var g = storageGet(gradedKey(date));
      if (!g || typeof g !== 'object' || g.date !== date) return;
      if (!g.answers || typeof g.answers !== 'object') return;
      if (typeof g.reflection !== 'string' || typeof g.score !== 'number') return;
      ensureGradedIdentity(g);
      items.push({ date: date, graded: g, entry: entry });
    });
    items.sort(function (a, b) { return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0); });
    return items;
  }

  async function autoDeliverPendingLocalAnswers() {
    if (recoveryAttemptRunning) return;
    var pending = listPendingLocalGraded();
    var unsent = pending.filter(function (item) { return !hasInboxSent(item.graded); });
    if (!unsent.length) { updateRecoveryPanel(); return; }
    recoveryAttemptRunning = true;
    recoveryAttempt = {
      attempted: unsent.map(function (item) { return item.date; }),
      success: [], failed: [], running: true
    };
    updateRecoveryPanel();
    var results = await Promise.all(unsent.map(function (item) {
      var current = (state.graded && state.graded.date === item.date) ? state.graded : item.graded;
      return deliverGraded(current).then(
        function (ok) { return { date: item.date, ok: Boolean(ok) }; },
        function () { return { date: item.date, ok: false }; }
      );
    }));
    results.forEach(function (r) {
      if (r.ok) recoveryAttempt.success.push(r.date); else recoveryAttempt.failed.push(r.date);
    });
    recoveryAttempt.success.sort();
    recoveryAttempt.failed.sort();
    recoveryAttempt.running = false;
    recoveryAttemptRunning = false;
    updateRecoveryPanel();
  }

  /* ------------------------------------------------------------------ *
   * cloud confirmation, GitHub login route and local recovery
   * ------------------------------------------------------------------ */

  var LOGIN_URL = 'https://github.com/login';
  var LOGIN_FLAG_KEY = 'githubLoginConfirmed';
  var POLL_INTERVAL_MS = 10000;
  var POLL_MAX_MS = 9 * 60 * 1000;
  var POLL_HINT_AFTER_MS = 60 * 1000;
  var pollTimer = 0;
  var pollToken = 0;
  var pollStartedAt = 0;
  var pollHintShown = false;

  function isLoginConfirmed() {
    try { return window.localStorage.getItem(STORE_PREFIX + LOGIN_FLAG_KEY) === '1'; }
    catch (err) { return false; }
  }

  function rememberLoginConfirmed() {
    try { window.localStorage.setItem(STORE_PREFIX + LOGIN_FLAG_KEY, '1'); }
    catch (err) { /* private mode */ }
  }

  function loginUrlFor(issueUrl) {
    var full = LOGIN_URL + '?return_to=' + encodeURIComponent(issueUrl);
    if (full.length <= MAX_ISSUE_URL) return full;
    // GitHub accepts a same-host relative return_to; never build an oversized login URL.
    var relative = issueUrl.indexOf('https://github.com/') === 0
      ? issueUrl.slice('https://github.com'.length)
      : issueUrl;
    var rel = LOGIN_URL + '?return_to=' + encodeURIComponent(relative);
    if (rel.length <= MAX_ISSUE_URL) return rel;
    return LOGIN_URL;
  }

  function applyGithubTargets() {
    if (!state.issue) return;
    els.githubLink.href = isLoginConfirmed() ? state.issue.url : loginUrlFor(state.issue.url);
    els.githubDirectLink.href = state.issue.url;
    els.githubLoginLink.href = LOGIN_URL;
  }

  function setPopupNote(text, isWarn) {
    setTextIfChanged(els.popupNote, text);
    els.popupNote.classList.toggle('is-warn', Boolean(isWarn));
  }

  function indexConfirmsGraded(entry, graded) {
    return Boolean(entry && entry.answered === true && typeof entry.score === 'number' && entry.score === graded.score);
  }

  /* Raw index fetch: deliberately bypasses window.__COG_DATA__ (the embedded
     index is a build-time snapshot and can never show new cloud answers). */
  async function fetchLiveIndex() {
    var url = new URL('./data/index.json', document.baseURI).href + '?t=' + Date.now();
    var ctrl = new AbortController();
    var timedOut = false;
    var timer = window.setTimeout(function () { timedOut = true; ctrl.abort(); }, 12000);
    try {
      var res;
      try {
        res = await fetch(url, { cache: 'no-store', headers: { Accept: 'application/json' }, signal: ctrl.signal });
      } catch (err) {
        if (timedOut) throw makeKindError('timeout', '刷新云端状态超时');
        throw makeKindError('network', '刷新云端状态失败');
      }
      if (!res.ok) {
        var httpErr = makeKindError(res.status === 404 ? 'not-found' : 'http', '云端状态 HTTP ' + res.status);
        httpErr.status = res.status;
        throw httpErr;
      }
      try { return await res.json(); }
      catch (err) {
        if (timedOut) throw makeKindError('timeout', '刷新云端状态超时');
        throw makeKindError('bad-json', '云端状态不是合法 JSON');
      }
    } finally {
      window.clearTimeout(timer);
    }
  }

  function liveIndexErrorMessage(err) {
    if (err && err.kind === 'timeout') return '刷新云端状态超时了。请稍后再点「刷新云端状态」；这一步还没有收到云端确认。';
    if (err && err.kind === 'bad-json') return '云端状态返回的格式不对，请稍后再试；这一步还没有收到云端确认。';
    if (err && err.kind === 'http') return '读取云端状态失败（HTTP ' + err.status + '）。请稍后再试。';
    if (err && err.kind === 'not-found') return '没有找到云端状态目录（HTTP 404）。请稍后再试。';
    return '没有读到云端状态，可能是网络不稳定。请稍后再点「刷新云端状态」。';
  }

  function applyLiveIndex(index) {
    var wasConfirmed = state.cloudConfirmed;
    state.index = index;
    state.pendingLocal = false;
    state.freshGuard = false;
    renderSelect();
    renderArchives();
    updateDeliveryStatus();
    updateRecoveryPanel();
    updateProgressUI();
    return !wasConfirmed && state.cloudConfirmed;
  }

  function stopCloudPolling() {
    pollToken += 1;
    window.clearTimeout(pollTimer);
    pollTimer = 0;
    pollStartedAt = 0;
    pollHintShown = false;
  }

  function startCloudPolling() {
    stopCloudPolling();
    if (!state.graded || !state.article || state.cloudConfirmed) return;
    var token = pollToken;
    pollStartedAt = Date.now();
    scheduleCloudPoll(token);
  }

  function scheduleCloudPoll(token) {
    window.clearTimeout(pollTimer);
    pollTimer = window.setTimeout(function () { pollCloudStatus(token); }, POLL_INTERVAL_MS);
  }

  async function pollCloudStatus(token) {
    if (token !== pollToken || !state.graded || !state.article || state.cloudConfirmed) return;
    pollTimer = 0;
    if (Date.now() - pollStartedAt > POLL_MAX_MS) {
      setPopupNote('自动确认已超过约 9 分钟，仍没有查到入档。可以稍后再点「刷新云端状态」；已送达收件箱的作答不会丢失。', true);
      return;
    }
    var raw;
    try { raw = await fetchLiveIndex(); }
    catch (err) {
      if (token !== pollToken || !state.graded) return;
      scheduleCloudPoll(token);
      return;
    }
    if (token !== pollToken || !state.graded || !state.article) return;
    var index;
    try { index = normalizeIndex(raw); }
    catch (err) {
      if (token === pollToken) scheduleCloudPoll(token);
      return;
    }
    var newlyConfirmed = applyLiveIndex(index);
    if (newlyConfirmed) {
      setPopupNote('已计入学习档案：' + state.graded.score + ' / ' + state.graded.total + '。', false);
      announce('已计入学习档案：' + state.graded.score + ' / ' + state.graded.total + '。');
      return;
    }
    if (token !== pollToken) return;
    if (Date.now() - pollStartedAt >= POLL_HINT_AFTER_MS && !pollHintShown) {
      pollHintShown = true;
      setPopupNote('已送达收件箱，但还没查到入档——后端入档可能有延迟，可以稍后刷新。', true);
    }
    scheduleCloudPoll(token);
  }

  /* ------------------------------------------------------------------ *
   * recovery: local graded.* whose cloud index entry is not answered yet
   * ------------------------------------------------------------------ */

  function listPendingRecoveryDates() {
    var boot = window.__COG_DATA__;
    var embeddedArticles = (boot && boot.articles && typeof boot.articles === 'object') ? boot.articles : null;
    var storageKeys = [];
    try {
      for (var i = 0; i < window.localStorage.length; i++) {
        var key = window.localStorage.key(i);
        if (key && key.indexOf(STORE_PREFIX + 'graded.') === 0) storageKeys.push(key);
      }
    } catch (err) { return []; }
    var dates = [];
    storageKeys.forEach(function (storageKey) {
      var date = storageKey.slice((STORE_PREFIX + 'graded.').length);
      if (!isValidDateString(date)) return;
      var entry = getIssueEntry(date);
      if (entry && entry.answered === true) return;
      if (embeddedArticles) {
        if (!hasOwn(embeddedArticles, date)) return;
      } else if (!entry) {
        return;
      }
      var g = storageGet(gradedKey(date));
      if (!g || typeof g !== 'object' || g.date !== date) return;
      if (!g.answers || typeof g.answers !== 'object') return;
      if (!g.keyAnswers || typeof g.keyAnswers !== 'object') return;
      if (typeof g.score !== 'number' || typeof g.reflection !== 'string') return;
      dates.push(date);
    });
    dates.sort();
    return dates;
  }

  function updateRecoveryPanel() {
    if (!els.recoveryPanel) return;
    var pending = listPendingLocalGraded();
    if (!pending.length) {
      els.recoveryPanel.hidden = true;
      els.recoveryList.textContent = '';
      els.recoveryList.dataset.sig = '';
      setTextIfChanged(els.recoveryText, '');
      if (els.recoveryRetryBtn) els.recoveryRetryBtn.hidden = true;
      return;
    }
    var dates = pending.map(function (item) { return item.date; });
    var shortDates = dates.map(function (d) { return d.slice(5); });
    var sentCount = pending.filter(function (item) { return hasInboxSent(item.graded); }).length;
    var unsentCount = pending.length - sentCount;
    var summary = '';
    if (recoveryAttempt && !recoveryAttempt.running && recoveryAttempt.attempted.length) {
      var stillPending = recoveryAttempt.attempted.filter(function (d) { return dates.indexOf(d) !== -1; });
      if (stillPending.length) {
        summary = '已自动送达 ' + recoveryAttempt.attempted.length + ' 份之前未收到的作答到云端收件箱（' + recoveryAttempt.attempted.map(function (d) { return d.slice(5); }).join('、') + '）；已成功 ' + recoveryAttempt.success.length + '，失败 ' + recoveryAttempt.failed.length + '。';
        if (recoveryAttempt.failed.length) summary += '失败的可以点对应日期查看，或点「重试未送达的作答」。';
        if (sentCount > 0) summary += ' 已送达收件箱的作答正在等待后端入档。';
      }
    }
    if (!summary) {
      if (unsentCount > 0) summary = '还有 ' + pending.length + ' 份已判分、但云端尚未计入的作答（' + shortDates.join('、') + '）。未送达的会自动送达云端收件箱；也可以点对应日期查看或重试。';
      else summary = '有 ' + pending.length + ' 份已送达云端收件箱、但还没计入学习档案的作答（' + shortDates.join('、') + '）。已送达的不会重复发送；入档确认后这里会自动消失。';
    }
    setTextIfChanged(els.recoveryText, summary);
    var sig = dates.join(',');
    if (els.recoveryList.dataset.sig !== sig) {
      els.recoveryList.textContent = '';
      dates.forEach(function (d) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn btn-secondary btn-small recovery-btn';
        b.dataset.date = d;
        b.textContent = '补交 ' + d.slice(5) + ' →';
        b.setAttribute('aria-label', '补交 ' + d + ' 的作答，重新打开这一期');
        els.recoveryList.appendChild(b);
      });
      els.recoveryList.dataset.sig = sig;
    }
    if (els.recoveryRetryBtn) {
      els.recoveryRetryBtn.hidden = unsentCount === 0;
      els.recoveryRetryBtn.disabled = recoveryAttemptRunning;
      setTextIfChanged(els.recoveryRetryBtn, recoveryAttemptRunning ? '正在送达云端…' : '重试未送达的作答');
    }
    els.recoveryPanel.hidden = false;
  }

  /* ------------------------------------------------------------------ *
   * view switching
   * ------------------------------------------------------------------ */

  function showLoading() {
    els.loadingView.hidden = false;
    els.stateView.hidden = true;
    els.issueView.hidden = true;
    els.readProgressBar.style.setProperty('--read', '0');
  }

  function showIssueView() {
    els.loadingView.hidden = true;
    els.stateView.hidden = true;
    els.issueView.hidden = false;
  }

  function showState(eyebrow, title, message) {
    els.loadingView.hidden = true;
    els.issueView.hidden = true;
    els.stateView.hidden = false;
    setTextIfChanged(els.stateEyebrow, eyebrow);
    setTextIfChanged(els.stateTitle, title);
    setTextIfChanged(els.stateMessage, message);
    document.title = title + '｜认知拓展';
  }

  function fileHint() {
    return window.location.protocol === 'file:'
      ? ' 你似乎是在直接打开本地文件；请用线上网址访问，或在本地启动一个 HTTP 服务后再打开。'
      : '';
  }

  function showBootError(err) {
    state.view = 'error';
    state.index = null;
    state.article = null;
    state.date = null;
    state.graded = null;
    state.keys = null;
    state.issue = null;
    els.issueSelect.disabled = true;
    els.issueSelect.textContent = '';
    var placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = '暂时无法加载篇目';
    els.issueSelect.appendChild(placeholder);
    els.archiveList.textContent = '';
    els.archiveListMobile.textContent = '';
    els.archiveDrawerCount.textContent = '';
    els.stateLatest.hidden = true;

    var message;
    if (window.location.protocol === 'file:') {
      message = '页面读不到本地数据文件。' + fileHint() + '你的草稿仍留在本机。';
    } else if (err && err.kind === 'index-empty') {
      message = '往期目录里还没有可以阅读的文章。可能第一篇还没发布，晚一点再来看看。';
    } else if (err && err.kind === 'index-format' || err && err.kind === 'bad-json') {
      message = '往期目录的格式不对，可能是站点正在更新。请稍后再试。你的草稿仍留在本机。';
    } else if (err && err.kind === 'timeout') {
      message = '读取往期目录超时了。检查一下网络，再重试一次；你的草稿仍留在本机。';
    } else if (err && (err.kind === 'http' || err.kind === 'not-found')) {
      message = '读取往期目录失败（HTTP ' + (err.status || 404) + '）。可能是站点正在更新，请稍后再试；你的草稿仍留在本机。';
    } else {
      message = '没有读到往期目录。可能是网络不稳定，或站点正在更新。你的草稿仍留在本机，稍后可以重试。';
    }
    showState('暂时联络不上目录', '这一页暂时翻不开', message);
    window.scrollTo(0, 0);
  }

  function showArticleError(err, date) {
    state.view = 'error';
    state.article = null;
    state.graded = null;
    state.keys = null;
    state.issue = null;
    var eyebrow;
    var title;
    var message;
    if (err && err.kind === 'not-found') {
      eyebrow = '这一期还没有出现';
      title = '没找到这一期的文章';
      message = '没有找到 ' + date + ' 的文章。可能这一篇还没发布，或者链接里的日期有误。' + fileHint();
    } else if (err && err.kind === 'article-format' || err && err.kind === 'bad-json') {
      eyebrow = '数据对不上';
      title = '这一期的内容暂时读不出来';
      message = date + ' 的文章格式和页面不一致，可能是站点正在更新。请稍后重试。你的草稿仍留在本机。';
    } else if (err && err.kind === 'timeout') {
      eyebrow = '文章没有送达';
      title = '这一期暂时没有打开';
      message = '读取 ' + date + ' 的文章超时了。检查一下网络后再试；你的草稿仍留在本机。';
    } else {
      eyebrow = '文章没有送达';
      title = '这一期暂时没有打开';
      message = '读取 ' + date + ' 的文章时出了点问题。可能是网络不稳定，请稍后再试；你的草稿仍留在本机。' + fileHint();
    }
    showState(eyebrow, title, message);
    els.stateLatest.hidden = !(state.index && state.index.latest && state.index.latest !== date);
    window.scrollTo(0, 0);
  }

  /* ------------------------------------------------------------------ *
   * header select + archive lists
   * ------------------------------------------------------------------ */

  function syncSelectValue() {
    if (!els.issueSelect || !state.date) return;
    var opts = Array.prototype.slice.call(els.issueSelect.options);
    if (opts.some(function (o) { return o.value === state.date; })) els.issueSelect.value = state.date;
  }

  function renderSelect() {
    var sel = els.issueSelect;
    sel.textContent = '';
    var issues = state.index ? state.index.issues : [];
    var hasCurrent = false;
    issues.forEach(function (it) {
      var opt = document.createElement('option');
      opt.value = it.date;
      opt.textContent = issueLabel(it.issue) + ' · ' + it.date;
      sel.appendChild(opt);
      if (it.date === state.date) hasCurrent = true;
    });
    if (state.date && state.article && !hasCurrent) {
      var extra = document.createElement('option');
      extra.value = state.date;
      extra.textContent = issueLabel(state.article.issue) + ' · ' + state.date;
      sel.insertBefore(extra, sel.firstChild);
    }
    if (!sel.options.length) {
      var none = document.createElement('option');
      none.value = '';
      none.textContent = '暂无往期';
      sel.appendChild(none);
    }
    sel.disabled = !sel.options.length || (sel.options.length === 1 && !sel.options[0].value);
    if (state.date) sel.value = state.date;
  }

  function buildArchiveItem(entry) {
    var li = document.createElement('li');
    var a = document.createElement('a');
    a.className = 'archive-link';
    a.href = '?d=' + encodeURIComponent(entry.date);
    a.dataset.date = entry.date;
    if (entry.date === state.date) a.setAttribute('aria-current', 'page');

    var no = document.createElement('span');
    no.className = 'archive-no';
    no.setAttribute('aria-hidden', 'true');
    no.textContent = Number.isInteger(entry.issue) ? pad2(entry.issue) : '·';

    var main = document.createElement('span');
    main.className = 'archive-main';

    var title = document.createElement('span');
    title.className = 'archive-title';
    title.textContent = entry.title || '（无标题）';

    var meta = document.createElement('span');
    meta.className = 'archive-meta';

    var dateSpan = document.createElement('span');
    dateSpan.textContent = entry.date;
    meta.appendChild(dateSpan);

    var badge = document.createElement('span');
    badge.className = 'archive-badge' + (entry.answered ? '' : ' is-new');
    if (entry.answered) {
      badge.textContent = (typeof entry.score === 'number') ? ('已完成 ' + entry.score + ' / 3') : '已作答';
    } else {
      badge.textContent = '未作答';
    }
    meta.appendChild(badge);

    main.appendChild(title);
    main.appendChild(meta);
    a.appendChild(no);
    a.appendChild(main);
    li.appendChild(a);
    return li;
  }

  function renderArchives() {
    [els.archiveList, els.archiveListMobile].forEach(function (list) {
      list.textContent = '';
      if (!state.index) return;
      state.index.issues.forEach(function (entry) {
        list.appendChild(buildArchiveItem(entry));
      });
    });
    if (els.archiveDrawerCount) els.archiveDrawerCount.textContent = (state.index ? state.index.issues.length : 0) + ' 篇';
  }

  function onArchiveClick(event) {
    var a = event.target && event.target.closest ? event.target.closest('a.archive-link') : null;
    if (!a) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    var date = a.dataset.date;
    if (!date) return;
    if (els.archiveDrawer && els.archiveDrawer.open) els.archiveDrawer.open = false;
    if (date === state.date && state.article) {
      window.scrollTo({ top: 0, behavior: 'auto' });
      els.articleTitle.focus({ preventScroll: true });
      return;
    }
    loadDate(date, { urlMode: 'push', focus: true });
  }

  /* ------------------------------------------------------------------ *
   * article rendering
   * ------------------------------------------------------------------ */

  function makeSkipLink(text) {
    var span = document.createElement('span');
    span.className = 'sr-only';
    span.textContent = text;
    return span;
  }

  function safeHttpUrl(value) {
    try {
      var u = new URL(value, document.baseURI);
      return (u.protocol === 'http:' || u.protocol === 'https:') ? u.href : null;
    } catch (err) { return null; }
  }

  function hardenArticleBody(root) {
    root.querySelectorAll('script,style,iframe,object,embed,form,input,button,textarea,select,link,meta,base,noscript,template').forEach(function (n) { n.remove(); });
    root.querySelectorAll('*').forEach(function (el) {
      var tag = el.tagName.toLowerCase();
      var attrs = Array.prototype.slice.call(el.attributes);
      attrs.forEach(function (attr) {
        var name = attr.name.toLowerCase();
        var value = (attr.value || '').trim();
        if (name.indexOf('on') === 0 || name === 'srcdoc' || name === 'style') {
          el.removeAttribute(attr.name);
          return;
        }
        if (name === 'href' || name === 'src' || name === 'xlink:href' || name === 'action' || name === 'formaction') {
          var compact = value.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
          if (/^(javascript|vbscript|data:text\/html)/.test(compact)) {
            el.removeAttribute(attr.name);
            return;
          }
          if (name === 'src' && /^data:/.test(compact) && !/^data:image\/(png|jpe?g|gif|webp|avif);/.test(compact)) {
            el.removeAttribute(attr.name);
          }
        }
      });
      if (tag === 'a') {
        var href = el.getAttribute('href');
        if (href) {
          try {
            var parsed = new URL(href, document.baseURI);
            if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
              el.setAttribute('target', '_blank');
              el.setAttribute('rel', 'noopener noreferrer');
              el.appendChild(makeSkipLink('（在新标签页打开）'));
            } else if (!(parsed.protocol === 'mailto:' || parsed.protocol === 'tel:' || parsed.hash)) {
              el.removeAttribute('href');
            }
          } catch (err) { el.removeAttribute('href'); }
        }
      } else if (tag === 'img') {
        el.setAttribute('loading', 'lazy');
        el.setAttribute('decoding', 'async');
        el.setAttribute('referrerpolicy', 'no-referrer');
      }
    });
  }

  function renderArticleDom(article) {
    setTextIfChanged(els.heroIssue, issueLabel(article.issue));
    els.heroDate.textContent = article.date;
    els.heroDate.setAttribute('datetime', article.date);
    setTextIfChanged(els.articleTitle, article.title);
    els.articleSubtitle.textContent = article.subtitle || '';
    els.articleSubtitle.hidden = !article.subtitle;
    els.heroLevel.textContent = article.level || '';
    els.heroLevel.hidden = !article.level;
    els.heroMinutes.textContent = (article.estimatedMinutes !== null) ? ('约 ' + article.estimatedMinutes + ' 分钟') : '';
    els.heroMinutes.hidden = article.estimatedMinutes === null;
    els.heroQuizMeta.textContent = article.quiz.length + ' 道检测题 · 1 题简答';
    if (els.heroJump) els.heroJump.hidden = article.quiz.length === 0;

    els.articleBody.innerHTML = article.bodyHtml; // trusted backend-rendered HTML (contract)
    hardenArticleBody(els.articleBody);

    els.footerNoteWrap.hidden = !article.footerNote.trim();
    els.footerNote.textContent = article.footerNote;

    els.sourcesWrap.open = false;
    els.sourcesList.textContent = '';
    if (article.sources.length) {
      els.sourcesWrap.hidden = false;
      els.sourcesCount.textContent = article.sources.length + ' 条';
      article.sources.forEach(function (src) {
        var li = document.createElement('li');
        li.className = 'source-item';

        var id = document.createElement('span');
        id.className = 'source-id';
        id.textContent = src.id;
        id.setAttribute('aria-hidden', 'true');

        var body = document.createElement('div');
        body.className = 'source-body';

        var label = document.createElement('p');
        label.className = 'source-label';
        var href = src.url ? safeHttpUrl(src.url) : null;
        if (href) {
          var a = document.createElement('a');
          a.href = href;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.textContent = src.label;
          a.appendChild(makeSkipLink('（在新标签页打开）'));
          label.appendChild(a);
        } else {
          label.textContent = src.label;
        }
        body.appendChild(label);

        if (src.note) {
          var note = document.createElement('p');
          note.className = 'source-note';
          note.textContent = src.note;
          body.appendChild(note);
        }

        li.appendChild(id);
        li.appendChild(body);
        els.sourcesList.appendChild(li);
      });
    } else {
      els.sourcesWrap.hidden = true;
    }
  }

  function qCard(qid) {
    var cards = els.quizList.querySelectorAll('.q-card');
    for (var i = 0; i < cards.length; i++) if (cards[i].dataset.qid === qid) return cards[i];
    return null;
  }

  function renderQuiz(article) {
    els.quizList.textContent = '';
    article.quiz.forEach(function (q, qi) {
      var card = document.createElement('fieldset');
      card.className = 'q-card';
      card.dataset.qid = q.id;
      card.setAttribute('aria-labelledby', 'q-prompt-' + q.id);

      var legend = document.createElement('legend');
      legend.className = 'sr-only';
      legend.textContent = '第 ' + (qi + 1) + ' 题';
      card.appendChild(legend);

      var head = document.createElement('div');
      head.className = 'q-head';
      var index = document.createElement('span');
      index.className = 'q-index';
      index.setAttribute('aria-hidden', 'true');
      index.textContent = 'Q' + (qi + 1);
      var prompt = document.createElement('span');
      prompt.className = 'q-prompt';
      prompt.id = 'q-prompt-' + q.id;
      prompt.textContent = q.prompt;
      head.appendChild(index);
      head.appendChild(prompt);
      card.appendChild(head);

      var options = document.createElement('div');
      options.className = 'options';
      q.options.forEach(function (opt) {
        var label = document.createElement('label');
        label.className = 'option';

        var input = document.createElement('input');
        input.type = 'radio';
        input.name = q.id;
        input.value = opt.key;
        input.id = 'answer-' + q.id + '-' + opt.key;
        input.className = 'option-input';

        var keySpan = document.createElement('span');
        keySpan.className = 'option-key';
        keySpan.textContent = opt.key;

        var textSpan = document.createElement('span');
        textSpan.className = 'option-text';
        textSpan.textContent = opt.text;

        var tag = document.createElement('span');
        tag.className = 'option-tag';
        tag.setAttribute('aria-hidden', 'true');

        label.htmlFor = input.id;
        label.appendChild(input);
        label.appendChild(keySpan);
        label.appendChild(textSpan);
        label.appendChild(tag);
        options.appendChild(label);
      });
      card.appendChild(options);
      els.quizList.appendChild(card);
    });
  }

  function restoreDraftToInputs() {
    if (!state.article) return;
    state.article.quiz.forEach(function (q) {
      var picked = state.draft.answers[q.id];
      var card = qCard(q.id);
      if (!card) return;
      card.querySelectorAll('input[type="radio"]').forEach(function (input) {
        input.checked = (picked !== undefined && input.value === picked);
      });
    });
    els.reflection.value = state.draft.reflection;
  }

  /* ------------------------------------------------------------------ *
   * control modes, feedback, result
   * ------------------------------------------------------------------ */

  function setControlMode(mode) {
    var locked = mode !== 'editing';
    els.quizList.querySelectorAll('input[type="radio"]').forEach(function (input) { input.disabled = locked; });
    els.quizList.querySelectorAll('.q-card').forEach(function (card) { card.classList.toggle('is-locked', locked); });
    if (mode === 'graded') {
      els.reflection.readOnly = true;
      els.reflection.disabled = false;
    } else if (mode === 'imported') {
      els.reflection.readOnly = false;
      els.reflection.disabled = true;
    } else {
      els.reflection.readOnly = false;
      els.reflection.disabled = false;
    }
  }

  function clearMissingMarks() {
    els.quizList.querySelectorAll('.q-card').forEach(function (card) {
      card.classList.remove('is-missing');
      card.removeAttribute('aria-invalid');
    });
  }

  function clearFeedback() {
    els.quizList.querySelectorAll('.q-card').forEach(function (card) {
      card.querySelectorAll('.q-feedback').forEach(function (n) { n.remove(); });
      card.querySelectorAll('.option').forEach(function (label) {
        label.classList.remove('is-correct', 'is-wrong');
        var tag = label.querySelector('.option-tag');
        if (tag) tag.textContent = '';
      });
      card.classList.remove('is-correct', 'is-wrong');
      card.removeAttribute('aria-invalid');
      card.classList.remove('is-missing');
    });
  }

  function renderFeedback(mode, correctAnswers, explanations) {
    if (!state.article) return;
    state.article.quiz.forEach(function (q) {
      var card = qCard(q.id);
      if (!card) return;
      var correct = correctAnswers[q.id];
      var chosen = mode === 'graded' ? state.graded.answers[q.id] : null;
      var isRight = mode === 'graded' && chosen === correct;

      var fb = document.createElement('div');
      fb.className = 'q-feedback';

      var row = document.createElement('p');
      row.className = 'q-verdict-row';

      var verdict = document.createElement('span');
      verdict.className = 'verdict ' + (mode === 'graded' ? (isRight ? 'is-right' : 'is-wrong') : 'is-archive');
      verdict.textContent = mode === 'graded' ? (isRight ? '✓ 答对' : '✗ 答错') : '学习档案记录';

      var choice = document.createElement('span');
      choice.className = 'verdict-choice';
      choice.textContent = mode === 'graded'
        ? ('你的选择：' + chosen + ' · 正确答案：' + correct)
        : ('正确答案：' + correct);

      row.appendChild(verdict);
      row.appendChild(choice);

      var ex = document.createElement('p');
      ex.className = 'q-explain';
      var exLabel = document.createElement('span');
      exLabel.className = 'q-explain-label';
      exLabel.textContent = '讲解';
      var exText = document.createElement('span');
      exText.className = 'q-explain-text';
      exText.textContent = explanations[q.id] || '这道题暂时没有附加讲解。';
      ex.appendChild(exLabel);
      ex.appendChild(exText);

      fb.appendChild(row);
      fb.appendChild(ex);
      card.appendChild(fb);

      card.querySelectorAll('.option').forEach(function (label) {
        label.classList.remove('is-correct', 'is-wrong');
        var tag = label.querySelector('.option-tag');
        var input = label.querySelector('input[type="radio"]');
        var value = input ? input.value : '';
        if (tag) tag.textContent = '';
        if (value === correct) {
          label.classList.add('is-correct');
          if (tag) tag.textContent = '正确答案';
        } else if (mode === 'graded' && value === chosen) {
          label.classList.add('is-wrong');
          if (tag) tag.textContent = '你的选择';
        }
      });
    });
  }

  function headlineFor(score, total) {
    if (total > 0 && score === total) return '三题全对。读进去的，已经能自己取出来了。';
    if (score <= 0) return '这次没选对。别急，看完讲解，再合上页面重来一遍。';
    if (score === 1) return '答对了 1 题。错的那两处，正好标出了下一次的起点。';
    return '答对了 ' + score + ' 题。差的这一步，看完讲解再走一遍就接上了。';
  }

  function summaryFor(score, total) {
    if (total > 0 && score === total) return '每题 1 分。讲解可以帮你核对“为什么对”，下一次换个问法也试一试。';
    return '每题 1 分。先看错题，也看看答对的那几题是不是真的选得明白。';
  }

  function resetResultTransient() {
    setTextIfChanged(els.popupNote, '');
    els.popupNote.classList.remove('is-warn');
    setTextIfChanged(els.copyStatus, '');
    els.lengthNote.hidden = true;
    els.lengthNote.textContent = '';
    els.copyBtn.disabled = false;
    els.copyBtn.textContent = '复制我的作答';
    els.lengthNote.dataset.omitted = '';
  }

  function displayGraded(options) {
    if (!state.article || !state.graded) return;
    state.issue = null;
    state.cloudConfirmed = false;
    setControlMode('graded');
    clearFeedback();
    renderFeedback('graded', state.graded.keyAnswers, state.graded.explanations);

    els.importBanner.hidden = true;
    els.importError.hidden = true;
    els.submitCard.hidden = false;
    els.refreshCloudBtn.disabled = false;
    setTextIfChanged(els.refreshCloudBtn, '刷新云端状态');
    resetResultTransient();

    var score = state.graded.score;
    var total = state.graded.total;
    var ratio = total > 0 ? Math.max(0, Math.min(1, score / total)) : 0;
    els.scoreRing.style.setProperty('--ratio', ratio.toFixed(3));
    els.scoreRing.setAttribute('aria-label', '本次得分：' + score + ' / ' + total + ' 题');
    setTextIfChanged(els.scoreValue, String(score));
    setTextIfChanged(els.scoreTotal, '/ ' + total);
    setTextIfChanged(els.resultHeading, headlineFor(score, total));
    setTextIfChanged(els.resultSummary, summaryFor(score, total));
    els.lengthNote.hidden = true;
    els.lengthNote.textContent = '';

    els.reflectionSnapshot.textContent = state.graded.reflection || '这次没有写简答。之后想到了，也可以再补一次。';
    els.reflectionSnapshot.classList.toggle('is-empty', !state.graded.reflection);

    els.result.hidden = false;
    updateProgressUI();
    updateDeliveryStatus();
    updateRecoveryPanel();
    if (state.deliveryStatus === 'delivered' && !pollTimer) startCloudPolling();
    requestProgressUpdate();
  }

  /* Even after trimming the human-readable summary, an issue URL can still be
     over budget (for example with pathological input, an unexpected browser
     quirk, or a future smaller budget). Never open or expose such a URL: fall
     back to editing, keep the answers + reflection draft, and explain why. */
  function abandonGradedForOversizeIssue(issue) {
    if (!state.article) return;
    storageRemove(gradedKey(state.article.date));
    state.graded = null;
    state.keys = null;
    state.issue = null;
    state.cloudConfirmed = false;
    stopCloudPolling();
    state.view = 'editing';
    state.pendingLocal = false;
    state.submitting = false;
    state.warnMissing = [];
    setControlMode('editing');
    clearFeedback();
    clearMissingMarks();
    els.importBanner.hidden = true;
    els.importError.hidden = true;
    els.submitCard.hidden = false;
    els.result.hidden = true;
    disarmClearConfirm();
    resetResultTransient();
    persistDraft();
    showSubmitError('url', '这次简答让 GitHub 提交链接超过了长度预算（' + issue.url.length + ' > ' + MAX_ISSUE_URL + ' 字符），所以没有生成可用的提交链接，也没有打开新页面。你的选择与草稿都还在——请把简答写短一点，或少用特殊字符，再提交一次。');
    autoGrowTextarea();
    updateProgressUI();
    updateRecoveryPanel();
    requestProgressUpdate();
    if (els.submitError && els.submitError.scrollIntoView) {
      els.submitError.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
    }
    try { els.reflection.focus({ preventScroll: true }); } catch (err) { els.reflection.focus(); }
    announce('提交链接超过长度预算，未打开 GitHub 页面。你的草稿已保留，请精简简答后再提交。');
  }

  function displayImported() {
    state.reviewLoading = false;
    state.importErrorShown = false;
    state.importedRevealed = false;
    setControlMode('imported');
    clearFeedback();
    clearSubmitError();
    els.importError.hidden = true;
    els.importError.textContent = '';
    els.submitCard.hidden = true;
    els.result.hidden = true;
    els.importBanner.hidden = false;
    updateImportBanner();
    updateProgressUI();
    requestProgressUpdate();
  }

  function displayEditing() {
    state.warnMissing = [];
    state.submitErrorKind = null;
    setControlMode('editing');
    clearFeedback();
    clearSubmitError();
    clearMissingMarks();
    els.submitCard.hidden = false;
    els.result.hidden = true;
    els.importBanner.hidden = true;
    els.importError.hidden = true;
    els.copyBtn.disabled = false;
    resetResultTransient();
    updateProgressUI();
    autoGrowTextarea();
    requestProgressUpdate();
  }

  function updateImportBanner() {
    if (!state.article) return;
    var entry = getIssueEntry(state.article.date);
    var total = state.article.quiz.length;
    var scoreText = (entry && entry.answered)
      ? (typeof entry.score === 'number' ? ('已作答 ' + entry.score + ' / ' + total) : '已作答')
      : '已作答';
    var text = state.importedRevealed
      ? ('学习档案里记着你的作答记录：' + scoreText + '。讲解已经展开；想自己再走一遍，就点「重新作答」。')
      : ('这份学习档案里已有作答记录：' + scoreText + '，原始选择与简答不在这里公开。可以先查看讲解，或重新作答。');
    setTextIfChanged(els.importBannerText, text);
    els.importReviewBtn.hidden = state.importedRevealed;
    els.importRedoBtn.hidden = false;
    els.importReviewBtn.disabled = state.reviewLoading;
    setTextIfChanged(els.importReviewBtn, state.reviewLoading ? '正在加载讲解…' : (state.importErrorShown ? '重试加载讲解' : '查看讲解'));
  }

  function updateCloudStatus() {
    updateDeliveryStatus();
  }

  function updateDeliveryStatus() {
    if (!state.graded || !state.article) return;
    var graded = state.graded;
    var total = graded.total;
    var score = graded.score;
    var entry = getIssueEntry(graded.date);
    ensureGradedIdentity(graded);
    var archived = !state.freshGuard && indexConfirmsGraded(entry, graded);
    var previouslyArchived = state.cloudConfirmed;
    state.cloudConfirmed = archived;
    var sent = storageGet('inboxSent.' + graded.date);
    var delivered = Boolean(sent && sent.clientId && sent.clientId === graded.clientId);
    var sending = Boolean(deliveryInFlight[graded.date]);
    var errText = deliveryErrors[graded.date] || '';
    var status = archived ? 'archived' : (delivered ? 'delivered' : (sending ? 'sending' : (errText ? 'failed' : 'unsent')));
    state.deliveryStatus = status;

    var eyebrow = '本页已判分 · 尚未送达';
    var bannerTitle = '本页已判分 · 尚未送达云端';
    var bannerText = '这一步还没送达云端收件箱。点「重新送达云端」重试；也可以「复制我的作答」发回对话。';
    var statusText = '本地已判分 ' + score + ' / ' + total + ' · 尚未送达云端收件箱。';
    var icon = '!';
    if (status === 'sending') {
      eyebrow = '本页已判分 · 正在送达';
      bannerTitle = '本页已判分 · 正在送达云端…';
      bannerText = '正在把这次作答送到云端收件箱；不需要刷新页面。';
      statusText = '正在送达云端…';
      icon = '…';
    } else if (status === 'delivered') {
      eyebrow = '已送达云端收件箱 · 等待入档';
      bannerTitle = '✓ 云端收件箱已收到这次作答 · 回执 ' + graded.clientId;
      bannerText = '已送达云端收件箱，正在等待后端计入学习档案。已送达的作答不会重复发送。';
      statusText = '✓ 云端收件箱已收到这次作答 · 回执 ' + graded.clientId;
      icon = '✓';
    } else if (status === 'archived') {
      eyebrow = '已计入学习档案';
      bannerTitle = '✓ 已计入学习档案';
      bannerText = '云端已确认并计入学习档案（' + score + ' / ' + total + '）。想修改可以「重新作答」。';
      statusText = '✓ 已计入学习档案：' + score + ' / ' + total + '。';
      icon = '✓';
    } else if (status === 'failed' && errText) {
      bannerText = errText + ' 本次只在本页判分；点「重新送达云端」重试，或复制我的作答发回对话。';
      statusText = errText;
    }
    setTextIfChanged(els.resultEyebrow, eyebrow);
    setTextIfChanged(els.deliveryTitle, bannerTitle);
    setTextIfChanged(els.deliveryText, bannerText);
    setTextIfChanged(els.deliveryIcon, icon);
    setTextIfChanged(els.cloudStatus, statusText);
    els.deliveryBanner.classList.toggle('is-confirmed', archived);
    els.deliveryBanner.classList.toggle('is-delivered', status === 'delivered');
    els.deliveryBanner.classList.toggle('is-sending', status === 'sending');

    var pendingTitle;
    var pendingText;
    var pendingIcon = '!';
    if (status === 'sending') {
      pendingTitle = '正在送达云端收件箱…';
      pendingText = '请稍候，不需要刷新页面。';
      pendingIcon = '…';
    } else if (status === 'delivered') {
      pendingTitle = '已送达云端收件箱，正在等待后端入档。';
      pendingText = '已成功送达，不会重复发送、也不需要登录。入档确认后会显示「已计入学习档案」；也可以稍后点「刷新云端状态」。';
      pendingIcon = '✓';
    } else if (status === 'failed') {
      pendingTitle = '这一步还没送达云端收件箱。';
      pendingText = errText + ' 点「重新送达云端」重试；也可以「复制我的作答」发回对话让助手代记。';
    } else if (status === 'unsent') {
      pendingTitle = '这一步还没送达云端收件箱。';
      pendingText = '点「重新送达云端」重试；也可以「复制我的作答」发回对话让助手代记。';
    }
    els.saveNoticePending.hidden = archived;
    els.saveNoticeDone.hidden = !archived;
    if (!archived) {
      if (els.saveNoticePendingIcon) setTextIfChanged(els.saveNoticePendingIcon, pendingIcon);
      if (els.saveNoticePendingTitle) setTextIfChanged(els.saveNoticePendingTitle, pendingTitle);
      if (els.saveNoticePendingText) setTextIfChanged(els.saveNoticePendingText, pendingText);
    }
    els.retryDeliveryBtn.hidden = !(status === 'failed' || status === 'unsent' || status === 'sending');
    els.retryDeliveryBtn.disabled = status === 'sending';
    setTextIfChanged(els.retryDeliveryBtn, status === 'sending' ? '正在送达云端…' : '重新送达云端');
    els.redoBtn.disabled = sending;
    if (archived) {
      stopCloudPolling();
      if (!previouslyArchived) updateRecoveryPanel();
    }
  }

  /* ------------------------------------------------------------------ *
   * progress / counter / submit button state
   * ------------------------------------------------------------------ */

  function selectedCount() {
    if (!state.article) return 0;
    return state.article.quiz.filter(function (q) { return Boolean(state.draft.answers[q.id]); }).length;
  }

  function setStep(name, isDone, isCurrent) {
    var node = els.stepEls[name];
    if (!node) return;
    node.classList.toggle('is-done', Boolean(isDone));
    node.classList.toggle('is-current', Boolean(isCurrent));
  }

  function updateSubmitBusy() {
    if (!state.article) return;
    var busy = state.submitting;
    var editing = state.view === 'editing';
    els.submitBtn.disabled = busy || !editing;
    els.submitBtn.setAttribute('aria-busy', busy ? 'true' : 'false');
    els.answerForm.setAttribute('aria-busy', busy ? 'true' : 'false');
    var label = '提交并判分';
    if (busy) label = '正在判分…';
    else if (state.view === 'graded' && state.graded && deliveryInFlight[state.graded.date]) label = '正在送达云端…';
    else if (state.view === 'graded') label = '已判分';
    else if (state.submitErrorKind === 'keys') label = '再试一次';
    else if (state.submitErrorKind === 'url') label = '修改后再提交';
    setTextIfChanged(els.submitBtnLabel, label);
  }

  function updateProgressUI() {
    if (!state.article) return;
    var total = state.article.quiz.length;
    var selected = selectedCount();
    var chars = state.draft.reflection.length;
    var view = state.view;

    var statusText;
    var statusWarn = false;
    if (view === 'graded') {
      statusText = '已判分 · 答对 ' + state.graded.score + ' / ' + total;
    } else if (view === 'imported') {
      var entry = getIssueEntry(state.article.date);
      var scoreText = (entry && entry.answered)
        ? (typeof entry.score === 'number' ? ('已作答 ' + entry.score + ' / ' + total) : '已作答')
        : '已作答';
      statusText = '学习档案：' + scoreText + (state.importedRevealed ? ' · 讲解已展开' : ' · 可查看讲解');
    } else if (state.warnMissing.length) {
      statusText = '还有 ' + state.warnMissing.length + ' 题没选：第 ' + state.warnMissing.map(questionNumber).join('、') + ' 题';
      statusWarn = true;
    } else if (total > 0 && selected === total) {
      statusText = '三题已选好 · ' + selected + ' / ' + total;
    } else {
      statusText = '已选 ' + selected + ' / ' + total + ' 题';
    }
    setTextIfChanged(els.quizStatus, statusText);
    els.quizStatus.classList.toggle('is-warn', statusWarn);

    var progressText;
    if (view === 'graded') progressText = '已判分，结果就在下方';
    else if (view === 'imported') progressText = '已作答（学习档案记录）';
    else progressText = '已选 ' + selected + ' / ' + total + ' 题' + (chars ? ' · 简答 ' + chars + ' 字' : '');
    setTextIfChanged(els.submitProgress, progressText);

    setTextIfChanged(els.reflectionCount, chars + ' / ' + MAX_REFLECTION);
    els.reflectionCount.classList.toggle('is-near', chars >= MAX_REFLECTION - 80);

    var clearDisabled = (view !== 'editing') || chars === 0;
    els.clearDraftBtn.disabled = clearDisabled;
    if (clearDisabled) disarmClearConfirm(false);

    var record = view !== 'editing';
    var doneQuiz = record ? true : (total > 0 && selected === total);
    var doneWrite = record ? true : chars > 0;
    var doneGrade = (view === 'graded') || (view === 'imported' && state.importedRevealed);

    var current = null;
    if (view === 'editing') {
      if (!doneQuiz) current = 'quiz';
      else if (!doneWrite) current = 'write';
      else current = 'grade';
    } else if (view === 'imported' && !state.importedRevealed) {
      current = 'grade';
    }

    setStep('quiz', doneQuiz, current === 'quiz');
    setStep('write', doneWrite, current === 'write');
    setStep('grade', doneGrade, current === 'grade');

    var quizMeta = (view === 'imported') ? '已作答' : (selected + ' / ' + total);
    setTextIfChanged(els.stepQuiz, quizMeta);
    var writeMeta;
    if (chars > 0) writeMeta = chars + ' 字';
    else if (view === 'graded') writeMeta = '略过';
    else if (view === 'imported') writeMeta = '已记录';
    else writeMeta = '未写';
    setTextIfChanged(els.stepWrite, writeMeta);

    var gradeMeta = '未提交';
    if (view === 'graded') gradeMeta = '答对 ' + state.graded.score + ' / ' + total;
    else if (view === 'imported') gradeMeta = state.importedRevealed ? '已看讲解' : '待查看';
    setTextIfChanged(els.stepGrade, gradeMeta);

    var tip;
    if (view === 'graded') {
      if (state.deliveryStatus === 'archived') tip = '已计入学习档案。想重来，可以点「重新作答」。';
      else if (state.deliveryStatus === 'delivered') tip = '已送达云端收件箱，等待后端入档。可以稍后点「刷新云端状态」。';
      else if (state.deliveryStatus === 'sending') tip = '正在把这次作答送达云端收件箱…';
      else tip = '本页已判分，但还没送达云端收件箱。点「重新送达云端」重试，或复制我的作答发回对话。';
    } else if (view === 'imported') {
      tip = state.importedRevealed
        ? '讲解已展开。想自己再走一遍，点「重新作答」。'
        : '这份学习档案已有作答记录；可以先看讲解，或重新作答。';
    } else if (state.warnMissing.length) {
      tip = '还有 ' + state.warnMissing.length + ' 道题没选，回头看看。';
    } else if (getIssueEntry(state.article.date) && getIssueEntry(state.article.date).answered) {
      tip = '正在重新作答；再次提交会新增一条 response，云端取最新。';
    } else if (selected === 0) {
      tip = '先读文章。读完，合上再答。';
    } else if (selected < total) {
      tip = '还有 ' + (total - selected) + ' 题没选。';
    } else if (chars === 0) {
      tip = '三题选好了。写两句你的理由，也可以直接提交。';
    } else {
      tip = '准备好了就提交。';
    }
    setTextIfChanged(els.railTip, tip);

    updateSubmitBusy();
  }

  function questionNumber(qid) {
    var index = QIDS.indexOf(qid);
    return index >= 0 ? String(index + 1) : qid;
  }

  /* ------------------------------------------------------------------ *
   * draft / validation interactions
   * ------------------------------------------------------------------ */

  var clearConfirmArmed = false;
  var clearConfirmTimer = 0;

  function disarmClearConfirm(restoreLabel) {
    clearConfirmArmed = false;
    window.clearTimeout(clearConfirmTimer);
    if (restoreLabel !== false) {
      els.clearDraftBtn.classList.remove('is-confirm');
      setTextIfChanged(els.clearDraftBtn, '清空草稿');
    }
  }

  function updateValidationMessage() {
    if (state.submitErrorKind !== 'validation') return;
    if (!state.warnMissing.length) {
      clearSubmitError();
      return;
    }
    showSubmitError('validation', '还有 ' + state.warnMissing.length + ' 题没选：第 ' + state.warnMissing.map(questionNumber).join('、') + ' 题。选好后再提交。');
  }

  function handleRadioChange(event) {
    var input = event.target;
    if (!input || input.type !== 'radio' || state.view !== 'editing' || !state.article) return;
    var card = input.closest('.q-card');
    if (!card) return;
    var qid = card.dataset.qid;
    state.draft.answers[qid] = input.value;
    card.classList.remove('is-missing');
    card.removeAttribute('aria-invalid');
    if (state.warnMissing.length) {
      state.warnMissing = state.warnMissing.filter(function (id) { return id !== qid; });
      updateValidationMessage();
    }
    persistDraft();
    updateProgressUI();
  }

  function handleOptionKeydown(event) {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    var input = event.target;
    if (!input || input.type !== 'radio' || input.disabled) return;
    var key = event.key && event.key.length === 1 ? event.key.toUpperCase() : '';
    if (KEY_LETTERS.indexOf(key) < 0) return;
    var card = input.closest('.q-card');
    if (!card) return;
    var candidates = card.querySelectorAll('input[type="radio"]');
    for (var i = 0; i < candidates.length; i++) {
      if (candidates[i].value === key && !candidates[i].disabled) {
        event.preventDefault();
        if (!candidates[i].checked) candidates[i].click();
        candidates[i].focus();
        return;
      }
    }
  }

  function handleReflectionInput() {
    if (state.view !== 'editing' || !state.article) return;
    var rawValue = els.reflection.value;
    var value = normalizeReflection(rawValue);
    if (rawValue !== value) els.reflection.value = value;
    state.draft.reflection = value;
    disarmClearConfirm();
    persistDraft();
    autoGrowTextarea();
    updateProgressUI();
  }

  function handleClearDraft() {
    if (state.view !== 'editing' || !state.article) return;
    if (!els.reflection.value) return;
    if (!clearConfirmArmed) {
      clearConfirmArmed = true;
      els.clearDraftBtn.classList.add('is-confirm');
      setTextIfChanged(els.clearDraftBtn, '再点一次确认清空');
      window.clearTimeout(clearConfirmTimer);
      clearConfirmTimer = window.setTimeout(function () { disarmClearConfirm(); }, 4000);
      return;
    }
    disarmClearConfirm();
    state.draft.reflection = '';
    els.reflection.value = '';
    persistDraft();
    autoGrowTextarea();
    updateProgressUI();
    announce('简答草稿已清空，已选答案仍然保留。');
    els.reflection.focus();
  }

  function autoGrowTextarea() {
    if (!els.issueView || els.issueView.hidden) return;
    var ta = els.reflection;
    var min = 158;
    var max = 620;
    ta.style.height = 'auto';
    var wanted = Math.max(min, Math.min(max, ta.scrollHeight + 2));
    ta.style.height = wanted + 'px';
    ta.style.overflowY = ta.scrollHeight > max + 2 ? 'auto' : 'hidden';
    if (ta.disabled || ta.readOnly) ta.style.overflowY = 'auto';
  }

  /* ------------------------------------------------------------------ *
   * submit / grading
   * ------------------------------------------------------------------ */

  function showSubmitError(kind, message) {
    state.submitErrorKind = kind;
    els.submitError.textContent = message;
    els.submitError.hidden = false;
    updateSubmitBusy();
  }

  function clearSubmitError() {
    state.submitErrorKind = null;
    els.submitError.textContent = '';
    els.submitError.hidden = true;
  }

  function applyGrade(key, options) {
    options = options || {};
    var article = state.article;
    var gradedAt = Date.now();
    var reflection = normalizeReflection(state.draft.reflection);
    if (reflection !== state.draft.reflection) {
      state.draft.reflection = reflection;
      if (els.reflection.value !== reflection) els.reflection.value = reflection;
    }
    var answers = {};
    var score = 0;
    article.quiz.forEach(function (q) {
      var picked = state.draft.answers[q.id];
      answers[q.id] = picked;
      if (picked === key.answers[q.id]) score += 1;
    });
    state.graded = {
      date: article.date,
      issue: article.issue,
      clientId: makeClientId(),
      submittedAt: new Date(gradedAt).toISOString(),
      answers: answers,
      reflection: reflection,
      keyAnswers: key.answers,
      explanations: key.explanations,
      score: score,
      total: article.quiz.length,
      gradedAt: gradedAt
    };
    state.keys = key;
    state.view = 'graded';
    state.warnMissing = [];
    state.submitting = false;
    state.reviewLoading = false;
    state.importedRevealed = false;
    state.freshGuard = true;
    state.cloudConfirmed = false;
    delete deliveryErrors[article.date];
    deliveryErrors = deliveryErrors || {};
    storageRemove('inboxSent.' + article.date);
    clearSubmitError();
    clearMissingMarks();
    storageSet(gradedKey(article.date), state.graded);
    persistDraft();
    displayGraded();
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!state.article || state.view !== 'editing' || state.submitting) return;

    var rawReflection = state.draft.reflection;
    var normalizedReflection = normalizeReflection(rawReflection);
    if (normalizedReflection !== rawReflection || els.reflection.value !== normalizedReflection) {
      state.draft.reflection = normalizedReflection;
      if (els.reflection.value !== normalizedReflection) els.reflection.value = normalizedReflection;
      persistDraft();
      autoGrowTextarea();
    }

    disarmClearConfirm();
    state.warnMissing = [];
    clearMissingMarks();
    clearSubmitError();

    var missing = state.article.quiz.filter(function (q) { return !state.draft.answers[q.id]; });
    if (missing.length) {
      state.warnMissing = missing.map(function (q) { return q.id; });
      missing.forEach(function (q) {
        var card = qCard(q.id);
        if (!card) return;
        card.classList.add('is-missing');
        card.setAttribute('aria-invalid', 'true');
      });
      showSubmitError('validation', '还有 ' + missing.length + ' 题没选：第 ' + missing.map(function (q) { return questionNumber(q.id); }).join('、') + ' 题。选好后再提交。');
      updateProgressUI();
      var firstCard = qCard(missing[0].id);
      if (firstCard) {
        firstCard.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
        var firstInput = firstCard.querySelector('input[type="radio"]');
        if (firstInput) firstInput.focus({ preventScroll: true });
      }
      return;
    }

    state.submitting = true;
    state.warnMissing = [];
    clearMissingMarks();
    updateProgressUI();

    var seq = state.loadSeq;
    var date = state.article.date;
    var rawKeys;
    try {
      rawKeys = await fetchJson(keysUrl(date), { timeoutMs: 15000 });
    } catch (err) {
      if (seq !== state.loadSeq) return;
      state.submitting = false;
      if (state.view === 'editing') {
        showSubmitError('keys', err.kind === 'not-found'
          ? '这一期的判分讲解还没有准备好（没有找到答案文件）。你的选择和草稿都还在，请稍后再试。'
          : '判分所需的答案暂时没有取到。你的选择和草稿都还在，请检查网络后再试一次。');
      }
      updateProgressUI();
      return;
    }
    if (seq !== state.loadSeq || !state.article || state.article.date !== date || state.view !== 'editing') return;
    state.submitting = false;

    var key;
    try {
      key = normalizeKeys(rawKeys, state.article);
    } catch (err) {
      showSubmitError('keys', '判分数据格式不对，暂时不能判分。你的选择和草稿都还在，请稍后重试。');
      updateProgressUI();
      return;
    }
    applyGrade(key);
    deliverGraded(state.graded);
    window.requestAnimationFrame(function () {
      if (state.view === 'graded' && state.graded) {
        els.result.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
        try { els.resultHeading.focus({ preventScroll: true }); } catch (err) { els.resultHeading.focus(); }
      }
    });
  }

  function openIssue() {
    if (!state.issue) return;
    var usingLogin = !isLoginConfirmed();
    var target = usingLogin ? loginUrlFor(state.issue.url) : state.issue.url;
    var win = null;
    try { win = window.open(target, '_blank'); } catch (err) { win = null; }
    if (win) {
      try { win.opener = null; } catch (err) { /* cross-origin: fine */ }
      if (usingLogin) {
        setPopupNote('已打开 GitHub 登录页；登录后会回到预填 issue 页面（若没有自动跳转，可点「我已登录，直接打开提交页」）。请登录有该私有库权限的账号，核对方点一次 Create issue；回到本页确认前，都还不算送达云端。', false);
      } else {
        setPopupNote('已打开 GitHub 预填 issue 页面。请核对后点一次 Create issue；回到本页并看到「云端已确认」前，都还不算送达云端。', false);
      }
    } else {
      setPopupNote('浏览器没有自动打开新标签页（可能被弹窗拦截）。请点上面的「去 GitHub 登录并提交」；这一步还没有送达云端，你的草稿与判分都还在。', true);
    }
  }

  /* ------------------------------------------------------------------ *
   * GitHub issue link (human summary + hidden marker)
   * ------------------------------------------------------------------ */

  function utf8ToBase64Url(text) {
    var bytes = new TextEncoder().encode(text);
    var binary = '';
    var chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, Array.prototype.slice.call(bytes.subarray(i, i + chunk)));
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  function longestBacktickRun(text) {
    var longest = 0;
    var current = 0;
    for (var i = 0; i < text.length; i++) {
      if (text.charAt(i) === '`') {
        current += 1;
        if (current > longest) longest = current;
      } else current = 0;
    }
    return longest;
  }

  function commentSafe(text) {
    return text.replace(/<!--/g, '<\u200b!--').replace(/-->/g, '--\u200b>');
  }

  function buildIssue(article, graded) {
    var title = '[认知拓展] ' + article.date + ' ' + issueLabel(article.issue) + ' · 答题与思考';
    var payload = {
      date: article.date,
      issue: article.issue,
      answers: {},
      reflection: graded.reflection
    };
    QIDS.forEach(function (id) { payload.answers[id] = graded.answers[id]; });
    var marker = '<!-- cognitive-answer:v1 ' + utf8ToBase64Url(JSON.stringify(payload)) + ' -->';
    var total = graded.total;
    var chars = Array.from(graded.reflection);

    function bodyFor(shown, omitted) {
      var lines = [];
      lines.push('## 认知拓展 · ' + issueLabel(article.issue));
      lines.push('');
      lines.push('- 日期：' + article.date);
      lines.push('- 期号：' + issueLabel(article.issue));
      lines.push('- 级别：' + (article.level || '未标注'));
      lines.push('- 本页判分：' + graded.score + ' / ' + total);
      lines.push('');
      lines.push('### 我的选择');
      lines.push('');
      article.quiz.forEach(function (q, i) {
        lines.push('- 第 ' + (i + 1) + ' 题（' + q.id + '）：' + graded.answers[q.id]);
      });
      lines.push('');
      lines.push('### 我的简答');
      lines.push('');
      if (!graded.reflection) {
        lines.push('（这次没有填写简答）');
      } else {
        var fence = '`'.repeat(Math.max(3, longestBacktickRun(shown) + 1));
        lines.push(fence + 'text');
        lines.push(shown);
        lines.push(fence);
      }
      if (omitted > 0) {
        lines.push('');
        lines.push('> 简答较长：为控制链接长度，上面的人读摘要只展示前 ' + (chars.length - omitted) + ' 个字符（共 ' + chars.length + ' 个）；完整简答原样保存在下方的隐藏标记中，云端读取不受影响。');
      }
      lines.push('');
      lines.push('---');
      lines.push('');
      lines.push('由认知拓展网页在本地判分后生成。请在 GitHub 点一次 Create issue 完成提交；下方标记供云端读取，请勿修改。');
      lines.push('');
      lines.push(marker);
      var joined = lines.join('\n');
      var splitAt = joined.lastIndexOf(marker);
      return commentSafe(joined.slice(0, splitAt)) + marker;
    }

    function urlFor(body) {
      return ISSUE_BASE + '?title=' + encodeURIComponent(title) + '&body=' + encodeURIComponent(body);
    }

    var fullBody = bodyFor(graded.reflection, 0);
    var fullUrl = urlFor(fullBody);
    var shownChars = chars.length;
    var omitted = 0;
    var body = fullBody;
    var url = fullUrl;

    if (fullUrl.length > MAX_ISSUE_URL) {
      var lo = 0;
      var hi = chars.length;
      var best = 0;
      var bestBody = '';
      while (lo <= hi) {
        var mid = Math.floor((lo + hi) / 2);
        var prefix = chars.slice(0, mid).join('');
        var candidateBody = bodyFor(prefix, chars.length - mid);
        if (urlFor(candidateBody).length <= MAX_ISSUE_URL) {
          best = mid;
          bestBody = candidateBody;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
      while (best > 0 && urlFor(bestBody).length > MAX_ISSUE_URL) {
        best -= 1;
        bestBody = bodyFor(chars.slice(0, best).join(''), chars.length - best);
      }
      if (!bestBody) {
        best = 0;
        bestBody = bodyFor('', chars.length);
      }
      shownChars = best;
      omitted = chars.length - best;
      body = bestBody;
      url = urlFor(bestBody);
    }

    return {
      title: title,
      body: body,
      url: url,
      marker: marker,
      truncated: omitted > 0,
      overBudget: url.length > MAX_ISSUE_URL,
      shownChars: shownChars,
      omittedChars: omitted,
      totalChars: chars.length,
      payload: payload
    };
  }

  async function writeClipboard(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (err) { /* try fallback */ }
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.left = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      ta.setSelectionRange(0, text.length);
      var ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (err) { return false; }
  }

  var copyResetTimer = 0;
  async function handleCopy() {
    if (!state.graded) return;
    var pack = JSON.stringify(buildInboxPayload(state.graded), null, 2);
    var ok = await writeClipboard(pack);
    window.clearTimeout(copyResetTimer);
    if (ok) {
      setTextIfChanged(els.copyStatus, '已复制我的作答。如果自动送达失败，可以把这段发回对话让助手代记。');
      els.copyBtn.textContent = '已复制 ✓';
      copyResetTimer = window.setTimeout(function () {
        els.copyBtn.textContent = '复制我的作答';
        setTextIfChanged(els.copyStatus, '');
      }, 4000);
    } else {
      setTextIfChanged(els.copyStatus, '复制没有成功，可以再点一次。');
    }
  }

  /* ------------------------------------------------------------------ *
   * post-grading actions
   * ------------------------------------------------------------------ */

  function handleRedo() {
    if (state.view !== 'graded' || !state.article) return;
    if (deliveryInFlight[state.article.date]) return;
    stopCloudPolling();
    state.cloudConfirmed = false;
    state.freshGuard = false;
    storageRemove('inboxSent.' + state.article.date);
    delete deliveryErrors[state.article.date];
    storageRemove(gradedKey(state.article.date));
    state.graded = null;
    state.keys = null;
    state.issue = null;
    state.view = 'editing';
    state.pendingLocal = false;
    state.submitting = false;
    state.warnMissing = [];
    clearSubmitError();
    clearFeedback();
    clearMissingMarks();
    setControlMode('editing');
    els.result.hidden = true;
    els.importBanner.hidden = true;
    els.submitCard.hidden = false;
    disarmClearConfirm();
    if (copyResetTimer) window.clearTimeout(copyResetTimer);
    resetResultTransient();
    autoGrowTextarea();
    updateProgressUI();
    updateRecoveryPanel();
    requestProgressUpdate();
    announce('已重新打开作答。修改后再次提交会作为新的一次 response，云端以最新一次为准。');
    els.quiz.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
    var focusTarget = els.quizList.querySelector('input[type="radio"]:checked') || els.quizList.querySelector('input[type="radio"]');
    if (focusTarget) focusTarget.focus({ preventScroll: true });
  }

  async function handleImportReview() {
    if (state.view !== 'imported' || state.reviewLoading || !state.article) return;
    var seq = state.loadSeq;
    var date = state.article.date;
    state.reviewLoading = true;
    state.importErrorShown = false;
    els.importError.hidden = true;
    els.importError.textContent = '';
    updateImportBanner();
    updateProgressUI();
    try {
      var raw = await fetchJson(keysUrl(date), { timeoutMs: 15000 });
      if (seq !== state.loadSeq || !state.article || state.article.date !== date) return;
      var key = normalizeKeys(raw, state.article);
      state.keys = key;
      state.reviewLoading = false;
      state.importedRevealed = true;
      renderFeedback('imported', key.answers, key.explanations);
      updateImportBanner();
      updateProgressUI();
      announce('讲解已展开。');
      // The review button becomes hidden once explanations are out; do not leave
      // keyboard focus stranded on an element that no longer exists.
      if (document.activeElement === document.body) {
        try { els.importRedoBtn.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
      }
    } catch (err) {
      if (seq !== state.loadSeq) return;
      state.reviewLoading = false;
      state.importErrorShown = true;
      els.importError.hidden = false;
      els.importError.textContent = (err && err.kind === 'not-found')
        ? '这一期的讲解还没有准备好（没有找到答案文件），请稍后再试。'
        : '讲解暂时没有取到，请检查网络后再试。';
      updateImportBanner();
      updateProgressUI();
    }
  }

  function handleImportRedo() {
    if (state.view !== 'imported' || !state.article) return;
    stopCloudPolling();
    state.cloudConfirmed = false;
    state.view = 'editing';
    state.importedRevealed = false;
    state.reviewLoading = false;
    state.importErrorShown = false;
    state.keys = null;
    state.graded = null;
    clearFeedback();
    clearSubmitError();
    clearMissingMarks();
    setControlMode('editing');
    els.importBanner.hidden = true;
    els.importError.hidden = true;
    els.submitCard.hidden = false;
    state.warnMissing = [];
    autoGrowTextarea();
    updateProgressUI();
    updateRecoveryPanel();
    requestProgressUpdate();
    announce('已重新打开作答，可以重新选择三题并提交。');
    els.quiz.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
    var firstInput = els.quizList.querySelector('input[type="radio"]');
    if (firstInput) firstInput.focus({ preventScroll: true });
  }

  async function handleRefreshCloud() {
    if (!state.graded || state.refreshLoading) return;
    var seq = state.loadSeq;
    state.refreshLoading = true;
    els.refreshCloudBtn.disabled = true;
    setTextIfChanged(els.refreshCloudBtn, '刷新中…');
    try {
      var raw = await fetchLiveIndex();
      if (seq !== state.loadSeq || !state.graded || !state.article) return;
      var index;
      try { index = normalizeIndex(raw); }
      catch (err) { throw makeKindError('bad-json', '云端状态格式不对'); }
      var newlyConfirmed = applyLiveIndex(index);
      setTextIfChanged(els.copyStatus, '');
      if (state.cloudConfirmed) {
        setPopupNote('已计入学习档案：' + state.graded.score + ' / ' + state.graded.total + '。', false);
        announce('已计入学习档案：' + state.graded.score + ' / ' + state.graded.total + '。');
      } else if (state.deliveryStatus === 'delivered') {
        setPopupNote('已送达云端收件箱，但还没查到入档。后端入档可能有延迟，稍后再点「刷新云端状态」。', false);
        announce('已送达收件箱，还没查到入档。');
      } else if (state.deliveryStatus === 'sending') {
        setPopupNote('正在送达云端收件箱，请稍候…', false);
      } else {
        setPopupNote('已刷新云端状态，但还没查到入档；这次作答也还没成功送达云端收件箱，请先点「重新送达云端」。', true);
        announce('还没收到云端确认。');
      }
      // Manual refresh may happen when no timer is active; keep trying in the background.
      if (state.deliveryStatus === 'delivered' && !pollTimer) startCloudPolling();
    } catch (err) {
      if (seq !== state.loadSeq) return;
      setPopupNote(liveIndexErrorMessage(err), true);
    } finally {
      if (seq !== state.loadSeq) return;
      state.refreshLoading = false;
      els.refreshCloudBtn.disabled = false;
      setTextIfChanged(els.refreshCloudBtn, '刷新云端状态');
      updateProgressUI();
    }
  }

  /* ------------------------------------------------------------------ *
   * reading progress
   * ------------------------------------------------------------------ */

  function updateReadingProgress() {
    var doc = document.documentElement;
    var max = doc.scrollHeight - window.innerHeight;
    var p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    els.readProgressBar.style.setProperty('--read', p.toFixed(4));
  }

  var progressRaf = 0;
  function requestProgressUpdate() {
    if (progressRaf) return;
    progressRaf = window.requestAnimationFrame(function () {
      progressRaf = 0;
      updateReadingProgress();
    });
  }

  /* ------------------------------------------------------------------ *
   * loading flows
   * ------------------------------------------------------------------ */

  async function loadDate(date, options) {
    options = options || {};
    if (!state.index || !isValidDateString(date)) return;
    stopCloudPolling();
    var urlMode = options.urlMode || 'none';
    var focus = options.focus !== false;

    var seq = ++state.loadSeq;
    if (state.loadAbort) state.loadAbort.abort();
    var ctrl = new AbortController();
    state.loadAbort = ctrl;
    state.retry = function () { loadDate(date, { urlMode: 'none', focus: false }); };

    state.article = null;
    state.graded = null;
    state.keys = null;
    state.issue = null;
    state.date = date;
    state.view = 'loading';
    state.warnMissing = [];
    state.submitErrorKind = null;
    state.submitting = false;
    state.pendingLocal = false;
    state.cloudConfirmed = false;
    state.freshGuard = false;
    state.reviewLoading = false;
    state.importedRevealed = false;

    disarmClearConfirm();
    if (urlMode === 'push') window.history.pushState({ date: date }, '', '?d=' + encodeURIComponent(date));
    else if (urlMode === 'replace') window.history.replaceState({ date: date }, '', '?d=' + encodeURIComponent(date));
    else if (urlMode === 'clean') window.history.pushState({ date: date }, '', window.location.pathname);

    syncSelectValue();
    showLoading();
    window.scrollTo(0, 0);

    try {
      var raw = await fetchJson(articleUrl(date), { signal: ctrl.signal });
      if (seq !== state.loadSeq) return;
      var entry = getIssueEntry(date);
      var article = normalizeArticle(raw, date, entry);
      applyArticle(article, { focus: focus });
    } catch (err) {
      if (seq !== state.loadSeq || (err && err.kind === 'abort')) return;
      showArticleError(err, date);
    }
  }

  async function boot() {
    var seq = ++state.loadSeq;
    stopCloudPolling();
    if (state.loadAbort) state.loadAbort.abort();
    var ctrl = new AbortController();
    state.loadAbort = ctrl;
    state.retry = boot;
    state.index = null;
    state.article = null;
    state.graded = null;
    state.keys = null;
    state.issue = null;
    state.date = null;
    state.view = 'loading';
    state.warnMissing = [];
    state.submitErrorKind = null;
    state.submitting = false;
    state.pendingLocal = false;
    state.cloudConfirmed = false;

    els.issueSelect.disabled = true;
    els.issueSelect.textContent = '';
    var loadingOpt = document.createElement('option');
    loadingOpt.value = '';
    loadingOpt.textContent = '加载中…';
    els.issueSelect.appendChild(loadingOpt);
    els.archiveList.textContent = '';
    els.archiveListMobile.textContent = '';
    showLoading();
    window.scrollTo(0, 0);

    try {
      var raw = await fetchJson(INDEX_URL, { signal: ctrl.signal, timeoutMs: 15000 });
      if (seq !== state.loadSeq) return;
      state.index = normalizeIndex(raw);
      renderSelect();
      renderArchives();
      updateRecoveryPanel();

      var rawParam = rawDateParam();
      var trimmed = rawParam === null ? null : rawParam.trim();
      var paramDate = (trimmed && isValidDateString(trimmed)) ? trimmed : null;
      if (rawParam !== null && paramDate !== trimmed) {
        window.history.replaceState(window.history.state, '', window.location.pathname + window.location.hash);
      }
      var date = paramDate || state.index.latest;
      await loadDate(date, { urlMode: 'none', focus: false });
      autoDeliverPendingLocalAnswers();
    } catch (err) {
      if (seq !== state.loadSeq || (err && err.kind === 'abort')) return;
      showBootError(err);
    }
  }

  function applyArticle(article, options) {
    options = options || {};
    state.article = article;
    state.date = article.date;
    state.keys = null;
    state.issue = null;
    state.warnMissing = [];
    state.submitErrorKind = null;
    state.submitting = false;
    state.reviewLoading = false;
    state.importErrorShown = false;
    state.importedRevealed = false;
    state.pendingLocal = false;
    state.cloudConfirmed = false;
    state.freshGuard = false;
    state.refreshLoading = false;

    var draft = readDraft(article);
    var local = readLocalGraded(article);
    if (local) {
      state.graded = local;
      state.view = 'graded';
      draft = { answers: Object.assign({}, local.answers), reflection: local.reflection };
    } else {
      state.graded = null;
      var entry = getIssueEntry(article.date);
      var empty = Object.keys(draft.answers).length === 0 && draft.reflection === '';
      state.view = (entry && entry.answered && empty) ? 'imported' : 'editing';
    }
    state.draft = draft;

    renderArticleDom(article);
    renderQuiz(article);
    restoreDraftToInputs();
    renderSelect();
    renderArchives();
    showIssueView();

    if (state.view === 'graded') displayGraded();
    else if (state.view === 'imported') displayImported();
    else displayEditing();
    updateRecoveryPanel();

    autoGrowTextarea();
    document.title = article.title + '｜认知拓展 · ' + issueLabel(article.issue);
    var metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.setAttribute('content', article.subtitle || (article.date + ' · ' + issueLabel(article.issue) + '｜认知拓展'));

    updateReadingProgress();
    if (options.focus) {
      try { els.articleTitle.focus({ preventScroll: true }); } catch (err) { els.articleTitle.focus(); }
      window.scrollTo(0, 0);
    } else if (window.location.hash) {
      var target = null;
      try { target = document.getElementById(decodeURIComponent(window.location.hash.slice(1))); } catch (err) { target = null; }
      if (target) target.scrollIntoView();
    }
  }

  /* ------------------------------------------------------------------ *
   * events
   * ------------------------------------------------------------------ */

  els.issueSelect.addEventListener('change', function () {
    var value = els.issueSelect.value;
    if (!value || !state.index) return;
    if (value === state.date && state.article) { window.scrollTo({ top: 0, behavior: 'auto' }); return; }
    loadDate(value, { urlMode: 'push', focus: true });
  });

  els.brandHome.addEventListener('click', function (event) {
    if (!state.index) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    var latest = state.index.latest;
    if (state.date === latest && state.article) {
      if (window.location.search) window.history.replaceState({ date: latest }, '', window.location.pathname);
      window.scrollTo({ top: 0, behavior: 'auto' });
      els.articleTitle.focus({ preventScroll: true });
    } else {
      loadDate(latest, { urlMode: 'clean', focus: true });
    }
  });

  els.archiveList.addEventListener('click', onArchiveClick);
  els.archiveListMobile.addEventListener('click', onArchiveClick);

  els.stateRetry.addEventListener('click', function () {
    if (typeof state.retry === 'function') state.retry();
  });

  els.stateLatest.addEventListener('click', function () {
    if (state.index && state.index.latest) loadDate(state.index.latest, { urlMode: 'push', focus: true });
  });

  els.answerForm.addEventListener('submit', handleSubmit);
  els.quizList.addEventListener('change', handleRadioChange);
  els.quizList.addEventListener('keydown', handleOptionKeydown);
  els.reflection.addEventListener('input', handleReflectionInput);
  els.clearDraftBtn.addEventListener('click', handleClearDraft);

  els.importReviewBtn.addEventListener('click', handleImportReview);
  els.importRedoBtn.addEventListener('click', handleImportRedo);
  els.redoBtn.addEventListener('click', handleRedo);
  els.refreshCloudBtn.addEventListener('click', handleRefreshCloud);
  els.copyBtn.addEventListener('click', handleCopy);
  els.retryDeliveryBtn.addEventListener('click', function () {
    if (!state.graded || deliveryInFlight[state.graded.date]) return;
    deliverGraded(state.graded);
  });
  els.recoveryRetryBtn.addEventListener('click', function () {
    autoDeliverPendingLocalAnswers();
  });
  els.recoveryList.addEventListener('click', function (event) {
    var btn = event.target && event.target.closest ? event.target.closest('button[data-date]') : null;
    if (!btn) return;
    var date = btn.dataset.date;
    if (!isValidDateString(date)) return;
    loadDate(date, { urlMode: 'push', focus: false });
  });

  window.addEventListener('scroll', requestProgressUpdate, { passive: true });
  window.addEventListener('resize', function () {
    requestProgressUpdate();
    autoGrowTextarea();
  }, { passive: true });

  window.addEventListener('popstate', function () {
    if (!state.index) return;
    var raw = rawDateParam();
    var trimmed = raw === null ? null : raw.trim();
    var date = (trimmed && isValidDateString(trimmed)) ? trimmed : state.index.latest;
    if (state.date === date && state.article && state.view !== 'error') return;
    loadDate(date, { urlMode: 'none', focus: true });
  });
  window.addEventListener('pagehide', stopCloudPolling);

  boot();
})();
