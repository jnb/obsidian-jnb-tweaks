const { Plugin } = require('obsidian');
const { Prec } = require('@codemirror/state');
const { keymap } = require('@codemirror/view');

const EMACS_SET_MARK_CMD = 'emacs-text-editor:set-mark-command';

module.exports = class CtrlSpaceToEmacs extends Plugin {
  onload() {
    console.log('loading plugin: jnb-tweaks');

    // Make ctrl-space trigger emacs mark command
    this.registerEditorExtension(
      Prec.highest(
        keymap.of([
          {
            key: 'Ctrl-Space',
            run: () => {
              this.app.commands.executeCommandById(EMACS_SET_MARK_CMD);
              // handled: stop CM autocomplete, etc.
              return true;  
            },
            preventDefault: true,
          },
        ])
      )
    );

    // Map ctrl-g to escape
    const handler = (evt) => {
      if (evt.ctrlKey && evt.key.toLowerCase() === 'g') {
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
