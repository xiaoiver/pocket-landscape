import {labelButton, wording} from './interface-language.js';
import {defaultPreset,scenePresets} from './scene-presets.js';

const prefixes=Object.fromEntries(Object.keys(scenePresets).map(id=>[id,'pocket-landscape.'+id+'.v1.']));
const validId = id => typeof id === 'string' && /^[a-zA-Z0-9-]{1,80}$/.test(id);
export function newPresetId() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16).padStart(8,'0')).join('');
}
export function presetKey(id, kind=defaultPreset) {
  return validId(id) && Object.hasOwn(prefixes,kind) ? prefixes[kind]+id : null;
}

async function downloadPostcard(canvas) {
  // The garden preserves its drawing buffer. This is the displayed frame,
  // including the camera effects; the editor guides live in separate elements.
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Could not encode the garden canvas');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'pocket-landscape-' + new Date().toISOString().replace(/:/g, '-') + '.png';
  try {
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    // Give the browser's download handler time to open the blob.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}

export function installPresetLibrary(canvas) {
  const trigger = document.getElementById('preset-trigger');
  const panel = document.getElementById('preset-sheet');
  const postcard = document.getElementById('export-postcard');
  const preview = document.getElementById('return-to-preview');
  const form = panel.querySelector('form');
  const list = document.getElementById('preset-copies');
  const name = document.getElementById('preset-name');
  const feedback = document.getElementById('editor-feedback');
  const blank = document.getElementById('open-blank');
  let editor;
  const exportError = wording('未能导出明信片，请重试。','Could not export the postcard. Please try again.');
  postcard.addEventListener('click',async () => {
    if (postcard.disabled) return;
    close();
    trigger.focus();
    postcard.disabled = true;
    if (feedback.textContent === exportError) feedback.textContent = '';
    try { await downloadPostcard(canvas); }
    catch { feedback.textContent = exportError; }
    finally { postcard.disabled = false; }
  });
  blank.addEventListener('click',() => {
    const url = new URL(location.href);
    url.searchParams.set('mode','build');
    url.searchParams.delete('preset');
    url.searchParams.delete('copy');
    location.assign(url.href);
  });
  const presets = document.getElementById('builtin-presets');
  const current=new URLSearchParams(location.search);
  const currentKind=current.get('preset') || (current.get('mode')!=='build' && defaultPreset);
  for (const [kind,preset] of Object.entries(scenePresets)) {
    const row=document.getElementById('preset-template-row').content.firstElementChild.cloneNode(true);
    const view=row.querySelector('.preset-name'), create=row.querySelector('.new-preset');
    const title=wording(...preset.name);
    view.textContent=title;
    view.dataset.preset=kind;
    if (currentKind===kind && current.get('mode')!=='build') view.setAttribute('aria-current','true');
    labelButton(view,wording('预览'+title,'Preview '+title));
    view.addEventListener('click',() => {
      const url=new URL(location.href);
      url.searchParams.delete('mode');
      url.searchParams.delete('copy');
      if (kind===defaultPreset) url.searchParams.delete('preset');
      else url.searchParams.set('preset',kind);
      location.assign(url.href);
    });
    create.id='new-'+kind;
    labelButton(create,wording('从'+title+'新建','Start from '+title));
    create.addEventListener('click',()=>open(newPresetId(),kind));
    presets.append(row);
  }
  const original=presets.querySelector('.preset-name');
  function open(id,sceneKind) {
    const url = new URL(location.href);
    url.searchParams.set('mode','build');
    url.searchParams.set('preset',sceneKind);
    url.searchParams.set('copy',id);
    location.assign(url.href);
  }
  function close() {
    panel.hidden = true;
    trigger.setAttribute('aria-expanded','false');
  }
  function renderCopies() {
    list.replaceChildren();
    const copies = [];
    try {
      for (let i=0; i<localStorage.length; i++) {
        const key = localStorage.key(i);
        const sceneKind = Object.keys(prefixes).find(type => key?.startsWith(prefixes[type]));
        if (!sceneKind) continue;
        const id = key.slice(prefixes[sceneKind].length);
        if (!validId(id)) continue;
        try {
          const copy = JSON.parse(localStorage.getItem(key));
          if (typeof copy?.name === 'string') copies.push({id,name:copy.name,sceneKind});
        } catch { /* Other copies can still be opened. */ }
      }
    } catch { /* Report storage failure if a save is attempted. */ }
    const template = document.getElementById('preset-copy-row');
    for (const [index,copy] of copies.entries()) {
      const row = template.content.firstElementChild.cloneNode(true);
      const button = row.querySelector('.copy-name');
      button.textContent = copy.name;
      button.addEventListener('click',() => open(copy.id,copy.sceneKind));
      const remove = row.querySelector('.delete-copy');
      labelButton(remove,wording('删除“'+copy.name+'”','Delete “'+copy.name+'”'));
      remove.addEventListener('click',() => {
        if (!window.confirm(wording('删除已保存的“'+copy.name+'”？','Delete the saved copy “'+copy.name+'”?'))) return;
        const key = presetKey(copy.id,copy.sceneKind);
        try { localStorage.removeItem(key); }
        catch {
          feedback.textContent = wording('浏览器无法删除此副本。','The browser could not delete this copy.');
          return;
        }
        editor?.onDelete(key);
        renderCopies();
        const remaining = list.querySelectorAll('.copy-name');
        (remaining[index] ?? remaining[index-1] ?? (name.closest('form').hidden ? original : name)).focus();
      });
      list.append(row);
    }
    const label=wording(...scenePresets[editor?.kind ?? defaultPreset].name);
    name.placeholder = label+' '+(copies.length+1);
  }
  window.addEventListener('storage',event => {
    if (event.storageArea !== localStorage || event.newValue !== null ||
        !Object.values(prefixes).some(prefix => event.key?.startsWith(prefix))) return;
    editor?.onDelete(event.key);
    if (!panel.hidden) renderCopies();
  });
  function show() {
    const editing = document.body.classList.contains('editing');
    preview.hidden = !editing;
    form.hidden = !editing || !editor?.snapshot;
    blank.hidden = editing && !editor?.snapshot;
    const animal = document.getElementById('animal-trigger');
    if (animal.getAttribute('aria-expanded')==='true') animal.click();
    name.value = '';
    renderCopies();
    panel.hidden = false;
    trigger.setAttribute('aria-expanded','true');
    (postcard.disabled ? original : postcard).focus();
  }
  trigger.addEventListener('click',() => panel.hidden ? show() : close());
  panel.addEventListener('submit',event => {
    event.preventDefault();
    if (form.hidden || !editor?.snapshot) return;
    const id = newPresetId();
    const copy = {...editor.snapshot(),name:name.value.trim() || name.placeholder};
    try {
      localStorage.setItem(presetKey(id,editor.kind),JSON.stringify(copy));
    } catch {
      feedback.textContent = wording('浏览器无法保存副本。','The browser could not save this copy.');
      return;
    }
    open(id,editor.kind);
  });
  document.addEventListener('pointerdown',event => {
    if (!panel.hidden && !panel.contains(event.target) && !trigger.contains(event.target)) close();
  });
  document.addEventListener('focusin',event => {
    if (!panel.contains(event.target) && event.target!==trigger) close();
  });
  document.addEventListener('keydown',event => {
    if (!panel.hidden && event.key === 'Escape') {close();trigger.focus();}
  });
  trigger.hidden = false;
  return {close, setEditor(context) { editor = context; }};
}
