// RFP Manager: a CasparCG HTML template as an OGraf graphic (https://ograf.ebu.io).
// The template runs in a frame next to this file; the OGraf calls become the functions CasparCG calls on it:
//   load -> update(data)   playAction -> play() the first time, next() after that   stopAction -> stop()
//   updateAction -> update(data)   customAction "name" -> name() (CasparCG's INVOKE)   dispose -> the frame is removed
// Each graphic's graphic.mjs calls make({ template, base: import.meta.url, format }).
export function make(opts) {
  const o = Object.assign({ format: 'json', outMs: 1200 }, opts || {});
  const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const payload = (d) => {
    if (d === undefined || d === null) return '{}';
    if (typeof d === 'string') return d;
    if (o.format === 'xml') return '<templateData>' + Object.entries(d).map(([k, v]) => `<componentData id="${xmlEsc(k)}"><data id="text" value="${xmlEsc(v === null || v === undefined ? '' : v)}"/></componentData>`).join('') + '</templateData>';
    const flat = {};
    for (const [k, v] of Object.entries(d)) flat[k] = v === true ? '1' : v === false ? '' : v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
    return JSON.stringify(flat);
  };
  return class RfpCasparTemplate extends HTMLElement {
    async load(params) {
      params = params || {};
      const res = (params.renderCharacteristics && params.renderCharacteristics.resolution) || {};
      const w = res.width || 1920, h = res.height || 1080;
      this.style.cssText = `position:absolute;left:0;top:0;width:${w}px;height:${h}px;pointer-events:none;`;
      const f = document.createElement('iframe');
      f.setAttribute('allowtransparency', 'true');
      f.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;border:0;background:transparent;';
      this._f = f; this._step = undefined;
      await new Promise((resolve) => { const t = setTimeout(resolve, 10000); f.onload = () => { clearTimeout(t); resolve(); }; f.src = new URL(o.template, o.base).href; this.appendChild(f); });
      if (params.data !== undefined) this._call('update', payload(params.data));
      return { statusCode: 200 };
    }
    _win() { try { return this._f && this._f.contentWindow; } catch (e) { return null; } }
    _call(fn, arg) {
      const w = this._win();
      if (!w || typeof w[fn] !== 'function') return false;
      try { arg === undefined ? w[fn]() : w[fn](arg); return true; } catch (e) { console.warn('template', fn, e); return false; }
    }
    async dispose() { if (this._f) this._f.remove(); this._f = null; return { statusCode: 200 }; }
    async updateAction(params) { this._call('update', payload((params || {}).data)); return { statusCode: 200 }; }
    async playAction(params) {
      params = params || {};
      if (this._f) this._f.style.visibility = '';
      const cur = this._step;
      const target = params.goto !== undefined && params.goto !== null && params.goto >= 0 ? params.goto : (cur === undefined ? -1 : cur) + (params.delta === undefined ? 1 : params.delta);
      if (cur === undefined) { this._call('play'); this._step = 0; }
      // a CasparCG template can only go forward: next() for each step
      while (this._step < target) { this._call('next'); this._step++; }
      return { statusCode: 200, currentStep: this._step };
    }
    async stopAction(params) {
      this._step = undefined;
      this._call('stop');
      if (params && params.skipAnimation) { if (this._f) this._f.style.visibility = 'hidden'; return { statusCode: 200 }; }
      await new Promise((r) => setTimeout(r, o.outMs));
      return { statusCode: 200 };
    }
    async customAction(params) {
      const id = String((params || {}).id || '').trim(), w = this._win();
      if (!w || !id) return { statusCode: 404, statusMessage: 'No such action' };
      if (/^[A-Za-z_$][\w$]*$/.test(id)) return this._call(id) ? { statusCode: 200 } : { statusCode: 404, statusMessage: `The template has no function "${id}"` };
      try { w.eval(/\)$/.test(id) ? id : id + '()'); return { statusCode: 200 }; } catch (e) { return { statusCode: 500, statusMessage: e.message }; }
    }
    async goToTime() { return { statusCode: 501, statusMessage: 'Real time only' }; }
    async setActionsSchedule() { return { statusCode: 501, statusMessage: 'Real time only' }; }
  };
}
