(function (root) {
  'use strict';

  var KZO = root.KZO = root.KZO || {};
  KZO.bus = new EventTarget();

  KZO.emit = function emit(name, detail) {
    KZO.bus.dispatchEvent(new CustomEvent(name, { detail: detail }));
  };
})(typeof window !== 'undefined' ? window : globalThis);
