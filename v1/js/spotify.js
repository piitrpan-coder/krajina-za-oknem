(function (root) {
  'use strict';

  var KZO = root.KZO = root.KZO || {};
  var STORAGE_KEY = 'kzo.spotify';
  var VERIFIER_KEY = 'kzo.spotify.verifier';
  var SCOPES = 'user-read-playback-state user-modify-playback-state user-read-currently-playing';

  var MUSIC_SERVICES = [
    { id: 'spotify', name: 'Spotify', url: 'https://open.spotify.com/', appUrl: 'spotify:' },
    { id: 'apple', name: 'Apple Music', url: 'https://music.apple.com/', appUrl: 'music://' },
    { id: 'ytmusic', name: 'YT Music', url: 'https://music.youtube.com/', appUrl: 'https://music.youtube.com/' },
    { id: 'tidal', name: 'Tidal', url: 'https://listen.tidal.com/', appUrl: 'tidal://' },
    { id: 'soundcloud', name: 'SoundCloud', url: 'https://soundcloud.com/', appUrl: 'https://soundcloud.com/' }
  ];

  function randomString(len) {
    var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
    var arr = new Uint8Array(len);
    crypto.getRandomValues(arr);
    var out = '';
    for (var i = 0; i < arr.length; i++) {
      out += chars[arr[i] % chars.length];
    }
    return out;
  }

  function base64Url(buf) {
    var bytes = new Uint8Array(buf);
    var str = '';
    for (var i = 0; i < bytes.length; i++) {
      str += String.fromCharCode(bytes[i]);
    }
    return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function pkceChallenge(verifier) {
    var data = new TextEncoder().encode(verifier);
    return crypto.subtle.digest('SHA-256', data).then(base64Url);
  }

  function SpotifyController() {
    this.clientId = '';
    this.accessToken = '';
    this.refreshToken = '';
    this.expiresAt = 0;
    this.pollTimer = null;
    this.onchange = null;
    this.state = {
      connected: false,
      playing: false,
      track: '',
      artist: '',
      device: '',
      error: ''
    };
    this.load();
  }

  SpotifyController.prototype.getRedirectUri = function () {
    return location.origin + location.pathname;
  };

  SpotifyController.prototype.load = function () {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      var s = JSON.parse(raw);
      this.clientId = s.clientId || '';
      this.accessToken = s.accessToken || '';
      this.refreshToken = s.refreshToken || '';
      this.expiresAt = s.expiresAt || 0;
      if (this.accessToken || this.refreshToken) {
        this.state.connected = true;
      }
    } catch (_) {}
  };

  SpotifyController.prototype.save = function () {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        clientId: this.clientId,
        accessToken: this.accessToken,
        refreshToken: this.refreshToken,
        expiresAt: this.expiresAt
      }));
    } catch (_) {}
  };

  SpotifyController.prototype.emit = function () {
    if (this.onchange) this.onchange(Object.assign({}, this.state));
  };

  SpotifyController.prototype.init = function () {
    var self = this;
    var params = new URLSearchParams(location.search);
    var code = params.get('code');
    var err = params.get('error');

    if (err) {
      this.state.error = 'Spotify přihlášení zrušeno';
      history.replaceState({}, document.title, location.pathname);
      this.emit();
      return;
    }

    if (code && this.clientId) {
      var verifier = sessionStorage.getItem(VERIFIER_KEY) || '';
      sessionStorage.removeItem(VERIFIER_KEY);
      history.replaceState({}, document.title, location.pathname);
      if (verifier) {
        this.exchangeCode(code, verifier).then(function () {
          self.startPolling();
        });
        return;
      }
    }

    if (this.state.connected) {
      this.startPolling();
    } else {
      this.emit();
    }
  };

  SpotifyController.prototype.connect = function (clientId) {
    var id = (clientId || '').trim();
    if (!id) {
      this.state.error = 'Zadejte Spotify Client ID';
      this.emit();
      return;
    }
    if (!window.crypto || !crypto.subtle) {
      this.state.error = 'OAuth vyžaduje HTTPS nebo localhost';
      this.emit();
      return;
    }

    this.clientId = id;
    this.save();

    var verifier = randomString(64);
    sessionStorage.setItem(VERIFIER_KEY, verifier);
    var redirect = this.getRedirectUri();

    pkceChallenge(verifier).then(function (challenge) {
      var authUrl = 'https://accounts.spotify.com/authorize?' + new URLSearchParams({
        response_type: 'code',
        client_id: id,
        scope: SCOPES,
        redirect_uri: redirect,
        code_challenge_method: 'S256',
        code_challenge: challenge
      }).toString();
      location.href = authUrl;
    });
  };

  SpotifyController.prototype.exchangeCode = function (code, verifier) {
    var self = this;
    var body = new URLSearchParams({
      client_id: this.clientId,
      grant_type: 'authorization_code',
      code: code,
      redirect_uri: this.getRedirectUri(),
      code_verifier: verifier
    });

    return fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body
    })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (data.access_token) {
          self.accessToken = data.access_token;
          if (data.refresh_token) self.refreshToken = data.refresh_token;
          self.expiresAt = Date.now() + (data.expires_in || 3600) * 1000 - 30000;
          self.state.connected = true;
          self.state.error = '';
          self.save();
        } else {
          self.state.error = data.error_description || 'Nepodařilo se získat token';
        }
        self.emit();
      })
      .catch(function () {
        self.state.error = 'Chyba sítě při přihlášení ke Spotify';
        self.emit();
      });
  };

  SpotifyController.prototype.refreshAccessToken = function () {
    if (!this.refreshToken || !this.clientId) return Promise.resolve(false);
    var self = this;
    var body = new URLSearchParams({
      client_id: this.clientId,
      grant_type: 'refresh_token',
      refresh_token: this.refreshToken
    });
    return fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body
    })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (!data.access_token) return false;
        self.accessToken = data.access_token;
        if (data.refresh_token) self.refreshToken = data.refresh_token;
        self.expiresAt = Date.now() + (data.expires_in || 3600) * 1000 - 30000;
        self.save();
        return true;
      })
      .catch(function () { return false; });
  };

  SpotifyController.prototype.ensureToken = function () {
    if (this.accessToken && Date.now() < this.expiresAt) {
      return Promise.resolve(this.accessToken);
    }
    var self = this;
    return this.refreshAccessToken().then(function (ok) {
      return ok ? self.accessToken : '';
    });
  };

  SpotifyController.prototype.api = function (path, method) {
    var self = this;
    return this.ensureToken().then(function (token) {
      if (!token) return null;
      return fetch('https://api.spotify.com/v1' + path, {
        method: method || 'GET',
        headers: { Authorization: 'Bearer ' + token }
      }).then(function (r) {
        if (r.status === 204) return { empty: true };
        if (r.status === 401) {
          self.accessToken = '';
          return null;
        }
        if (r.status === 403) {
          self.state.error = 'Ovládání vyžaduje Spotify Premium';
          self.emit();
          return null;
        }
        return r.ok ? r.json().catch(function () { return { ok: true }; }) : null;
      }).catch(function () { return null; });
    });
  };

  SpotifyController.prototype.poll = function () {
    if (!this.state.connected) return;
    var self = this;
    this.api('/me/player', 'GET').then(function (data) {
      if (!data) return;
      if (data.empty || !data.item) {
        self.state.playing = false;
        self.state.track = '';
        self.state.artist = '';
        self.state.device = '';
      } else {
        self.state.playing = !!data.is_playing;
        self.state.track = data.item.name || '';
        self.state.artist = (data.item.artists || []).map(function (a) { return a.name; }).join(', ');
        self.state.device = data.device ? data.device.name : '';
        self.state.error = '';
      }
      self.emit();
    });
  };

  SpotifyController.prototype.startPolling = function () {
    if (this.pollTimer) clearInterval(this.pollTimer);
    var self = this;
    this.poll();
    this.pollTimer = setInterval(function () { self.poll(); }, 5000);
  };

  SpotifyController.prototype.playPause = function () {
    var self = this;
    var ep = this.state.playing ? '/me/player/pause' : '/me/player/play';
    this.api(ep, 'PUT').then(function () {
      self.state.playing = !self.state.playing;
      self.emit();
      setTimeout(function () { self.poll(); }, 700);
    });
  };

  SpotifyController.prototype.next = function () {
    var self = this;
    this.api('/me/player/next', 'POST').then(function () {
      setTimeout(function () { self.poll(); }, 700);
    });
  };

  SpotifyController.prototype.prev = function () {
    var self = this;
    this.api('/me/player/previous', 'POST').then(function () {
      setTimeout(function () { self.poll(); }, 700);
    });
  };

  SpotifyController.prototype.disconnect = function () {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.accessToken = '';
    this.refreshToken = '';
    this.expiresAt = 0;
    this.state = { connected: false, playing: false, track: '', artist: '', device: '', error: '' };
    this.save();
    this.emit();
  };

  KZO.MUSIC_SERVICES = MUSIC_SERVICES;
  KZO.SpotifyController = SpotifyController;
})(typeof window !== 'undefined' ? window : globalThis);
