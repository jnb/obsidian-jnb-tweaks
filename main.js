const { Plugin } = require('obsidian');
const { Prec, EditorSelection } = require('@codemirror/state');
const { EditorView, keymap } = require('@codemirror/view');

// --- Word boundary helpers ---
function wordEndForward(doc, pos) {
  while (pos < doc.length && !/\w/.test(doc[pos])) pos++;
  while (pos < doc.length && /\w/.test(doc[pos])) pos++;
  return pos;
}
function wordEndBackward(doc, pos) {
  while (pos > 0 && !/\w/.test(doc[pos - 1])) pos--;
  while (pos > 0 && /\w/.test(doc[pos - 1])) pos--;
  return pos;
}

module.exports = class JnbTweaks extends Plugin {
  onload() {
    console.log('loading plugin: jnb-tweaks');

    // --- Mark/selection system ---
    let markPos = null;
    let goalCol = null; // preserved across vertical moves

    // Dispatch a cursor move. If mark is set, extends selection from mark
    // to newHead; otherwise just moves the cursor. Used by both the CM6
    // keymap and the window capture handler.
    const moveTo = (view, newHead) => {
      view.dispatch({
        selection: markPos !== null
          ? EditorSelection.single(markPos, newHead)
          : EditorSelection.cursor(newHead),
        scrollIntoView: true
      });
      return true;
    };

    // Like moveTo, but returns false when no mark is set. Used in the CM6
    // keymap so the default command handles movement when mark is inactive.
    // Clears goalCol since this is a non-vertical move.
    const markOnly = (view, newHead) => markPos !== null && (goalCol = null, moveTo(view, newHead));

    const verticalMove = (view, dir) => {
      if (markPos === null) return false;
      const state = view.state;
      const head = state.selection.main.head;
      const line = state.doc.lineAt(head);
      if (goalCol === null) goalCol = head - line.from;
      const targetNum = line.number + dir;
      if (targetNum < 1 || targetNum > state.doc.lines) return true;
      const target = state.doc.line(targetNum);
      return moveTo(view, target.from + Math.min(goalCol, target.length));
    };

    const wordMove = (view, dir) => {
      const doc = view.state.sliceDoc();
      const head = view.state.selection.main.head;
      return markOnly(view, dir > 0 ? wordEndForward(doc, head) : wordEndBackward(doc, head));
    };

    const head = v => v.state.selection.main.head;
    const lineAt = v => v.state.doc.lineAt(head(v));

    // When mark is set, override movement commands. CM6's defaults just
    // collapse a non-empty selection instead of moving the cursor.
    this.registerEditorExtension(
      Prec.highest(keymap.of([
        { key: 'ArrowDown',      run: v => verticalMove(v, 1) },
        { key: 'ArrowUp',        run: v => verticalMove(v, -1) },
        { key: 'ArrowRight',     run: v => markOnly(v, Math.min(head(v) + 1, v.state.doc.length)) },
        { key: 'ArrowLeft',      run: v => markOnly(v, Math.max(head(v) - 1, 0)) },
        { key: 'Ctrl-f',         run: v => markOnly(v, Math.min(head(v) + 1, v.state.doc.length)) },
        { key: 'Ctrl-b',         run: v => markOnly(v, Math.max(head(v) - 1, 0)) },
        { key: 'Ctrl-n',         run: v => verticalMove(v, 1) },
        { key: 'Ctrl-p',         run: v => verticalMove(v, -1) },
        { key: 'Ctrl-a',         run: v => markOnly(v, lineAt(v).from) },
        { key: 'Ctrl-e',         run: v => markOnly(v, lineAt(v).to) },
        { key: 'Cmd-ArrowRight', run: v => markOnly(v, lineAt(v).to) },
        { key: 'Cmd-ArrowLeft',  run: v => markOnly(v, lineAt(v).from) },
        { key: 'Cmd-ArrowDown',  run: v => markOnly(v, v.state.doc.length) },
        { key: 'Cmd-ArrowUp',    run: v => markOnly(v, 0) },
        { key: 'Alt-ArrowRight', run: v => wordMove(v, 1) },
        { key: 'Alt-ArrowLeft',  run: v => wordMove(v, -1) },
      ]))
    );

    // Clear mark when text changes
    this.registerEditorExtension(
      EditorView.updateListener.of((update) => {
        if (markPos !== null && update.docChanged) markPos = null;
      })
    );

    this.registerDomEvent(document, 'mousedown', () => { markPos = null; });

    // --- Keyboard handler (window capture phase) ---
    // Used for keys that need interception before other handlers, or that
    // macOS mangles (Alt+letter produces special chars, so we match on
    // evt.code instead of evt.key).
    const handler = (evt) => {

      if (evt.ctrlKey && !evt.altKey && !evt.metaKey) {
        const key = evt.key.toLowerCase();

        if (evt.code === 'Space') {
          evt.preventDefault();
          evt.stopImmediatePropagation();
          const editor = this.app.workspace.activeEditor?.editor;
          if (editor) {
            goalCol = null;
            if (markPos !== null) {
              markPos = null;
              editor.setCursor(editor.getCursor());
            } else {
              markPos = editor.cm.state.selection.main.head;
            }
          }
          return;
        }

        // Ctrl+W: cut selection (kill-region)
        if (key === 'w') {
          const editor = this.app.workspace.activeEditor?.editor;
          if (editor?.getSelection()) {
            evt.preventDefault();
            evt.stopImmediatePropagation();
            navigator.clipboard.writeText(editor.getSelection());
            editor.replaceSelection('');
            markPos = null;
          }
          return;
        }

        if (key === 'y') {
          evt.preventDefault();
          evt.stopImmediatePropagation();
          const editor = this.app.workspace.activeEditor?.editor;
          if (editor) {
            navigator.clipboard.readText().then(text => {
              editor.replaceSelection(text);
            });
          }
          return;
        }

        if (key === '/') {
          evt.preventDefault();
          evt.stopImmediatePropagation();
          this.app.workspace.activeEditor?.editor?.undo();
          return;
        }

        if (key === 'g') {
          evt.preventDefault();
          evt.stopImmediatePropagation();
          markPos = null;
          const escEvent = new KeyboardEvent('keydown', {
            key: 'Escape', code: 'Escape',
            bubbles: true, cancelable: true
          });
          (document.activeElement || document).dispatchEvent(escEvent);
          return;
        }

        if (key === 's' || key === 'r') {
          evt.preventDefault();
          evt.stopImmediatePropagation();
          const searchContainer = document.querySelector('.document-search-container');
          if (searchContainer) {
            const buttons = searchContainer.querySelectorAll('.document-search-button');
            buttons[key === 's' ? 1 : 0]?.click();
          } else if (key === 's') {
            this.app.commands.executeCommandById('editor:open-search');
          }
          return;
        }
      }

      // Alt+letter bindings (must use evt.code on macOS)
      if (evt.altKey && !evt.shiftKey && !evt.ctrlKey && !evt.metaKey) {
        // Alt+W: copy selection and clear mark
        if (evt.code === 'KeyW') {
          const editor = this.app.workspace.activeEditor?.editor;
          if (editor?.getSelection()) {
            evt.preventDefault();
            evt.stopImmediatePropagation();
            navigator.clipboard.writeText(editor.getSelection());
            markPos = null;
            editor.setCursor(editor.getCursor('to'));
          }
          return;
        }

        if (evt.code === 'KeyF' || evt.code === 'KeyB') {
          evt.preventDefault();
          evt.stopImmediatePropagation();
          const cm = this.app.workspace.activeEditor?.editor?.cm;
          if (!cm) return;
          const doc = cm.state.sliceDoc();
          const p = cm.state.selection.main.head;
          const newPos = evt.code === 'KeyF'
            ? wordEndForward(doc, p)
            : wordEndBackward(doc, p);
          moveTo(cm, newPos);
          return;
        }
      }

      // Alt+Shift bindings
      if (evt.altKey && evt.shiftKey && !evt.ctrlKey && !evt.metaKey) {
        // Alt+Shift+, / Alt+Shift+.: beginning/end of document
        if (evt.code === 'Comma' || evt.code === 'Period') {
          evt.preventDefault();
          evt.stopImmediatePropagation();
          const cm = this.app.workspace.activeEditor?.editor?.cm;
          if (!cm) return;
          moveTo(cm, evt.code === 'Period' ? cm.state.doc.length : 0);
          return;
        }

        if (evt.code === 'BracketRight' || evt.code === 'BracketLeft') {
          evt.preventDefault();
          evt.stopImmediatePropagation();
          const editor = this.app.workspace.activeEditor?.editor;
          if (!editor) return;
          const forward = evt.code === 'BracketRight';
          const lineCount = editor.lineCount();
          let line = editor.getCursor().line;
          if (forward) {
            while (line < lineCount - 1 && editor.getLine(line) !== '') line++;
            while (line < lineCount - 1 && editor.getLine(line) === '') line++;
          } else {
            if (line > 0) line--;
            while (line > 0 && editor.getLine(line) === '') line--;
            while (line > 0 && editor.getLine(line - 1) !== '') line--;
          }
          moveTo(editor.cm, editor.cm.state.doc.line(line + 1).from);
          return;
        }
      }
    };

    window.addEventListener('keydown', handler, true);
    this.register(() => window.removeEventListener('keydown', handler, true));
  }
};
