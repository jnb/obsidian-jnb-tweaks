const { Plugin } = require('obsidian');

const EMACS_SET_MARK_CMD = 'emacs-text-editor:set-mark-command';

module.exports = class CtrlSpaceToEmacs extends Plugin {
  onload() {
    console.log('loading plugin: jnb-tweaks');

    const handler = (evt) => {
      // The emacs plugin's document-level capture handlers steal modifier
      // key events from the search input (e.g. Meta+Delete). Block them
      // here so the input handles them natively.
      if ((evt.metaKey || evt.altKey) &&
          document.activeElement?.closest('.document-search-container')) {
        evt.stopPropagation();
        return;
      }

      // Alt+key emacs commands: intercept by keycode in window capture to
      // prevent macOS special-char input and selection-dropping issues
      if (evt.altKey && evt.code === 'KeyF') {
        evt.preventDefault();
        evt.stopImmediatePropagation();
        this.app.commands.executeCommandById('emacs-text-editor:forward-word');
        return;
      }
      if (evt.altKey && evt.code === 'KeyB') {
        evt.preventDefault();
        evt.stopImmediatePropagation();
        this.app.commands.executeCommandById('emacs-text-editor:backward-word');
        return;
      }

      // Alt-W: copy selection (macOS turns Option+W into ∑ before the
      // emacs plugin's hotkey can fire, so we intercept by keycode)
      if (evt.altKey && evt.code === 'KeyW') {
        const editor = this.app.workspace.activeEditor?.editor;
        if (editor?.getSelection()) {
          evt.preventDefault();
          evt.stopImmediatePropagation();
          navigator.clipboard.writeText(editor.getSelection());
          const cursor = editor.getCursor('to');
          editor.setCursor(cursor);
          return;
        }
      }

      if (!evt.ctrlKey) return;
      const key = evt.key.toLowerCase();

      // Ctrl-Space: set mark. Handled here (not in a CM keymap) to prevent
      // double-fire — Obsidian's hotkey system would also trigger the emacs
      // plugin's toggle, immediately unsetting the mark we just set.
      if (evt.code === 'Space') {
        evt.preventDefault();
        evt.stopImmediatePropagation();
        this.app.commands.executeCommandById(EMACS_SET_MARK_CMD);
        return;
      }

      // Ctrl-S / Ctrl-R: next/prev match when search is open
      if (key === 's' || key === 'r') {
        const searchContainer = document.querySelector('.document-search-container');
        if (searchContainer) {
          evt.preventDefault();
          evt.stopImmediatePropagation();
          const buttons = searchContainer.querySelectorAll('.document-search-button');
          buttons[key === 's' ? 1 : 0]?.click();
          return;
        }
      }

      // Ctrl-G: escape
      if (key === 'g') {
        evt.preventDefault();
        evt.stopImmediatePropagation();

        // Dispatch on activeElement so Escape bubbles through the right DOM tree
        // (e.g. the search panel needs it to originate from its input)
        const escEvent = new KeyboardEvent('keydown', {
          key: 'Escape',
          code: 'Escape',
          bubbles: true,
          cancelable: true
        });
        (document.activeElement || document).dispatchEvent(escEvent);
      }
    };

    // Window capture phase: the emacs plugin's document-level capture handler
    // swallows Ctrl-G via stopImmediatePropagation, so we must go higher
    window.addEventListener('keydown', handler, true);
    this.register(() => window.removeEventListener('keydown', handler, true));
  }
};
