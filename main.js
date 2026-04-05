const { Plugin } = require('obsidian');
const { Prec, EditorSelection } = require('@codemirror/state');
const { EditorView, keymap } = require('@codemirror/view');
const {
  selectLineDown, selectLineUp,
  selectCharLeft, selectCharRight,
  selectLineBoundaryForward, selectLineBoundaryBackward,
  selectGroupForward, selectGroupBackward,
  selectDocStart, selectDocEnd,
  cursorGroupForward, cursorGroupBackward,
  cursorPageUp,
} = require('@codemirror/commands');

module.exports = class JnbTweaks extends Plugin {
  onload() {
    console.log('loading plugin: jnb-tweaks');

    // --- Mark/selection system ---
    let markPos = null;

    // Wrap a CM6 select* command: only run when mark is set, return false
    // otherwise so the default (non-selecting) command handles it.
    const whenMark = (cmd) => (v) => markPos !== null && cmd(v);

    // Dispatch a cursor move. If mark is set, extends selection from mark
    // to newHead; otherwise just moves the cursor. Used by the window
    // capture handler for keys that CM6 can't match (Alt+letter on macOS).
    const moveTo = (view, newHead) => {
      view.dispatch({
        selection: markPos !== null
          ? EditorSelection.single(markPos, newHead)
          : EditorSelection.cursor(newHead),
        scrollIntoView: true
      });
      return true;
    };

    // When mark is set, use CM6's built-in select* commands (which extend
    // selection with proper goal column, wrapped line, etc. support)
    // instead of the default cursor commands (which collapse selections).
    this.registerEditorExtension(
      Prec.highest(keymap.of([
        { key: 'ArrowDown',      run: whenMark(selectLineDown) },
        { key: 'ArrowUp',        run: whenMark(selectLineUp) },
        { key: 'ArrowRight',     run: whenMark(selectCharRight) },
        { key: 'ArrowLeft',      run: whenMark(selectCharLeft) },
        { key: 'Ctrl-f',         run: whenMark(selectCharRight) },
        { key: 'Ctrl-b',         run: whenMark(selectCharLeft) },
        { key: 'Ctrl-n',         run: whenMark(selectLineDown) },
        { key: 'Ctrl-p',         run: whenMark(selectLineUp) },
        { key: 'Ctrl-a',         run: whenMark(selectLineBoundaryBackward) },
        { key: 'Ctrl-e',         run: whenMark(selectLineBoundaryForward) },
        { key: 'Cmd-ArrowRight', run: whenMark(selectLineBoundaryForward) },
        { key: 'Cmd-ArrowLeft',  run: whenMark(selectLineBoundaryBackward) },
        { key: 'Cmd-ArrowDown',  run: whenMark(selectDocEnd) },
        { key: 'Cmd-ArrowUp',    run: whenMark(selectDocStart) },
        { key: 'Alt-ArrowRight', run: whenMark(selectGroupForward) },
        { key: 'Alt-ArrowLeft',  run: whenMark(selectGroupBackward) },
        // macOS Alt+F/B produce ƒ/∫ — CM6 matches on evt.key, not evt.code
        { key: 'Alt-ƒ', run: v => (markPos !== null ? selectGroupForward : cursorGroupForward)(v) },
        { key: 'Alt-∫', run: v => (markPos !== null ? selectGroupBackward : cursorGroupBackward)(v) },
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
            if (markPos !== null) {
              markPos = null;
              editor.setCursor(editor.getCursor());
            } else {
              markPos = editor.cm.state.selection.main.head;
            }
          }
          return;
        }

        // Ctrl+K: kill line (cut to end of line, or delete empty line)
        if (key === 'k') {
          evt.preventDefault();
          evt.stopImmediatePropagation();
          const editor = this.app.workspace.activeEditor?.editor;
          if (editor) {
            const cursor = editor.getCursor();
            const lineText = editor.getLine(cursor.line);
            if (lineText === '') {
              editor.exec('deleteLine');
            } else {
              const rest = lineText.slice(cursor.ch);
              navigator.clipboard.writeText(rest);
              editor.replaceRange('', cursor, { line: cursor.line, ch: lineText.length });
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

      // Alt+V: page up (Emacs M-v)
      if (evt.altKey && !evt.shiftKey && !evt.ctrlKey && !evt.metaKey && evt.code === 'KeyV') {
        evt.preventDefault();
        evt.stopImmediatePropagation();
        const cm = this.app.workspace.activeEditor?.editor?.cm;
        if (cm) cursorPageUp(cm);
        return;
      }

      // Cmd+C or Alt+W: copy selection, clear mark, collapse to cursor
      if ((evt.metaKey && evt.key === 'c') ||
          (evt.altKey && evt.code === 'KeyW')) {
        const editor = this.app.workspace.activeEditor?.editor;
        if (editor?.getSelection()) {
          evt.preventDefault();
          evt.stopImmediatePropagation();
          navigator.clipboard.writeText(editor.getSelection());
          markPos = null;
          editor.setCursor(editor.getCursor('head'));
        }
        return;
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
