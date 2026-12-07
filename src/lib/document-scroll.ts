// El visor y el wiki no desplazan el documento: se desplaza lo de adentro (la
// ficha, el artículo). Al abrir el teclado, Safari del iPhone corre la página
// para mostrar el campo y a veces la deja corrida al cerrarlo: la cabecera
// queda cortada arriba hasta que se arrastra la página. Al salir del campo, o
// cuando la vista vuelve a su alto, el documento vuelve a su lugar.

/** Campos que abren el teclado: mientras uno tiene el foco, Safari ubica la página. */
const KEYBOARD_FIELD =
  'input:not([type=range],[type=checkbox],[type=radio],[type=button],[type=submit],[type=reset],[type=color],[type=file],[type=image],[type=hidden]), textarea, select, [contenteditable=""], [contenteditable="true"]';

export function keepDocumentInPlace(win: Window = window): () => void {
  const reset = () => {
    if (win.document.activeElement?.matches(KEYBOARD_FIELD)) return;
    if (win.scrollX !== 0 || win.scrollY !== 0) win.scrollTo(0, 0);
  };
  // En focusout el foco todavía no llegó al campo siguiente (de un campo a
  // otro el teclado sigue abierto): se mira en la vuelta siguiente.
  let pending = 0;
  const onFocusOut = () => {
    win.clearTimeout(pending);
    pending = win.setTimeout(reset, 0);
  };
  win.document.addEventListener('focusout', onFocusOut);
  win.visualViewport?.addEventListener('resize', reset);
  return () => {
    win.clearTimeout(pending);
    win.document.removeEventListener('focusout', onFocusOut);
    win.visualViewport?.removeEventListener('resize', reset);
  };
}
