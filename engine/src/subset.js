// Υποσύνολο γραμματοσειράς (μόνο οι χαρακτήρες που χρειάζονται) με το hb-subset (HarfBuzz, wasm).
let hbP = null;
function hb() {
  if (!hbP) hbP = (async () => {
    const buf = await (await fetch(new URL('hb/hb-subset.wasm', document.baseURI))).arrayBuffer();
    const { instance } = await WebAssembly.instantiate(buf, {});
    return instance.exports;
  })().catch(e => { hbP = null; throw e; });
  return hbP;
}
// Επιστρέφει νέα bytes γραμματοσειράς με μόνο τους χαρακτήρες του `chars` (ή null αν αποτύχει)
export async function subsetFont(bytes, chars) {
  try {
    const E = await hb();
    const ptr = E.malloc(bytes.length);
    new Uint8Array(E.memory.buffer).set(bytes, ptr);
    const blob = E.hb_blob_create(ptr, bytes.length, 2, 0, 0);
    const face = E.hb_face_create(blob, 0);
    E.hb_blob_destroy(blob);
    const input = E.hb_subset_input_create_or_fail();
    const us = E.hb_subset_input_unicode_set(input);
    for (const ch of new Set([...chars, ...' 0123456789.,'])) E.hb_set_add(us, ch.codePointAt(0));
    const sub = E.hb_subset_or_fail(face, input);
    E.hb_subset_input_destroy(input);
    if (!sub) { E.hb_face_destroy?.(face); E.free(ptr); return null; }
    const res = E.hb_face_reference_blob(sub);
    const off = E.hb_blob_get_data(res, 0), len = E.hb_blob_get_length(res);
    const out = len ? new Uint8Array(E.memory.buffer).slice(off, off + len) : null;
    E.hb_blob_destroy(res); E.hb_face_destroy?.(sub); E.hb_face_destroy?.(face); E.free(ptr);
    return out;
  } catch (e) { console.warn('subset', e); return null; }
}
