(function (w) {
  'use strict';
  if (typeof w.globalThis === 'undefined') {
    w.globalThis = w;
  }
  if (w.NodeList && !w.NodeList.prototype.forEach) {
    w.NodeList.prototype.forEach = Array.prototype.forEach;
  }
  if (w.Element && !w.Element.prototype.matches) {
    w.Element.prototype.matches = w.Element.prototype.msMatchesSelector || w.Element.prototype.webkitMatchesSelector || function (s) {
      var matches = (this.document || this.ownerDocument).querySelectorAll(s);
      var i = matches.length;
      while (--i >= 0 && matches.item(i) !== this) {}
      return i > -1;
    };
  }
  if (w.Element && !w.Element.prototype.closest) {
    w.Element.prototype.closest = function (s) {
      var el = this;
      do {
        if (el.matches && el.matches(s)) return el;
        el = el.parentElement || el.parentNode;
      } while (el !== null && el.nodeType === 1);
      return null;
    };
  }
  if (w.Element && !w.Element.prototype.remove) {
    w.Element.prototype.remove = function () {
      if (this.parentNode) this.parentNode.removeChild(this);
    };
  }
  if (typeof Object.assign !== 'function') {
    Object.assign = function (target) {
      if (target === null || target === undefined) {
        throw new TypeError('Cannot convert undefined or null to object');
      }
      var to = Object(target);
      for (var i = 1; i < arguments.length; i++) {
        var next = arguments[i];
        if (next !== null && next !== undefined) {
          for (var key in next) {
            if (Object.prototype.hasOwnProperty.call(next, key)) {
              to[key] = next[key];
            }
          }
        }
      }
      return to;
    };
  }
  if (typeof Object.values !== 'function') {
    Object.values = function (obj) {
      var res = [];
      for (var k in obj) {
        if (Object.prototype.hasOwnProperty.call(obj, k)) {
          res.push(obj[k]);
        }
      }
      return res;
    };
  }
  if (typeof Object.entries !== 'function') {
    Object.entries = function (obj) {
      var res = [];
      for (var k in obj) {
        if (Object.prototype.hasOwnProperty.call(obj, k)) {
          res.push([k, obj[k]]);
        }
      }
      return res;
    };
  }
  if (typeof Array.from !== 'function') {
    Array.from = function (arrayLike) {
      var arr = [];
      if (!arrayLike) return arr;
      for (var i = 0; i < arrayLike.length; i++) {
        arr.push(arrayLike[i]);
      }
      return arr;
    };
  }
  if (!Array.prototype.includes) {
    Array.prototype.includes = function (search, start) {
      var i = start || 0;
      if (i < 0) i = Math.max(0, this.length + i);
      for (; i < this.length; i++) {
        if (this[i] === search || search !== search && this[i] !== this[i]) return true;
      }
      return false;
    };
  }
  if (!Array.prototype.find) {
    Array.prototype.find = function (predicate, thisArg) {
      for (var i = 0; i < this.length; i++) {
        if (predicate.call(thisArg, this[i], i, this)) return this[i];
      }
      return undefined;
    };
  }
  if (!String.prototype.includes) {
    String.prototype.includes = function (search, start) {
      if (typeof start !== 'number') start = 0;
      return start + search.length > this.length ? false : this.indexOf(search, start) !== -1;
    };
  }
  if (!String.prototype.startsWith) {
    String.prototype.startsWith = function (search, pos) {
      pos = !pos || pos < 0 ? 0 : +pos;
      return this.substring(pos, pos + search.length) === search;
    };
  }
  if (!String.prototype.endsWith) {
    String.prototype.endsWith = function (search, len) {
      var l = len === undefined || len > this.length ? this.length : len;
      return this.substring(l - search.length, l) === search;
    };
  }
  if (!String.prototype.padStart) {
    String.prototype.padStart = function (targetLength, padString) {
      var str = String(this);
      targetLength = targetLength >> 0;
      padString = String(padString !== undefined ? padString : ' ');
      if (str.length >= targetLength || padString.length === 0) return str;
      targetLength = targetLength - str.length;
      while (padString.length < targetLength) {
        padString += padString;
      }
      return padString.slice(0, targetLength) + str;
    };
  }
  if (!String.prototype.padEnd) {
    String.prototype.padEnd = function (targetLength, padString) {
      var str = String(this);
      targetLength = targetLength >> 0;
      padString = String(padString !== undefined ? padString : ' ');
      if (str.length >= targetLength || padString.length === 0) return str;
      targetLength = targetLength - str.length;
      while (padString.length < targetLength) {
        padString += padString;
      }
      return str + padString.slice(0, targetLength);
    };
  }
  if (typeof w.URLSearchParams === 'undefined') {
    var SimpleParams = function SimpleParams(init) {
      this._data = {};
      if (typeof init === 'string') {
        var qs = init.charAt(0) === '?' ? init.slice(1) : init;
        if (qs) {
          var pairs = qs.split('&');
          for (var i = 0; i < pairs.length; i++) {
            var idx = pairs[i].indexOf('=');
            var k = idx >= 0 ? decodeURIComponent(pairs[i].slice(0, idx).replace(/\+/g, ' ')) : decodeURIComponent(pairs[i]);
            var v = idx >= 0 ? decodeURIComponent(pairs[i].slice(idx + 1).replace(/\+/g, ' ')) : '';
            this._data[k] = v;
          }
        }
      }
    };
    SimpleParams.prototype.get = function (k) {
      return Object.prototype.hasOwnProperty.call(this._data, k) ? this._data[k] : null;
    };
    SimpleParams.prototype.set = function (k, v) {
      this._data[k] = String(v);
    };
    SimpleParams.prototype.has = function (k) {
      return Object.prototype.hasOwnProperty.call(this._data, k);
    };
    SimpleParams.prototype.toString = function () {
      var parts = [];
      for (var k in this._data) {
        if (Object.prototype.hasOwnProperty.call(this._data, k)) {
          parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(this._data[k]));
        }
      }
      return parts.join('&');
    };
    w.URLSearchParams = SimpleParams;
  }
  try {
    var doc = w.document;
    if (doc && doc.documentElement) {
      var checkFlexGap = function checkFlexGap() {
        var flex = doc.createElement('div');
        flex.style.display = 'flex';
        flex.style.flexDirection = 'column';
        flex.style.rowGap = '1px';
        flex.appendChild(doc.createElement('div'));
        flex.appendChild(doc.createElement('div'));
        (doc.body || doc.documentElement).appendChild(flex);
        var supported = flex.scrollHeight === 1;
        flex.parentNode.removeChild(flex);
        if (!supported) {
          doc.documentElement.className += ' no-flex-gap';
        }
      };
      if (doc.body) {
        checkFlexGap();
      } else {
        doc.addEventListener('DOMContentLoaded', checkFlexGap);
      }
    }
  } catch (e) {}
})(window);